// Converting lossless files SetScribe can't tag (SHN, APE, WavPack, WAV,
// AIFF) to FLAC or MP3 (or, from a CD, WAV), with the ffmpeg that ships with
// the app; also asking ffmpeg what a file holds and hashing its decoded audio.

import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { lstat, readdir, rename, rm } from 'node:fs/promises'
import { extname, join } from 'node:path'
import ffmpegStatic from 'ffmpeg-static'
import type {
  AudioProbe,
  ConvertibleFile,
  ConvertibleFormat,
  ConvertOutput,
  Mp3Quality
} from '../../shared/types'
import { naturalOrder } from './detect'

/** File extensions that can be converted, and the format each one is. */
export const CONVERTIBLE_EXTENSIONS: Readonly<Record<string, ConvertibleFormat>> = {
  '.shn': 'shn',
  '.ape': 'ape',
  '.wv': 'wavpack',
  '.wav': 'wav',
  '.aif': 'aiff',
  '.aiff': 'aiff',
  '.cda': 'cda'
}

/**
 * Lists the convertible files directly inside a folder, skipping hidden
 * files and subfolders.
 *
 * @param folder - The folder.
 * @param audioCds - True to include audio CD tracks (.cda), where they can be read.
 * @returns The files in natural order, with their formats.
 * @throws If the folder can't be read.
 */
export async function listConvertibleFiles(
  folder: string,
  audioCds = false
): Promise<ConvertibleFile[]> {
  const entries = await readdir(folder, { withFileTypes: true })
  return entries
    .filter((entry) => entry.isFile() && !entry.name.startsWith('.'))
    .map((entry) => ({
      name: entry.name,
      format: CONVERTIBLE_EXTENSIONS[extname(entry.name).toLowerCase()]
    }))
    .filter(
      (file): file is ConvertibleFile =>
        file.format !== undefined && (audioCds || file.format !== 'cda')
    )
    .sort((a, b) => naturalOrder.compare(a.name, b.name))
}

/**
 * Finds the bundled ffmpeg. In a packaged app it sits outside the asar
 * archive, where it can be run.
 *
 * @param path - Where ffmpeg-static says it is (for tests).
 * @returns The path to run.
 * @throws If there's no ffmpeg for this system.
 */
export function ffmpegPath(path: string | null = ffmpegStatic): string {
  if (!path) throw new Error('Converting isn’t available: there’s no ffmpeg for this system.')
  return path.replace(/([\\/])app\.asar([\\/])/, '$1app.asar.unpacked$2')
}

/** Thrown when a conversion is cancelled. */
export class CancelledError extends Error {
  constructor() {
    super('Cancelled.')
    this.name = 'CancelledError'
  }
}

/**
 * Runs ffmpeg and collects its output.
 *
 * @param args - Its arguments.
 * @param signal - Stops it (killing ffmpeg) when aborted.
 * @param bin - The program to run (for tests).
 * @returns What it printed.
 * @throws CancelledError if aborted; an Error with ffmpeg's last message if it fails.
 */
export function runFfmpeg(
  args: string[],
  signal?: AbortSignal,
  bin = ffmpegPath()
): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new CancelledError())
    const child = spawn(bin, args, { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] })
    let stdout = ''
    let stderr = ''
    const abort = (): void => {
      child.kill()
    }
    signal?.addEventListener('abort', abort, { once: true })
    child.stdout.on('data', (chunk: Buffer) => (stdout += chunk.toString()))
    child.stderr.on('data', (chunk: Buffer) => (stderr += chunk.toString()))
    child.on('error', (err) => {
      signal?.removeEventListener('abort', abort)
      reject(err)
    })
    child.on('close', (code) => {
      signal?.removeEventListener('abort', abort)
      if (signal?.aborted) return reject(new CancelledError())
      if (code === 0) return resolve({ stdout, stderr })
      const lastLine = stderr.trim().split(/\r?\n/).pop() || `ffmpeg stopped (code ${code}).`
      reject(new Error(lastLine))
    })
  })
}

/**
 * Reads the audio stream's details from what `ffmpeg -i` prints, e.g.
 * "Audio: shorten, 44100 Hz, stereo, s16p" or "Audio: flac, 96000 Hz, stereo, s32 (24 bit)".
 *
 * @param stderr - ffmpeg's output.
 * @returns The sample rate, channels and bits per sample, or null if there's no audio stream.
 */
export function parseProbe(stderr: string): AudioProbe | null {
  const audio = /Audio: [^,]+, (\d+) Hz, ([^,]+), ([a-z0-9]+)(?: \((\d+) bit\))?/.exec(stderr)
  if (!audio) return null
  const [, sampleRate, channelLayout, sampleFormat, bitsInBrackets] = audio
  const layout = channelLayout.trim()
  // "mono", "stereo", or a count such as "6 channels".
  const channels =
    layout === 'mono' ? 1 : layout === 'stereo' ? 2 : Number(/^(\d+)/.exec(layout)?.[1] ?? 0)
  // "(24 bit)" when given, else from the sample format ("s16p" → 16).
  const bits = bitsInBrackets
    ? Number(bitsInBrackets)
    : Number(/^[su](\d+)p?$/.exec(sampleFormat)?.[1] ?? NaN)
  return {
    sampleRate: Number(sampleRate),
    channels,
    ...(Number.isFinite(bits) ? { bits } : {})
  }
}

