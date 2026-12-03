// The audio folder the user picked: the dialogs, and what may be done in it
// (writing tags, renaming and converting files).

import { randomBytes } from 'node:crypto'
import { rename, rm } from 'node:fs/promises'
import { basename, dirname, extname, join } from 'node:path'
import { app, dialog, shell, type BrowserWindow } from 'electron'
import { cleanError } from '../shared/errors'
import { isSafeFileName } from '../shared/file-names'
import type { ConvertProgress, WriteProgress } from '../shared/ipc'
import type {
  AudioFolder,
  AudioRenameRequest,
  AudioRenameResult,
  AudioWriteRequest,
  AudioWriteResult,
  ConvertOutcome,
  ConvertRequest,
  SetlistFile
} from '../shared/types'
import { detectFormat, listAudioFiles, writeAudioTags } from './audio'
import { exists } from './audio/convert'
import { canReadAudioCds, CdReader } from './audio/cd-reader'
import { convertFolder } from './folder-convert'
import { scanFolder } from './folder-scan'
import { OutputFolderStore } from './output-folder'
import { isWsl } from './platform'
import { RecentFolders } from './recent-folders'
import { checkRequestedFiles } from './requested-files'
import { readSetlistFile } from './setlist-files'

/**
 * Says a file named in a request isn't an audio file in the chosen folder.
 *
 * @param name - The file.
 * @returns The message.
 */
function notAudioFile(name: string): string {
  return `"${name}" isn’t an audio file in the chosen folder.`
}

/**
 * Shows a file or folder picker, attached to a window when there is one.
 *
 * @param win - Window to attach the dialog to (null: no parent).
 * @param options - The dialog's options.
 * @returns The path chosen, or null if the user cancelled.
 */
async function pickPath(
  win: BrowserWindow | null,
  options: Electron.OpenDialogOptions
): Promise<string | null> {
  const { canceled, filePaths } = win
    ? await dialog.showOpenDialog(win, options)
    : await dialog.showOpenDialog(options)
  return canceled || !filePaths[0] ? null : filePaths[0]
}

/**
 * The folder picked in the folder dialog (or reopened from the recent list).
 * Only that folder may be written to, and only audio files found in it.
 */
export class AudioFolderSession {
  /** The chosen folder's path, or null before one is chosen. */
  private folder: string | null = null
  /** Cancels the conversion that's running. */
  private converting: AbortController | null = null
  /** Settles when the conversion that's running (if any) has stopped. */
  private stopped: Promise<void> = Promise.resolve()

  /**
   * @param recent - Where recently opened folders are remembered (in memory only by default).
   * @param permanent - True to delete the originals for good instead of using the trash: under
   *   WSL, where the trash for a Windows drive is a hidden folder on it, not the Recycle Bin.
   * @param trash - Moves a file to the trash (Recycle Bin), or deletes it when `permanent`.
   * @param output - Where files converted from a folder that can't be written to are saved.
   * @param cd - Reads audio CD tracks (.cda), or null where they can't be read (not Windows or WSL).
   */
  constructor(
    private readonly recent: RecentFolders = new RecentFolders(null),
    private readonly permanent: boolean = isWsl(),
    private readonly trash: (path: string) => Promise<void> = (path) =>
      permanent ? rm(path) : shell.trashItem(path),
    private readonly output: OutputFolderStore = new OutputFolderStore(null),
    private readonly cd: CdReader | null = canReadAudioCds() ? new CdReader() : null
  ) {}

  /**
   * Gives the folder files converted from a CD are saved in.
   *
   * @returns Its path, or null if none has been chosen (or it's gone).
   */
  outputFolder(): Promise<string | null> {
    return this.output.get()
  }

