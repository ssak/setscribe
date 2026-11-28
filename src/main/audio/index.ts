// Audio tagging: one module per way tags are stored.
//
//   flac.ts   FLAC            Vorbis comments (our own reader/writer)
//   id3.ts    MP3, AAC        ID3v2           (node-taglib-sharp)
//   mp4.ts    M4A: AAC/ALAC   MP4 metadata    (node-taglib-sharp)
//
// detect.ts finds files and decides their format; taglib.ts and
// safe-write.ts are shared plumbing. The rest of the app uses only this file.

import type { AudioFormat } from '../../shared/types'
import { flac } from './flac'
import { aac, mp3 } from './id3'
import { mp4 } from './mp4'
import type { AudioTags, TagHandler } from './types'

export {
  AUDIO_EXTENSIONS,
  FORMAT_LABELS,
  detectFormat,
  listAudioFiles,
  sniffFormat
} from './detect'
export type { DetectedFormat } from './detect'
export type { AudioTags, TagHandler } from './types'

const HANDLERS: Readonly<Record<AudioFormat, TagHandler>> = { flac, mp3, aac, mp4 }

/**
 * Reads a file's existing tags using the handler for its format.
 *
 * @param path - Path of the audio file.
 * @param format - The file's format, usually from {@link detectFormat}.
 * @returns Its tags by Vorbis-style key (TITLE, ARTIST…) and a readable codec name.
 * @throws If the file can't be read as that format.
 */
export function readAudioTags(path: string, format: AudioFormat): Promise<AudioTags> {
  return HANDLERS[format].readTags(path)
}

/**
 * Writes tags into an audio file of any supported format, safely (see
 * {@link replaceViaTemp}). Fields not listed are left as they are.
 *
 * @param path - Path of the audio file.
 * @param format - The file's format, usually from {@link detectFormat}.
 * @param tags - Values to write by Vorbis-style key (TITLE, TRACKNUMBER…); an empty value removes that tag.
 * @returns Resolves once the file has been replaced.
 * @throws If the file can't be written, or a value can't be stored (the file is then unchanged).
 */
export function writeAudioTags(
  path: string,
  format: AudioFormat,
  tags: Record<string, string>
): Promise<void> {
  return HANDLERS[format].writeTags(path, tags)
}
