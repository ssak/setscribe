// The audio folder the user picked: scanning it, and writing tags into it.

import { randomBytes } from 'node:crypto'
import {
  copyFile,
  constants,
  lstat,
  mkdir,
  mkdtemp,
  readdir,
  rename,
  rm,
  writeFile
} from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, dirname, extname, join } from 'node:path'
import { app, dialog, shell, type BrowserWindow } from 'electron'
import { parseNumbersFromName, parseTrackTags } from '../shared/audio-match'
import { cleanError } from '../shared/errors'
import { isSafeFileName } from '../shared/file-names'
import type { ConvertProgress, WriteProgress } from '../shared/ipc'
import type {
  AudioFileInfo,
  AudioFolder,
  AudioProbe,
  AudioRenameRequest,
  AudioRenameResult,
  AudioWriteRequest,
  AudioWriteResult,
  ConvertibleFile,
  ConvertOutcome,
  ConvertOutput,
  ConvertRequest,
  ConvertResult,
  SetlistFile
} from '../shared/types'
import { detectFormat, listAudioFiles, readAudioTags, writeAudioTags } from './audio'
import {
  CancelledError,
  convertFile,
  listConvertibleFiles,
  pcmMd5,
  probeAudio
} from './audio/convert'
import { canReadAudioCds, CdReader } from './audio/cd-reader'
import { CHECKSUM_EXTENSIONS, fileMd5, readChecksums, type Checksums } from './checksums'
import { OutputFolderStore } from './output-folder'
import { isWsl } from './platform'
import { RecentFolders } from './recent-folders'
import { readSetlistFile, readSetlistFiles } from './setlist-files'

/**
 * Checks whether files can be created in a folder, by creating and removing
 * an empty hidden one. (Asking the system for write permission isn't reliable
 * for CDs on Windows or under WSL.)
 *
 * @param folder - The folder.
 * @returns False if the folder can't be written to, e.g. a CD.
 */
export async function isWritable(folder: string): Promise<boolean> {
  const probe = join(folder, `.setscribe-write-test-${randomBytes(4).toString('hex')}`)
  try {
    await writeFile(probe, '', { flag: 'wx' })
  } catch {
    return false
  }
  await rm(probe, { force: true })
  return true
}

/**
 * Checks whether a folder is an audio CD as Windows shows it: "Track01.cda"
 * placeholders, which hold no audio.
 *
 * @param folder - The folder.
 * @returns True if it holds .cda files.
 */
async function hasCdaFiles(folder: string): Promise<boolean> {
  const entries = await readdir(folder)
  return entries.some((name) => extname(name).toLowerCase() === '.cda')
}

/** What every audio CD track holds. */
const CD_AUDIO: AudioProbe = { sampleRate: 44100, channels: 2, bits: 16 }

/**
 * Checks whether a folder that can't be written to holds an audio CD's
 * tracks, as Linux (WAV) and macOS (AIFF) show them.
 *
 * @param files - Its convertible files.
 * @returns True if they're all WAV, AIFF or .cda tracks.
 */
function looksLikeAudioCd(files: ConvertibleFile[]): boolean {
  return files.every((f) => f.format === 'wav' || f.format === 'aiff' || f.format === 'cda')
}

/**
 * Says what a folder's first convertible file holds: CD audio for a .cda
 * track, otherwise what ffmpeg reports.
 *
 * @param folder - The folder.
 * @param file - The file.
 * @returns What it holds, or null if that isn't known.
 */
async function describeFirst(folder: string, file: ConvertibleFile): Promise<AudioProbe | null> {
  return file.format === 'cda' ? CD_AUDIO : probeAudio(join(folder, file.name))
}

/**
 * Reads every audio file in a folder: its format (from content, else
 * extension), codec, existing tags, and track/disc number (from tags, decoding
 * disc×100+track, else from the file name). A file that can't be read is
 * listed with an error instead.
 *
 * @param folder - Absolute path of the folder.
 * @param audioCds - True if audio CD tracks (.cda) can be read here.
 * @returns The folder and its files in natural order.
 * @throws If the folder can't be listed.
 */
