// The choices for converting SHN and other lossless files: their labels,
// defaults, and how they become a request.

import { isSafeFileName } from '../../../shared/file-names'
import { plural } from '../../../shared/text'
import type {
  AudioFolder,
  AudioProbe,
  ConvertibleFile,
  ConvertibleFormat,
  ConvertRequest,
  ConvertResult,
  Mp3Quality
} from '../../../shared/types'

/** Each convertible format's name as shown to the user. */
export const FORMAT_NAMES: Readonly<Record<ConvertibleFormat, string>> = {
  shn: 'SHN',
  ape: 'APE',
  wavpack: 'WavPack',
  wav: 'WAV',
  aiff: 'AIFF',
  cda: 'CD'
}

/** The MP3 qualities offered, best first, with their labels. */
export const MP3_QUALITIES: readonly { id: Mp3Quality; label: string }[] = [
  { id: 'v0', label: 'VBR V0 (about 245 kbps)' },
  { id: 'v2', label: 'VBR V2 (about 190 kbps)' },
  { id: '320', label: '320 kbps' },
  { id: '256', label: '256 kbps' },
  { id: '192', label: '192 kbps' }
]

/** The choices as the panel holds them. */
export interface ConvertChoices {
  /** "wav" only when ripping a CD. */
  format: 'flac' | 'mp3' | 'wav'
  /** FLAC compression level, 0–8. */
  level: number
  /** MP3 quality. */
  mp3: Mp3Quality
  /** "copy" for a folder that can't be written to (a CD): the new files are saved elsewhere. */
  originals: 'subfolder' | 'keep' | 'trash' | 'copy'
  /** With "subfolder", the name of the subfolder the originals are moved into. */
  subfolder: string
  /** With "copy", the name of the folder the new files are saved in. */
  saveAs: string
}

/** The FLAC compression level used unless another is chosen (ffmpeg's own default). */
export const DEFAULT_LEVEL = 5

/**
 * Reads a stored FLAC level.
 *
 * @param stored - What was remembered.
 * @returns The level, or the default if it isn't one.
 */
export function parseLevel(stored: string): number {
  return /^[0-8]$/.test(stored) ? Number(stored) : DEFAULT_LEVEL
}

/**
 * Reads a stored MP3 quality.
 *
 * @param stored - What was remembered.
 * @returns The quality, or V0 if it isn't one.
 */
export function parseMp3(stored: string): Mp3Quality {
  return MP3_QUALITIES.find((quality) => quality.id === stored)?.id ?? 'v0'
}

/**
 * Lists the folder's convertible files that haven't been converted yet: those
 * with no audio file of the same name beside them (e.g. "d1t01.shn" once
 * "d1t01.flac" is there).
 *
 * @param folder - The folder as scanned.
 * @returns The files still to convert.
 */
export function pendingConversions(folder: AudioFolder): ConvertibleFile[] {
  const stem = (name: string): string => name.replace(/\.[^.]*$/, '').toLowerCase()
  const converted = new Set(folder.files.map((file) => stem(file.name)))
  return (folder.convertible?.files ?? []).filter((file) => !converted.has(stem(file.name)))
}

/**
 * Names the subfolder the originals go into: the format's usual extension
 * when they're all one format ("shn"), otherwise "originals".
 *
 * @param files - The files to convert.
 * @returns The suggested name.
 */
export function defaultSubfolder(files: ConvertibleFile[]): string {
  const formats = new Set(files.map((file) => file.format))
  if (formats.size !== 1) return 'originals'
  const [format] = formats
  return format === 'wavpack' ? 'wv' : format
}

/**
 * Names the folder that files converted from a CD are saved in: the CD
 * folder's own name, or, for a drive ("D:\\", "/mnt/d", "cdda:host=sr0"),
 * the name of its first text file without the extension, else "CD".
 *
 * @param folder - The CD folder's path.
 * @param textFiles - The names of its text files, the likeliest setlist first.
 * @returns The suggested name.
 */
export function defaultSaveAs(folder: string, textFiles: string[]): string {
  const trimmed = folder.replace(/[\\/]+$/, '')
  const folderName = trimmed.slice(
    Math.max(trimmed.lastIndexOf('/'), trimmed.lastIndexOf('\\')) + 1
  )
  // A drive's "name" is unusable ("D:", "cdda:host=sr0") or a lone letter ("d" in /mnt/d).
  if (isSafeFileName(folderName) && !/^[a-z]$/i.test(folderName)) return folderName
  const textStem = textFiles[0]?.replace(/\.[^.]*$/, '')
  return textStem && isSafeFileName(textStem) ? textStem : 'CD'
}

