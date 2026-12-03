// Converting a folder's files: checking the request, ripping CD tracks,
// checking checksums, and dealing with the originals afterwards.

import { constants, copyFile, mkdir, mkdtemp, readdir, rename, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { extname, join } from 'node:path'
import { cleanError } from '../shared/errors'
import { isSafeFileName } from '../shared/file-names'
import type { ConvertProgress } from '../shared/ipc'
import type { ConvertOutcome, ConvertOutput, ConvertRequest, ConvertResult } from '../shared/types'
import {
  CancelledError,
  convertFile,
  exists,
  listConvertibleFiles,
  pcmMd5,
  probeAudio
} from './audio/convert'
import type { CdReader } from './audio/cd-reader'
import { CHECKSUM_EXTENSIONS, fileMd5, readChecksums, type Checksums } from './checksums'
import { checkRequestedFiles } from './requested-files'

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

/** What a conversion needs besides the folder and the request. */
export interface ConvertContext {
  /** Reads audio CD tracks (.cda), or null where they can't be read. */
  cd: CdReader | null
  /** Moves a file to the trash (Recycle Bin), or deletes it for good. */
  trash: (path: string) => Promise<void>
  /** The folder files converted from a CD are saved under, or null if none was chosen. */
  outputFolder: () => Promise<string | null>
  /** Cancels it. */
  signal: AbortSignal
}

/**
 * Converts files in a folder to FLAC or MP3 (or, with "copy", WAV), one at a
 * time, checking each against the folder's checksum files first. Audio CD
 * tracks (.cda) are ripped first. Then the originals that converted are moved
 * into a subfolder (with copies of the text and checksum files), moved to the
 * trash, or left in place.
 *
 * With "copy" (for a CD), the new files go to a folder of that name in the
 * output folder instead, with copies of the text and checksum files, and the
 * originals are left alone.
 *
 * @param folder - The chosen folder.
 * @param request - The files, the output and where the originals go.
 * @param context - The CD reader, the trash, the output folder and the signal that cancels it.
 * @param onProgress - Told before each file.
 * @returns Each file's result, in the order asked, and where they were saved when not beside the originals.
 * @throws If a file isn't a convertible file in the folder or is listed twice, the subfolder name can't be used, WAV is asked for without "copy", or there's no output folder for "copy".
 */
export async function convertFolder(
  folder: string,
  request: ConvertRequest,
  context: ConvertContext,
  onProgress: (progress: ConvertProgress) => void
): Promise<ConvertOutcome> {
  const { cd, signal } = context
  const total = request.files.length
  const available = new Map(
    (await listConvertibleFiles(folder, cd !== null)).map((f) => [f.name, f.format])
  )
  checkRequestedFiles(
    request.files,
    available,
    (file) => `"${file}" isn’t a file that can be converted in this folder.`
  )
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
    const out = await context.outputFolder()
    if (!out) throw new Error('Choose where to save the files first.')
    into = join(out, originals.name)
    await mkdir(into, { recursive: true })
  }

  const sums = await readChecksums(folder)
  const results: ConvertResult[] = []
  for (const [i, file] of request.files.entries()) {
    onProgress({ done: i, total, file })
    try {
      if (available.get(file) === 'cda') {
        const output = await ripTrack(cd!, folder, file, request.output, into ?? folder, signal)
        results.push({ file, ok: true, output, checksum: 'none' })
        continue
      }
      const bits = (await probeAudio(join(folder, file)))?.bits
      const { listed, pcm } = await checkSource(folder, file, sums, bits, signal)
      const output = await convertFile(folder, file, request.output, {
        sourceMd5: pcm,
        bits,
        signal,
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
    await moveOriginals(folder, originals.name, results)
  }
  if (originals.mode === 'trash') await trashOriginals(context.trash, folder, results)
  if (into && results.some((r) => r.ok)) {
    await copyCompanions(folder, into)
    return { results, savedIn: into }
  }
  return { results }
}

/**
 * Rips an audio CD track (.cda) to a WAV file in a temporary folder, then
 * converts that, checking the result against the audio read from the disc.
 *
 * @param cd - Reads the CD.
 * @param folder - The CD folder.
 * @param file - The track's .cda file.
 * @param output - FLAC, MP3 or WAV, and how.
 * @param into - The folder the new file goes in.
 * @param signal - Cancels it.
 * @returns The new file's name.
 * @throws If the track can't be read or converted.
 */
async function ripTrack(
  cd: CdReader,
  folder: string,
  file: string,
  output: ConvertOutput,
  into: string,
  signal: AbortSignal
): Promise<string> {
  const temp = await mkdtemp(join(tmpdir(), 'setscribe-rip-'))
  try {
    const wav = `${file.slice(0, -extname(file).length)}.wav`
    const md5 = await cd.rip(join(folder, file), join(temp, wav), signal)
    return await convertFile(temp, wav, output, { sourceMd5: md5, bits: 16, signal, into })
  } finally {
    await rm(temp, { recursive: true, force: true })
  }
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
async function moveOriginals(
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
 * @param trash - Moves a file to the trash, or deletes it.
 * @param folder - The chosen folder.
 * @param results - The conversion results; `trashed` or `notTrashed` is set on those converted.
 */
async function trashOriginals(
  trash: (path: string) => Promise<void>,
  folder: string,
  results: ConvertResult[]
): Promise<void> {
  for (const r of results.filter((r) => r.ok)) {
    try {
      await trash(join(folder, r.file))
      r.trashed = true
    } catch (err) {
      r.notTrashed = cleanError(err)
    }
  }
}