export async function scanFolder(folder: string, audioCds = false): Promise<AudioFolder> {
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
        return { ...byName(), error: cleanError(err) }
      }
    })
  )
  const convertible = await listConvertibleFiles(folder, audioCds)
  const readOnly = convertible.length > 0 && !(await isWritable(folder))
  const audioCd =
    (readOnly && looksLikeAudioCd(convertible)) ||
    (files.length === 0 && (await hasCdaFiles(folder)))
  return {
    folder,
    files,
    setlists: await readSetlistFiles(folder),
    ...(convertible.length > 0
      ? {
          convertible: {
            files: convertible,
            ...(await describeFirst(folder, convertible[0]).then((about) =>
              about ? { about } : {}
            )),
            ...(readOnly ? { readOnly: true } : {})
          }
        }
      : {}),
    ...(audioCd ? { audioCd: true } : {})
  }
}

/**
 * Files copied with the originals, or from a CD with the new files: the text
 * files (info files, often named after the shnid), checksums, rip logs and cue sheets.
 */
const COMPANION_EXTENSIONS = new Set([
  '.txt',
  '.nfo',
  '.log',
  '.cue',
  '.ffp',
  '.sfv',
  ...CHECKSUM_EXTENSIONS
])

/**
 * Copies a folder's text and checksum files into another folder, never
 * replacing a file there.
 *
 * @param from - The folder they're in.
 * @param to - The folder to copy them to.
 */
async function copyCompanions(from: string, to: string): Promise<void> {
  const companions = (await readdir(from, { withFileTypes: true })).filter(
    (e) => e.isFile() && COMPANION_EXTENSIONS.has(extname(e.name).toLowerCase())
  )
  for (const { name } of companions) {
    await copyFile(join(from, name), join(to, name), constants.COPYFILE_EXCL).catch(() => undefined)
  }
}

/**
 * Checks a file against the folder's checksum files, if they list it.
 *
 * @param folder - The folder.
 * @param name - The file.
 * @param sums - The folder's checksums.
 * @param bits - Its bits per sample.
 * @param signal - Cancels it.
 * @returns Whether it was listed, and its audio MD5 if that was worked out.
 * @throws If it doesn't match.
 */
