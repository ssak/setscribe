// Which audio files a folder has, and what format each one really is.
//
// The format is decided by the file's content (its first bytes), falling back
// to the extension when the content doesn't say.

import { open, readdir } from 'node:fs/promises'
import { extname } from 'node:path'
import type { AudioFormat } from '../../shared/types'

/** File extensions listed in a folder, and the format each one implies. */
export const AUDIO_EXTENSIONS: Readonly<Record<string, AudioFormat>> = {
  '.flac': 'flac',
  '.mp3': 'mp3',
  '.aac': 'aac',
  '.m4a': 'mp4',
  '.mp4': 'mp4',
  '.alac': 'mp4'
}

export const FORMAT_LABELS: Readonly<Record<AudioFormat, string>> = {
  flac: 'FLAC',
  mp3: 'MP3',
  aac: 'AAC',
  mp4: 'M4A'
}

const naturalOrder = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' })

/**
 * Lists the audio files directly inside a folder: files with a supported
 * extension (see {@link AUDIO_EXTENSIONS}), skipping hidden files and subfolders.
 *
 * @param folder - Absolute path of the folder to list.
 * @returns File names (not paths) in natural order, so "2.mp3" comes before "10.mp3".
 * @throws If the folder can't be read (e.g. it doesn't exist).
 */
export async function listAudioFiles(folder: string): Promise<string[]> {
  const entries = await readdir(folder, { withFileTypes: true })
  return entries
    .filter(
      (e) =>
        e.isFile() && !e.name.startsWith('.') && extname(e.name).toLowerCase() in AUDIO_EXTENSIONS
    )
    .map((e) => e.name)
    .sort(naturalOrder.compare)
}

/**
 * Identifies a file's audio format from its first bytes: an MP4 `ftyp` box,
 * a `fLaC` marker, or an MPEG/ADTS sync word, looking past an ID3v2 tag if
 * there is one. The extension is ignored.
 *
 * @param path - Path of the file to inspect.
 * @returns The format the content shows, or null if the bytes aren't recognised.
 * @throws If the file can't be opened.
 */
export async function sniffFormat(path: string): Promise<AudioFormat | null> {
  const fh = await open(path, 'r')
  try {
    const head = Buffer.alloc(12)
    const { bytesRead } = await fh.read(head, 0, 12, 0)
    if (bytesRead >= 8 && head.toString('latin1', 4, 8) === 'ftyp') return 'mp4'

    // Skip an ID3v2 tag in front of FLAC, MP3 or AAC audio.
    let at = 0
    if (bytesRead >= 10 && head.toString('latin1', 0, 3) === 'ID3') {
      const size =
        ((head[6] & 0x7f) << 21) |
        ((head[7] & 0x7f) << 14) |
        ((head[8] & 0x7f) << 7) |
        (head[9] & 0x7f)
      at = 10 + size + (head[5] & 0x10 ? 10 : 0)
    }
    const b = Buffer.alloc(4)
    const r = await fh.read(b, 0, 4, at)
    if (r.bytesRead < 4) return null
    if (b.toString('latin1') === 'fLaC') return 'flac'
    if (b[0] === 0xff && (b[1] & 0xe0) === 0xe0) {
      const layer = (b[1] >> 1) & 0x3
      // ADTS (AAC) frames use the MPEG sync word with layer bits 00.
      if ((b[1] & 0xf0) === 0xf0 && layer === 0) return 'aac'
      if (layer !== 0) return 'mp3'
    }
    return null
  } finally {
    await fh.close()
  }
}

export interface DetectedFormat {
  format: AudioFormat
  /** Set when the extension and the content disagree. */
  note?: string
}

/**
 * Decides a file's format: by its content when recognisable, otherwise by its
 * extension. When the two disagree the content wins and a note explains why.
 *
 * @param path - Path of the file.
 * @returns The format, plus a `note` when the extension doesn't match the content.
 * @throws If neither the content nor the extension is a supported audio format.
 */
export async function detectFormat(path: string): Promise<DetectedFormat> {
  const ext = extname(path).toLowerCase()
  const byName = AUDIO_EXTENSIONS[ext]
  const byContent = await sniffFormat(path)
  const format = byContent ?? byName
  if (!format) throw new Error('Not a recognised audio file (FLAC, MP3, AAC or M4A).')
  if (byContent && byName && byContent !== byName) {
    return { format, note: `Named ${ext} but contains ${FORMAT_LABELS[byContent]} audio.` }
  }
  return { format }
}