/**
 * Asks ffmpeg what a file holds.
 *
 * @param path - The file.
 * @returns Its details, or null if ffmpeg can't read it.
 */
export async function probeAudio(path: string): Promise<AudioProbe | null> {
  try {
    const { stderr } = await runFfmpeg(['-hide_banner', '-i', path, '-t', '0', '-f', 'null', '-'])
    return parseProbe(stderr)
  } catch {
    return null
  }
}

/** ffmpeg's arguments for each MP3 quality: a VBR preset or a constant bitrate. */
const MP3_ARGS: Readonly<Record<Mp3Quality, string[]>> = {
  v0: ['-q:a', '0'],
  v2: ['-q:a', '2'],
  '320': ['-b:a', '320k'],
  '256': ['-b:a', '256k'],
  '192': ['-b:a', '192k']
}

/**
 * Builds the ffmpeg arguments for one conversion. The audio stream and any
 * tags the source has are kept; bit depth and sample rate are kept for FLAC
 * and WAV.
 *
 * @param src - The source file.
 * @param dest - The file to write (its extension picks the container).
 * @param output - FLAC with a compression level, MP3 with a quality, or WAV.
 * @param bits - The source's bits per sample: WAV is 24-bit above 16, else 16-bit.
 * @returns The arguments.
 */
export function encodeArgs(src: string, dest: string, output: ConvertOutput, bits = 16): string[] {
  const codec =
    output.format === 'flac'
      ? ['-c:a', 'flac', '-compression_level', String(output.level)]
      : output.format === 'mp3'
        ? ['-c:a', 'libmp3lame', ...MP3_ARGS[output.quality]]
        : ['-c:a', bits > 16 ? 'pcm_s24le' : 'pcm_s16le']
  return ['-nostdin', '-hide_banner', '-y', '-i', src, '-map', '0:a', ...codec, dest]
}

/**
 * Hashes a file's decoded audio, as shntool's audio MD5s (.st5) do: the MD5
 * of the little-endian PCM samples.
 *
 * @param path - The file.
 * @param bits - 24 for 24-bit audio; otherwise the samples are hashed as 16-bit.
 * @param signal - Cancels it.
 * @param bin - The program to run (for tests).
 * @returns The MD5, in lower-case hex.
 */
export async function pcmMd5(
  path: string,
  bits = 16,
  signal?: AbortSignal,
  bin = ffmpegPath()
): Promise<string> {
  const codec = bits > 16 ? 'pcm_s24le' : 'pcm_s16le'
  const args = [
    '-nostdin',
    '-hide_banner',
    '-i',
    path,
    '-map',
    '0:a',
    '-c:a',
    codec,
    '-f',
    'md5',
    '-'
  ]
  const { stdout } = await runFfmpeg(args, signal, bin)
  const md5 = /MD5=([0-9a-f]{32})/.exec(stdout)?.[1]
  if (!md5) throw new Error('ffmpeg didn’t report the audio’s checksum.')
  return md5
}

/**
 * The name a converted file gets: the original's, with the new extension.
 *
 * @param name - The original's name.
 * @param output - What it's converted to.
 * @returns e.g. "gd77-05-08d1t01.flac".
 */
export function convertedName(name: string, output: ConvertOutput): string {
  return `${name.slice(0, name.length - extname(name).length)}.${output.format}`
}

/**
 * Checks whether something exists at a path.
 *
 * @param path - The path.
 * @returns True if it does.
 */
export async function exists(path: string): Promise<boolean> {
  return lstat(path).then(
    () => true,
    () => false
  )
}

/**
 * Converts one file in a folder, into the same folder or another one. The
 * result is written under a temporary name and only then given its own, so a
 * failed or cancelled conversion leaves nothing behind, and an existing file
 * is never replaced. A FLAC or WAV result must decode to exactly the original's audio.
 *
 * @param folder - The folder.
 * @param name - The file to convert.
 * @param output - FLAC, MP3 or WAV, and how.
 * @param options - The original's audio MD5 if already known (to save decoding it twice), its bits per sample, a signal to cancel, and the folder to write to (by default the file's own).
 * @returns The new file's name.
 * @throws If it can't be converted, the result doesn't match, the new name is taken, or it's cancelled.
 */
export async function convertFile(
  folder: string,
  name: string,
  output: ConvertOutput,
  options: { sourceMd5?: string; bits?: number; signal?: AbortSignal; into?: string } = {}
): Promise<string> {
  const { bits, signal } = options
  const into = options.into ?? folder
  const target = convertedName(name, output)
  if (await exists(join(into, target))) throw new Error(`“${target}” is already in the folder.`)
  const temp = join(into, `.setscribe-convert-${randomBytes(4).toString('hex')}.${output.format}`)
  try {
    await runFfmpeg(encodeArgs(join(folder, name), temp, output, bits), signal)
    if (output.format !== 'mp3') {
      const originalMd5 = options.sourceMd5 ?? (await pcmMd5(join(folder, name), bits, signal))
      if ((await pcmMd5(temp, bits, signal)) !== originalMd5) {
        throw new Error(
          `The ${output.format.toUpperCase()} file doesn’t hold exactly the same audio, so it wasn’t kept.`
        )
      }
    }
    if (await exists(join(into, target))) throw new Error(`“${target}” is already in the folder.`)
    await rename(temp, join(into, target))
    return target
  } finally {
    await rm(temp, { force: true })
  }
}