async function checkSource(
  folder: string,
  name: string,
  sums: Checksums,
  bits: number | undefined,
  signal: AbortSignal
): Promise<{ listed: boolean; pcm?: string }> {
  const key = name.toLowerCase()
  const damaged = (from: string): Error =>
    new Error(`It doesn’t match its checksum in “${from}”, so the copy may be damaged.`)
  const whole = sums.file.get(key)
  if (whole && (await fileMd5(join(folder, name))) !== whole.md5) throw damaged(whole.from)
  const audio = sums.pcm.get(key)
  if (!audio) return { listed: whole !== undefined }
  const pcm = await pcmMd5(join(folder, name), bits, signal)
  if (pcm !== audio.md5) throw damaged(audio.from)
  return { listed: true, pcm }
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
        results.push({ file, ok: false, error: cleanError(err) })
      }
      onProgress({ done: i + 1, total: request.files.length })
    }
    return results
  }

  /**
   * Rips an audio CD track (.cda) to a WAV file in a temporary folder, then
   * converts that, checking the result against the audio read from the disc.
   *
   * @param folder - The CD folder.
   * @param file - The track's .cda file.
   * @param output - FLAC, MP3 or WAV, and how.
   * @param into - The folder the new file goes in.
   * @param signal - Cancels it.
   * @returns The new file's name.
   * @throws If the track can't be read or converted.
   */
  private async ripTrack(
    folder: string,
    file: string,
    output: ConvertOutput,
    into: string,
    signal: AbortSignal
  ): Promise<string> {
    const temp = await mkdtemp(join(tmpdir(), 'setscribe-rip-'))
    try {
      const wav = `${file.slice(0, -extname(file).length)}.wav`
      const md5 = await this.cd!.rip(join(folder, file), join(temp, wav), signal)
      return await convertFile(temp, wav, output, { sourceMd5: md5, bits: 16, signal, into })
    } finally {
      await rm(temp, { recursive: true, force: true })
    }
  }

  /**
   * Converts files in the chosen folder to FLAC or MP3 (or, with "copy", WAV), one at a time,
   * checking each against the folder's checksum files first. Audio CD tracks
   * (.cda) are ripped first. Then the
   * originals that converted are moved into a subfolder (with copies of the
   * text and checksum files), moved to the trash, or left in place.
   *
   * With "copy" (for a CD), the new files go to a folder of that name in the
   * output folder instead, with copies of the text and checksum files, and the
   * originals are left alone. Such a conversion runs in the background: other
   * folders may be opened meanwhile. If any file converted, the new folder is
   * added to the recent list, so it can be opened once the user asks.
   *
   * @param request - The folder, the files, the output and where the originals go.
   * @param onProgress - Told before each file and when all are done.
   * @returns Each file's result, in the order asked, and where they were saved when not beside the originals.
   * @throws If the folder isn't the chosen one, a file isn't a convertible file in it, the subfolder name can't be used, WAV is asked for without "copy", there's no output folder for "copy", or a conversion is already running.
   */
  async convert(
    request: ConvertRequest,
    onProgress: (progress: ConvertProgress) => void
  ): Promise<ConvertOutcome> {
    const folder = this.folder
    if (!folder || request.folder !== folder) {
      throw new Error('Choose the folder again before converting files.')
    }
    if (this.converting) throw new Error('Files are already being converted.')
    // Claimed before anything is awaited, so a second request can't slip in.
    const controller = new AbortController()
    this.converting = controller
    let markStopped = (): void => undefined
    this.stopped = new Promise((resolve) => (markStopped = resolve))
    const results: ConvertResult[] = []
    const total = request.files.length
    let savedIn: string | undefined
    try {
      const available = new Map(
        (await listConvertibleFiles(folder, this.cd !== null)).map((f) => [f.name, f.format])
      )
      const unknown = request.files.find((f) => !available.has(f))
      if (unknown) {
        throw new Error(`"${unknown}" isn’t a file that can be converted in this folder.`)
      }
      if (new Set(request.files).size !== total) throw new Error('A file is listed twice.')
      const { originals } = request
      if (
        (originals.mode === 'subfolder' || originals.mode === 'copy') &&
        !isSafeFileName(originals.name)
      ) {
        throw new Error(`"${originals.name}" can’t be used as a folder name.`)
      }
      if (request.output.format === 'wav' && originals.mode !== 'copy') {
        throw new Error('WAV is only for ripping a CD into another folder.')
      }
      let into: string | undefined
      if (originals.mode === 'copy') {
        const out = await this.output.get()
        if (!out) throw new Error('Choose where to save the files first.')
        into = join(out, originals.name)
        await mkdir(into, { recursive: true })
      }

      const sums = await readChecksums(folder)
      for (const [i, file] of request.files.entries()) {
        onProgress({ done: i, total, file })
        try {
          if (available.get(file) === 'cda') {
            const output = await this.ripTrack(
              folder,
              file,
              request.output,
              into ?? folder,
              controller.signal
            )
            results.push({ file, ok: true, output, checksum: 'none' })
            continue
          }
          const bits = (await probeAudio(join(folder, file)))?.bits
          const { listed, pcm } = await checkSource(folder, file, sums, bits, controller.signal)
          const output = await convertFile(folder, file, request.output, {
            sourceMd5: pcm,
            bits,
            signal: controller.signal,
            into
          })
          results.push({ file, ok: true, output, checksum: listed ? 'ok' : 'none' })
        } catch (err) {
          results.push({ file, ok: false, error: cleanError(err) })
          if (err instanceof CancelledError) break
        }
      }
      for (const file of request.files.slice(results.length)) {
        results.push({ file, ok: false, error: new CancelledError().message })
      }
      if (originals.mode === 'subfolder' && results.some((r) => r.ok)) {
        await this.moveOriginals(folder, originals.name, results)
      }
      if (originals.mode === 'trash') await this.trashOriginals(folder, results)
      if (into && results.some((r) => r.ok)) {
        await copyCompanions(folder, into)
        await this.recent.add(into)
        savedIn = into
      }
    } finally {
      this.converting = null
      markStopped()
    }
    onProgress({ done: total, total })
    return savedIn ? { results, savedIn } : { results }
  }

  /**
   * Says whether files are being converted (or a CD ripped) right now.
   *
   * @returns True while a conversion runs.
   */
  isConverting(): boolean {
    return this.converting !== null
  }

  /**
   * Moves the converted originals into a subfolder (created if needed) and
   * copies the folder's text and checksum files there. Nothing in the
   * subfolder is replaced. An original the subfolder already holds (from an
   * earlier conversion) is deleted, but only if the two are identical; one
   * that differs, or can't be moved, stays in place.
   *
   * @param folder - The chosen folder.
   * @param name - The subfolder's name.
   * @param results - The conversion results; `moved` is set on those moved.
   */
  private async moveOriginals(
    folder: string,
    name: string,
    results: ConvertResult[]
  ): Promise<void> {
    const sub = join(folder, name)
    await mkdir(sub, { recursive: true })
    for (const r of results.filter((r) => r.ok)) {
      const from = join(folder, r.file)
      const to = join(sub, r.file)
      try {
        if (await exists(to)) {
          if ((await fileMd5(from)) !== (await fileMd5(to))) continue
          await rm(from)
        } else {
          await rename(from, to)
        }
        r.moved = true
      } catch {
        // Left where it is.
      }
    }
    await copyCompanions(folder, sub)
  }

  /**
   * Moves the converted originals to the trash (Recycle Bin), or deletes them
   * for good under WSL. One that can't be (e.g. on a network share without a
   * trash) is left in place, with the reason.
   *
   * @param folder - The chosen folder.
   * @param results - The conversion results; `trashed` or `notTrashed` is set on those converted.
   */
  private async trashOriginals(folder: string, results: ConvertResult[]): Promise<void> {
    for (const r of results.filter((r) => r.ok)) {
      try {
        await this.trash(join(folder, r.file))
        r.trashed = true
      } catch (err) {
        r.notTrashed = cleanError(err)
      }
    }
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
    const folder = this.folder
    if (!folder || request.folder !== folder) {
      throw new Error('Choose the folder again before renaming files.')
    }
    const available = new Set(await listAudioFiles(folder))
    const lower = (names: string[]): Set<string> => new Set(names.map((n) => n.toLowerCase()))
    for (const { from, to } of request.files) {
      if (!available.has(from))
        throw new Error(`"${from}" isn’t an audio file in the chosen folder.`)
      if (!isSafeFileName(to)) throw new Error(`"${to}" can’t be used as a file name.`)
      if (extname(to).toLowerCase() !== extname(from).toLowerCase()) {
        throw new Error(`"${to}" must keep the extension of "${from}".`)
      }
    }
    const froms = request.files.map((f) => f.from)
    const tos = request.files.map((f) => f.to)
    if (new Set(froms).size !== froms.length) throw new Error('A file is listed twice.')
    if (lower(tos).size !== tos.length) throw new Error('Two files would get the same name.')

    const results = new Map<string, AudioRenameResult>()
    const moved: { from: string; to: string; temp: string }[] = []
    const tag = randomBytes(4).toString('hex')
    for (const [i, { from, to }] of request.files.entries()) {
      if (from === to) {
        results.set(from, { from, to, ok: true })
        continue
      }
      const temp = `.setscribe-rename-${tag}-${i}${extname(from)}`
      try {
        await rename(join(folder, from), join(folder, temp))
        moved.push({ from, to, temp })
      } catch (err) {
        results.set(from, { from, to, ok: false, error: cleanError(err) })
      }
    }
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
    return froms.map((f) => results.get(f)!)
  }
}

/**
 * Checks whether something exists at a path (without following links).
 *
 * @param path - Absolute path.
 * @returns True if there's a file, folder or link there.
 */
async function exists(path: string): Promise<boolean> {
  return lstat(path).then(
    () => true,
    () => false
  )
}
