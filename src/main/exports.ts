// IPC handlers for the two export paths: an Mp3tag text file, or tags
// written straight into a folder of audio files (FLAC, MP3, AAC, ALAC/AAC in M4A).

import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { app, BrowserWindow, dialog, ipcMain, type IpcMainInvokeEvent } from 'electron'
import { formatMp3tagLines } from '../shared/setlist-types'
import type {
  ShowQuery,
  ExportRequest,
  AudioFolder,
  AudioWriteRequest,
  AudioWriteResult
} from '../shared/setlist-types'
import { TAG_KEYS } from '../shared/tag-fields'
import { parseNumbersFromName, parseTrackTags, type AudioFileInfo } from '../shared/audio-match'
import { detectFormat, listAudioFiles, readAudioTags, writeAudioTags } from './audio'
import { countYearShows, findArtists, getYearRange, listShows, openShow } from './setlistfm'

/** Strip characters Windows/macOS/Linux don't allow in file names. */
function safeFileName(name: string): string {
  // eslint-disable-next-line no-control-regex -- control chars are invalid in file names
  return name.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').trim() || 'setlist'
}

function windowOf(event: IpcMainInvokeEvent): BrowserWindow | null {
  return BrowserWindow.fromWebContents(event.sender)
}

function checkExportRequest(req: ExportRequest): void {
  if (!req || typeof req.albumTitle !== 'string' || !req.albumTitle.trim()) {
    throw new Error('An album title is required.')
  }
  if (!Array.isArray(req.tracks) || req.tracks.length === 0)
    throw new Error('There are no songs to export.')
}

// ---------------------------------------------------------------------------
// Text file
// ---------------------------------------------------------------------------

/**
 * Ask where to save the Mp3tag rows, then write them. UTF-8 with a BOM and
 * CRLF line endings so Mp3tag on Windows reads non-ASCII song names correctly.
 * Returns the saved path, or null if the user cancelled.
 */
async function saveTextFile(win: BrowserWindow | null, req: ExportRequest): Promise<string | null> {
  checkExportRequest(req)
  const options: Electron.SaveDialogOptions = {
    title: 'Save Mp3tag import file',
    defaultPath: join(app.getPath('documents'), `${safeFileName(req.albumTitle)}.txt`),
    filters: [{ name: 'Text files', extensions: ['txt'] }]
  }
  const { canceled, filePath } = win
    ? await dialog.showSaveDialog(win, options)
    : await dialog.showSaveDialog(options)
  if (canceled || !filePath) return null
  const lines = formatMp3tagLines(req)
  await writeFile(filePath, '\uFEFF' + lines.join('\r\n') + '\r\n', 'utf8')
  return filePath
}

// ---------------------------------------------------------------------------
// Audio files
// ---------------------------------------------------------------------------

/** Only the folder the user picked in the dialog may be written to. */
let pickedFolder: string | null = null

/**
 * Detect each file's format and read its existing tags. Track numbers come
 * from the tags, falling back to the file name.
 */
async function scanFolder(folder: string): Promise<AudioFolder> {
  const names = await listAudioFiles(folder)
  const files = await Promise.all(
    names.map(async (name): Promise<AudioFileInfo> => {
      const fromName = parseNumbersFromName(name)
      const byName = (): AudioFileInfo =>
        fromName.track !== undefined
          ? {
              name,
              trackNumber: fromName.track,
              discNumber: fromName.disc,
              numberSource: 'filename'
            }
          : { name }
      try {
        const { format, note } = await detectFormat(join(folder, name))
        const { tags, codec } = await readAudioTags(join(folder, name), format)
        const about = { format, codec, ...(note ? { note } : {}), title: tags.TITLE?.[0], tags }
        const fromTags = parseTrackTags(tags.TRACKNUMBER?.[0], tags.DISCNUMBER?.[0])
        if (fromTags.track === undefined) return { ...byName(), ...about }
        return {
          name,
          trackNumber: fromTags.track,
          discNumber: fromTags.disc,
          numberSource: 'tag',
          ...about
        }
      } catch (err) {
        return { ...byName(), error: (err as Error).message }
      }
    })
  )
  return { folder, files }
}

async function pickAudioFolder(win: BrowserWindow | null): Promise<AudioFolder | null> {
  const options: Electron.OpenDialogOptions = {
    title: 'Choose the folder with this show’s audio files',
    properties: ['openDirectory']
  }
  const { canceled, filePaths } = win
    ? await dialog.showOpenDialog(win, options)
    : await dialog.showOpenDialog(options)
  if (canceled || !filePaths[0]) return null
  pickedFolder = filePaths[0]
  return scanFolder(pickedFolder)
}

async function rescanFolder(): Promise<AudioFolder | null> {
  return pickedFolder ? scanFolder(pickedFolder) : null
}

async function writeAudioFolder(
  event: IpcMainInvokeEvent,
  req: AudioWriteRequest
): Promise<AudioWriteResult[]> {
  if (!pickedFolder || req?.folder !== pickedFolder) {
    throw new Error('Choose the folder again before writing tags.')
  }
  if (!Array.isArray(req.files) || req.files.length === 0) {
    throw new Error('Nothing is selected to write.')
  }

  const available = new Set(await listAudioFiles(pickedFolder))
  for (const { file, tags } of req.files) {
    if (typeof file !== 'string' || !available.has(file)) {
      throw new Error(`"${file}" isn’t an audio file in the chosen folder.`)
    }
    const entries = tags && typeof tags === 'object' ? Object.entries(tags) : []
    if (entries.length === 0) throw new Error(`No fields are selected for "${file}".`)
    const bad = entries.find(([k, v]) => !TAG_KEYS.has(k) || typeof v !== 'string')
    if (bad) throw new Error(`"${bad[0]}" isn’t a field this app writes.`)
  }
  const names = req.files.map((f) => f.file)
  if (new Set(names).size !== names.length) throw new Error('A file is listed twice.')

  const results: AudioWriteResult[] = []
  for (const [i, { file, tags }] of req.files.entries()) {
    try {
      // Detect again at write time: the file may have changed since the scan.
      const path = join(pickedFolder, file)
      const { format } = await detectFormat(path)
      await writeAudioTags(path, format, tags)
      results.push({ file, ok: true })
    } catch (err) {
      results.push({ file, ok: false, error: (err as Error).message })
    }
    event.sender.send('audio:progress', { done: i + 1, total: req.files.length })
  }
  return results
}

// ---------------------------------------------------------------------------

export function registerSetlistHandlers(): void {
  ipcMain.handle('setlist:find-artists', (_e, name: string, page?: number) =>
    findArtists(name, page)
  )
  ipcMain.handle('setlist:year-range', (_e, mbid: string) => getYearRange(mbid))
  ipcMain.handle('setlist:count-year', (_e, mbid: string, year: number) =>
    countYearShows(mbid, year)
  )
  ipcMain.handle('setlist:shows', (_e, mbid: string, query: ShowQuery) => listShows(mbid, query))
  ipcMain.handle('setlist:open', (_e, id: string, artist: string) => openShow(id, artist))
  ipcMain.handle('setlist:save-text', (e, req: ExportRequest) => saveTextFile(windowOf(e), req))
  ipcMain.handle('audio:pick-folder', (e) => pickAudioFolder(windowOf(e)))
  ipcMain.handle('audio:rescan', () => rescanFolder())
  ipcMain.handle('audio:write', (e, req: AudioWriteRequest) => writeAudioFolder(e, req))
}
