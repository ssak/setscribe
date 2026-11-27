// IPC handlers for the two export paths: an Mp3tag text file, or tags
// written straight into a folder of FLAC files.

import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { app, BrowserWindow, dialog, ipcMain, type IpcMainInvokeEvent } from 'electron'
import { formatMp3tagLines } from '../shared/setlist-types'
import type {
  ExportRequest,
  FlacFolder,
  FlacWriteRequest,
  FlacWriteResult,
  Track
} from '../shared/setlist-types'
import { parseNumberTag, parseNumbersFromName, type FlacFileInfo } from '../shared/flac-match'
import { listFlacFiles, readFlacTags, writeFlacTags } from './flac'
import { lookUpShow } from './setlistfm'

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
// FLAC files
// ---------------------------------------------------------------------------

/** Only the folder the user picked in the dialog may be written to. */
let pickedFolder: string | null = null

/** Read each file's existing number/title tags, falling back to the file name for numbers. */
async function scanFolder(folder: string): Promise<FlacFolder> {
  const names = await listFlacFiles(folder)
  const files = await Promise.all(
    names.map(async (name): Promise<FlacFileInfo> => {
      const fromName = parseNumbersFromName(name)
      const byName = (): FlacFileInfo =>
        fromName.track !== undefined
          ? {
              name,
              trackNumber: fromName.track,
              discNumber: fromName.disc,
              numberSource: 'filename'
            }
          : { name }
      try {
        const tags = await readFlacTags(join(folder, name))
        const get = (key: string): string | undefined =>
          tags?.comments
            .find((c) => c.slice(0, c.indexOf('=')).toUpperCase() === key)
            ?.slice(key.length + 1)
        const title = get('TITLE')
        const trackNumber = parseNumberTag(get('TRACKNUMBER'))
        if (trackNumber === undefined) return { ...byName(), title }
        return {
          name,
          title,
          trackNumber,
          discNumber: parseNumberTag(get('DISCNUMBER')),
          numberSource: 'tag'
        }
      } catch (err) {
        return { ...byName(), error: (err as Error).message }
      }
    })
  )
  return { folder, files }
}

async function pickFlacFolder(win: BrowserWindow | null): Promise<FlacFolder | null> {
  const options: Electron.OpenDialogOptions = {
    title: 'Choose the folder with this show’s FLAC files',
    properties: ['openDirectory']
  }
  const { canceled, filePaths } = win
    ? await dialog.showOpenDialog(win, options)
    : await dialog.showOpenDialog(options)
  if (canceled || !filePaths[0]) return null
  pickedFolder = filePaths[0]
  return scanFolder(pickedFolder)
}

async function rescanFolder(): Promise<FlacFolder | null> {
  return pickedFolder ? scanFolder(pickedFolder) : null
}

function flacTags(req: FlacWriteRequest, t: Track): Record<string, string> {
  return {
    TITLE: t.title,
    ALBUM: req.albumTitle,
    ARTIST: req.show.artist,
    ALBUMARTIST: req.show.artist,
    DATE: req.show.date,
    TRACKNUMBER: String(t.track),
    TRACKTOTAL: String(req.tracks.length),
    DISCNUMBER: String(t.disk),
    DISCTOTAL: String(Math.max(...req.tracks.map((x) => x.disk)))
  }
}

async function writeFlacFolder(
  event: IpcMainInvokeEvent,
  req: FlacWriteRequest
): Promise<FlacWriteResult[]> {
  checkExportRequest(req)
  if (!pickedFolder || req.folder !== pickedFolder) {
    throw new Error('Choose the folder again before writing tags.')
  }
  if (!Array.isArray(req.pairs) || req.pairs.length === 0)
    throw new Error('No files are paired with songs.')

  const available = new Set(await listFlacFiles(pickedFolder))
  const byNumber = new Map(req.tracks.map((t) => [t.track, t]))
  const files = req.pairs.map((p) => p.file)
  const numbers = req.pairs.map((p) => p.track)
  const unknownFile = files.find((f) => !available.has(f))
  if (unknownFile) throw new Error(`"${unknownFile}" isn’t a FLAC file in the chosen folder.`)
  if (numbers.some((n) => !byNumber.has(n)))
    throw new Error('A file is paired with a song that isn’t in the setlist.')
  if (new Set(files).size !== files.length) throw new Error('A file is listed twice.')
  if (new Set(numbers).size !== numbers.length)
    throw new Error('Two files are paired with the same song.')

  const results: FlacWriteResult[] = []
  for (const [i, { file, track }] of req.pairs.entries()) {
    const t = byNumber.get(track)!
    try {
      await writeFlacTags(join(pickedFolder, file), flacTags(req, t))
      results.push({ file, title: t.title, ok: true })
    } catch (err) {
      results.push({ file, title: t.title, ok: false, error: (err as Error).message })
    }
    event.sender.send('flac:progress', { done: i + 1, total: req.pairs.length })
  }
  return results
}

// ---------------------------------------------------------------------------

export function registerSetlistHandlers(): void {
  ipcMain.handle('setlist:lookup', (_e, query) => lookUpShow(query ?? {}))
  ipcMain.handle('setlist:save-text', (e, req: ExportRequest) => saveTextFile(windowOf(e), req))
  ipcMain.handle('flac:pick-folder', (e) => pickFlacFolder(windowOf(e)))
  ipcMain.handle('flac:rescan', () => rescanFolder())
  ipcMain.handle('flac:write', (e, req: FlacWriteRequest) => writeFlacFolder(e, req))
}