/**
 * Describes the files found: "14 SHN files", "12 SHN and 2 WAV files", or
 * "11 CD tracks" for an audio CD on Windows.
 *
 * @param files - The files.
 * @returns The description.
 */
export function describeFiles(files: ConvertibleFile[]): string {
  if (files.length > 0 && files.every((file) => file.format === 'cda')) {
    return plural(files.length, 'CD track')
  }
  const filesPerFormat = new Map<ConvertibleFormat, number>()
  for (const file of files) {
    filesPerFormat.set(file.format, (filesPerFormat.get(file.format) ?? 0) + 1)
  }
  const parts = [...filesPerFormat].map(([format, count]) => `${count} ${FORMAT_NAMES[format]}`)
  const list = parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}` : parts[0]
  return `${list} ${files.length === 1 ? 'file' : 'files'}`
}

/**
 * Describes what a file holds: "16-bit 44.1 kHz stereo".
 *
 * @param about - What ffmpeg reported.
 * @returns The description.
 */
export function describeProbe(about: AudioProbe): string {
  const rate = `${Number((about.sampleRate / 1000).toFixed(1))} kHz`
  const channels =
    about.channels === 1
      ? 'mono'
      : about.channels === 2
        ? 'stereo'
        : plural(about.channels, 'channel')
  return [about.bits ? `${about.bits}-bit` : '', rate, channels].filter(Boolean).join(' ')
}

/**
 * Turns the choices into a request.
 *
 * @param folder - The chosen folder.
 * @param files - The files to convert.
 * @param choices - The panel's choices.
 * @returns The request.
 */
export function toRequest(
  folder: string,
  files: ConvertibleFile[],
  choices: ConvertChoices
): ConvertRequest {
  return {
    folder,
    files: files.map((file) => file.name),
    output:
      choices.format === 'flac'
        ? { format: 'flac', level: choices.level }
        : choices.format === 'mp3'
          ? { format: 'mp3', quality: choices.mp3 }
          : { format: 'wav' },
    originals:
      choices.originals === 'subfolder'
        ? { mode: 'subfolder', name: choices.subfolder.trim() }
        : choices.originals === 'copy'
          ? { mode: 'copy', name: choices.saveAs.trim() }
          : { mode: choices.originals }
  }
}

/**
 * Sums up a conversion: how many files converted and matched their
 * checksums, where the new files were saved, and how many originals were
 * moved, put in the trash (or deleted), or couldn't be.
 *
 * @param results - Each file's result.
 * @param subfolder - Where the originals were to go, if anywhere.
 * @param permanent - True if originals were deleted rather than put in the trash.
 * @param savedIn - The folder the new files were saved in, when not beside the originals.
 * @param verb - "Converted", or "Ripped" for an audio CD.
 * @param unit - "file", or "track" for an audio CD.
 * @returns The sentences.
 */
export function summary(
  results: ConvertResult[],
  subfolder: string | null,
  permanent: boolean,
  savedIn: string | null,
  verb: string,
  unit: string
): string {
  const converted = results.filter((result) => result.ok)
  const checked = converted.filter((result) => result.checksum === 'ok').length
  const moved = converted.filter((result) => result.moved).length
  const trashed = converted.filter((result) => result.trashed).length
  const notTrashed = converted.filter((result) => result.notTrashed).length
  return [
    converted.length === results.length
      ? `${verb} ${plural(converted.length, unit)}.`
      : `${verb} ${converted.length} of ${plural(results.length, unit)}.`,
    checked > 0 ? `${checked} matched the folder’s checksums.` : '',
    savedIn && converted.length > 0 ? `Saved in ${savedIn}/.` : '',
    subfolder && moved > 0 ? `${plural(moved, 'original')} moved to ${subfolder}/.` : '',
    trashed > 0
      ? `${plural(trashed, 'original')} ${permanent ? 'deleted' : 'moved to the trash'}.`
      : '',
    notTrashed > 0
      ? `${plural(notTrashed, 'original')} couldn’t be ${permanent ? 'deleted' : 'moved to the trash'}, so ${notTrashed === 1 ? 'it was' : 'they were'} left in place.`
      : ''
  ]
    .filter(Boolean)
    .join(' ')
}
