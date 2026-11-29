// The audio folder the user picked: scanning it, and writing tags into it.

import { dirname, join } from 'node:path'
import { app, dialog, type BrowserWindow } from 'electron'
import { parseNumbersFromName, parseTrackTags } from '../shared/audio-match'
import type { WriteProgress } from '../shared/ipc'
import type {
  AudioFileInfo,
  AudioFolder,
  AudioWriteRequest,
  AudioWriteResult
} from '../shared/types'
import { detectFormat, listAudioFiles, readAudioTags, writeAudioTags } from './audio'
import { RecentFolders } from './recent-folders'

/**
 * Reads every audio file in a folder: its format (from content, else
 * extension), codec, existing tags, and track/disc number (from tags, decoding
 * disc×100+track, else from the file name). A file that can't be read is
 * listed with an error instead.
 *
 * @param folder - Absolute path of the folder.
 * @returns The folder and its files in natural order.
 * @throws If the folder can't be listed.
 */
export async function scanFolder(folder: string): Promise<AudioFolder> {
  const names = await listAudioFiles(folder)
  const files = await Promise.all(
    names.map(async (name): Promise<AudioFileInfo> => {
      const fromName = parseNumbersFromName(name)
      /**
       * Describes the file using only what its name says.
       *
       * @returns The file name, plus track and disc numbers when the name has them.
       */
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

/**
 * The folder picked in the folder dialog (or reopened from the recent list).
 * Only that folder may be written to, and only audio files found in it.
 */
export class AudioFolderSession {
  private folder: string | null = null

  /**
   * @param recent - Where recently opened folders are remembered (in memory only by default).
   */
  constructor(private readonly recent: RecentFolders = new RecentFolders(null)) {}

  /**
   * Shows a folder picker, starting beside the last folder opened, and scans
   * the chosen folder, which becomes the one this session may write to.
   *
   * @param win - Window to attach the dialog to (null: no parent).
   * @returns The scanned folder, or null if the user cancelled.
   */
  async pick(win: BrowserWindow | null): Promise<AudioFolder | null> {
    const [last] = await this.recent.list()
    const options: Electron.OpenDialogOptions = {
      title: 'Choose the folder with this show’s audio files',
      properties: ['openDirectory'],
      // Shows usually sit side by side, so start in the last show's parent folder.
      ...(last ? { defaultPath: dirname(last) } : {})
    }
    const { canceled, filePaths } = win
      ? await dialog.showOpenDialog(win, options)
      : await dialog.showOpenDialog(options)
    if (canceled || !filePaths[0]) return null
    return this.use(filePaths[0])
  }

  /**
   * Opens a folder from the recent list without the dialog. Only folders the
   * user has picked before are allowed.
   *
   * @param folder - Absolute path, as listed by {@link recentFolders}.
   * @returns The scanned folder.
   * @throws If the folder isn't in the recent list, or no longer exists.
   */
  async openRecent(folder: string): Promise<AudioFolder> {
    const status = await this.recent.status(folder)
    if (status === 'unknown') {
      throw new Error('That folder isn’t in the recent list. Choose it with “Choose folder…”.')
    }
    if (status === 'gone') throw new Error(`The folder “${folder}” can’t be found any more.`)
    return this.use(folder)
  }

  /**
   * Lists recently opened folders that still exist.
   *
   * @returns Folder paths, newest first.
   */
  recentFolders(): Promise<string[]> {
    return this.recent.list()
  }

  /**
   * Makes a folder the chosen one, remembers it, and scans it.
   *
   * @param folder - Absolute path.
   * @returns The scanned folder.
   * @throws If the folder can't be listed.
   */
  private async use(folder: string): Promise<AudioFolder> {
    this.folder = folder
    const scanned = await scanFolder(folder)
    await this.recent.add(folder)
    // Also lists it in the system's recent items where supported (Windows, macOS).
    app.addRecentDocument?.(folder)
    return scanned
  }

  /**
   * Scans the chosen folder again, e.g. after writing tags.
   *
   * @returns The scanned folder, or null if no folder has been chosen.
   */
  async rescan(): Promise<AudioFolder | null> {
    return this.folder ? scanFolder(this.folder) : null
  }

  /**
   * Finds a file the page wants to play. Only audio files directly in the
   * chosen folder are allowed.
   *
   * @param name - The file's name (no path).
   * @returns Its full path, or null if no folder is chosen or it isn't an audio file there.
   */
  async trackPath(name: string): Promise<string | null> {
    const folder = this.folder
    if (!folder) return null
    const files = await listAudioFiles(folder).catch((): string[] => [])
    return files.includes(name) ? join(folder, name) : null
  }

  /**
   * Writes tags into files in the chosen folder. The request must name the
   * chosen folder, and every file must be an audio file in it, listed once.
   * Files are then written one by one, each in its own format (detected
   * again, in case it changed); one failure doesn't stop the rest.
   *
   * @param request - The folder and, per file, the fields to write (shape already checked).
   * @param onProgress - Called after each file.
   * @returns One result per file: ok, or the error that stopped it.
   * @throws If the folder isn't the chosen one, a file isn't in it, or a file is listed twice (then nothing is written).
   */
  async write(
    request: AudioWriteRequest,
    onProgress: (progress: WriteProgress) => void
  ): Promise<AudioWriteResult[]> {
    const folder = this.folder
    if (!folder || request.folder !== folder) {
      throw new Error('Choose the folder again before writing tags.')
    }
    const available = new Set(await listAudioFiles(folder))
    const unknown = request.files.find((f) => !available.has(f.file))
    if (unknown) throw new Error(`"${unknown.file}" isn’t an audio file in the chosen folder.`)
    const names = request.files.map((f) => f.file)
    if (new Set(names).size !== names.length) throw new Error('A file is listed twice.')

    const results: AudioWriteResult[] = []
    for (const [i, { file, tags }] of request.files.entries()) {
      try {
        const path = join(folder, file)
        const { format } = await detectFormat(path)
        await writeAudioTags(path, format, tags)
        results.push({ file, ok: true })
      } catch (err) {
        results.push({ file, ok: false, error: (err as Error).message })
      }
      onProgress({ done: i + 1, total: request.files.length })
    }
    return results
  }
}
