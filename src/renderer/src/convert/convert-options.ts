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

export const FORMAT_NAMES: Readonly<Record<ConvertibleFormat, string>> = {
  shn: 'SHN',
  ape: 'APE',
  wavpack: 'WavPack',
  wav: 'WAV',
  aiff: 'AIFF',
  cda: 'CD'
}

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
  mp3: Mp3Quality
  /** "copy" for a folder that can't be written to (a CD): the new files are saved elsewhere. */
  originals: 'subfolder' | 'keep' | 'trash' | 'copy'
  subfolder: string
  /** With "copy", the name of the folder the new files are saved in. */
  saveAs: string
}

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
  return MP3_QUALITIES.find((q) => q.id === stored)?.id ?? 'v0'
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
  const done = new Set(folder.files.map((f) => stem(f.name)))
  return (folder.convertible?.files ?? []).filter((f) => !done.has(stem(f.name)))
}

/**
 * Names the subfolder the originals go into: the format's usual extension
 * when they're all one format ("shn"), otherwise "originals".
 *
 * @param files - The files to convert.
 * @returns The suggested name.
 */
export function defaultSubfolder(files: ConvertibleFile[]): string {
  const formats = new Set(files.map((f) => f.format))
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
  const name = trimmed.slice(Math.max(trimmed.lastIndexOf('/'), trimmed.lastIndexOf('\\')) + 1)
  if (isSafeFileName(name) && !/^[a-z]$/i.test(name)) return name
  const stem = textFiles[0]?.replace(/\.[^.]*$/, '')
  return stem && isSafeFileName(stem) ? stem : 'CD'
}

/**
 * Describes the files found: "14 SHN files", "12 SHN and 2 WAV files", or
 * "11 CD tracks" for an audio CD on Windows.
 *
 * @param files - The files.
 * @returns The description.
 */
export function describeFiles(files: ConvertibleFile[]): string {
  if (files.length > 0 && files.every((f) => f.format === 'cda')) {
    return plural(files.length, 'CD track')
  }
  const counts = new Map<ConvertibleFormat, number>()
  for (const f of files) counts.set(f.format, (counts.get(f.format) ?? 0) + 1)
  const parts = [...counts].map(([format, n]) => `${n} ${FORMAT_NAMES[format]}`)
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
    files: files.map((f) => f.name),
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
 * Sums up a conversion: how many files converted, matched their checksums,
 * and were moved or put in the trash.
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
  const ok = results.filter((r) => r.ok)
  const checked = ok.filter((r) => r.checksum === 'ok').length
  const moved = ok.filter((r) => r.moved).length
  const trashed = ok.filter((r) => r.trashed).length
  const notTrashed = ok.filter((r) => r.notTrashed).length
  return [
    ok.length === results.length
      ? `${verb} ${plural(ok.length, unit)}.`
      : `${verb} ${ok.length} of ${plural(results.length, unit)}.`,
    checked > 0 ? `${checked} matched the folder’s checksums.` : '',
    savedIn && ok.length > 0 ? `Saved in ${savedIn}/.` : '',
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