  /**
   * Shows a folder picker, starting at the current output folder, to choose
   * where files converted from a CD are saved, and remembers the choice.
   *
   * @param win - Window to attach the dialog to (null: no parent).
   * @returns The chosen folder, or null if the user cancelled.
   */
  async pickOutputFolder(win: BrowserWindow | null): Promise<string | null> {
    const current = await this.output.get()
    const options: Electron.OpenDialogOptions = {
      title: 'Choose where to save the converted files',
      properties: ['openDirectory', 'createDirectory'],
      ...(current ? { defaultPath: current } : {})
    }
    const picked = await pickPath(win, options)
    if (picked) await this.output.set(picked)
    return picked
  }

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
    const picked = await pickPath(win, options)
    return picked ? this.use(picked) : null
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
    const scanned = await this.scan(folder)
    await this.recent.add(folder)
    // Also lists it in the system's recent items where supported (Windows, macOS).
    app.addRecentDocument?.(folder)
    return scanned
  }

  /**
   * Checks that a request is for the chosen folder.
   *
   * @param requested - The folder the request names.
   * @param doing - What the request is for, e.g. "writing tags".
   * @returns The chosen folder.
   * @throws If no folder is chosen, or the request names another.
   */
  private requireFolder(requested: string, doing: string): string {
    const folder = this.folder
    if (!folder || requested !== folder) {
      throw new Error(`Choose the folder again before ${doing}.`)
    }
    return folder
  }

  /**
   * Scans the chosen folder again, e.g. after writing tags.
   *
   * @returns The scanned folder, or null if no folder has been chosen.
   */
  async rescan(): Promise<AudioFolder | null> {
    return this.folder ? this.scan(this.folder) : null
  }

  /**
   * Reads a folder, saying whether originals would be deleted for good.
   *
   * @param folder - The folder.
   * @returns What it holds.
   */
  private async scan(folder: string): Promise<AudioFolder> {
    const scanned = await scanFolder(folder, this.cd !== null)
    if (this.permanent && scanned.convertible) scanned.convertible.deletePermanently = true
    return scanned
  }

  /**
   * Shows a file picker in the chosen folder, with the most likely setlist
   * file selected, and reads the file chosen as a setlist.
   *
   * @param win - Window to attach the dialog to (null: no parent).
   * @param suggested - The name of the file to select (in the folder), if any.
   * @returns The file's name and its setlist, or null if the user cancelled.
   * @throws If no folder is chosen, or the file can't be read.
   */
  async pickSetlist(
    win: BrowserWindow | null,
    suggested: string | null
  ): Promise<SetlistFile | null> {
    const folder = this.folder
    if (!folder) throw new Error('Choose the folder first.')
    const options: Electron.OpenDialogOptions = {
      title: 'Choose the text file with the setlist',
      // Only a name in the folder is selected, never a path the page made up.
      defaultPath: suggested ? join(folder, basename(suggested)) : folder,
      properties: ['openFile'],
      filters: [
        { name: 'Text files', extensions: ['txt'] },
        { name: 'All files', extensions: ['*'] }
      ]
    }
    const picked = await pickPath(win, options)
    return picked ? readSetlistFile(picked) : null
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
    const folder = this.requireFolder(request.folder, 'writing tags')
    checkRequestedFiles(
      request.files.map(({ file }) => file),
      new Set(await listAudioFiles(folder)),
      notAudioFile
    )

    const results: AudioWriteResult[] = []
    for (const [index, { file, tags }] of request.files.entries()) {
      try {
        const path = join(folder, file)
        const { format } = await detectFormat(path)
        await writeAudioTags(path, format, tags)
        results.push({ file, ok: true })
      } catch (err) {
        results.push({ file, ok: false, error: cleanError(err) })
      }
      onProgress({ done: index + 1, total: request.files.length })
    }
    return results
  }

  /**
   * Converts files in the chosen folder (see {@link convertFolder}), one
   * conversion at a time. A conversion saving into the output folder (from a
   * CD) runs in the background: other folders may be opened meanwhile. If any
   * file converted there, the new folder is added to the recent list, so it
   * can be opened once the user asks.
   *
   * @param request - The folder, the files, the output and where the originals go.
   * @param onProgress - Told before each file and when all are done.
   * @returns Each file's result, in the order asked, and where they were saved when not beside the originals.
   * @throws If the folder isn't the chosen one, the request can't be carried out (see {@link convertFolder}), or a conversion is already running.
   */
  async convert(
    request: ConvertRequest,
    onProgress: (progress: ConvertProgress) => void
  ): Promise<ConvertOutcome> {
    const folder = this.requireFolder(request.folder, 'converting files')
    if (this.converting) throw new Error('Files are already being converted.')
    // Claimed before anything is awaited, so a second request can't slip in.
    const controller = new AbortController()
    this.converting = controller
    let markStopped = (): void => undefined
    this.stopped = new Promise((resolve) => (markStopped = resolve))
    let outcome: ConvertOutcome
    try {
      outcome = await convertFolder(
        folder,
        request,
        {
          cd: this.cd,
          trash: this.trash,
          outputFolder: () => this.output.get(),
          signal: controller.signal
        },
        onProgress
      )
      if (outcome.savedIn) await this.recent.add(outcome.savedIn)
    } finally {
      this.converting = null
      markStopped()
    }
    const total = request.files.length
    onProgress({ done: total, total })
    return outcome
  }

  /**
   * Says whether files are being converted (or a CD ripped) right now.
   *
   * @returns True while a conversion runs.
   */
  isConverting(): boolean {
    return this.converting !== null
  }

  /** Stops the conversion that's running, if any; the file being converted is discarded. */
  cancelConvert(): void {
    this.converting?.abort()
  }

  /**
   * Cancels the conversion that's running, if any, and waits until it has
   * stopped (the file being converted discarded, the originals dealt with).
   *
   * @returns Resolves once nothing is being converted.
   */
  stopConverting(): Promise<void> {
    this.cancelConvert()
    return this.stopped
  }

  /**
   * Renames audio files in the chosen folder. The request must name the
   * chosen folder; every file must be an audio file in it, listed once, and
   * each new name must be a plain file name with the same extension, used
   * once. An existing file is never replaced: a file whose new name is taken
   * keeps its name. Files are first moved to hidden temporary names, so names
   * can be swapped or shifted among the files being renamed.
   *
   * @param request - The folder and, per file, its current and new name (shape already checked).
   * @returns One result per file: ok, or why it kept its name.
   * @throws If the folder isn't the chosen one, or a name is invalid or listed twice (then nothing is renamed).
   */
  async rename(request: AudioRenameRequest): Promise<AudioRenameResult[]> {
    const folder = this.requireFolder(request.folder, 'renaming files')
    const currentNames = request.files.map(({ from }) => from)
    checkRequestedFiles(currentNames, new Set(await listAudioFiles(folder)), notAudioFile)
    for (const { from, to } of request.files) {
      if (!isSafeFileName(to)) throw new Error(`"${to}" can’t be used as a file name.`)
      if (extname(to).toLowerCase() !== extname(from).toLowerCase()) {
        throw new Error(`"${to}" must keep the extension of "${from}".`)
      }
    }
    // Compared without case: on Windows and macOS "a.flac" and "A.flac" are one file.
    const newNames = new Set(request.files.map(({ to }) => to.toLowerCase()))
    if (newNames.size !== request.files.length)
      throw new Error('Two files would get the same name.')

    const results = new Map<string, AudioRenameResult>()
    // Step 1: move each file to a hidden temporary name.
    const moved: { from: string; to: string; temp: string }[] = []
    const renameId = randomBytes(4).toString('hex')
    for (const [index, { from, to }] of request.files.entries()) {
      if (from === to) {
        results.set(from, { from, to, ok: true })
        continue
      }
      const temp = `.setscribe-rename-${renameId}-${index}${extname(from)}`
      try {
        await rename(join(folder, from), join(folder, temp))
        moved.push({ from, to, temp })
      } catch (err) {
        results.set(from, { from, to, ok: false, error: cleanError(err) })
      }
    }
    // Step 2: give each its new name, unless another file already has it.
    for (const { from, to, temp } of moved) {
      try {
        if (await exists(join(folder, to))) {
          throw new Error(`A file named "${to}" is already in the folder.`)
        }
        await rename(join(folder, temp), join(folder, to))
        results.set(from, { from, to, ok: true })
      } catch (err) {
        results.set(from, { from, to, ok: false, error: cleanError(err) })
        // Put it back; if even that fails, say where it is.
        await rename(join(folder, temp), join(folder, from)).catch(() => {
          results.set(from, {
            from,
            to,
            ok: false,
            error: `${cleanError(err)} It was left as "${temp}".`
          })
        })
      }
    }
    return currentNames.map((name) => results.get(name)!)
  }
}
