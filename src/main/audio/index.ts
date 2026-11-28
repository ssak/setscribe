// Audio tagging: one module per way tags are stored.
//
//   flac.ts   FLAC            Vorbis comments (our own reader/writer)
//   id3.ts    MP3, AAC        ID3v2           (node-taglib-sharp)
//   mp4.ts    M4A: AAC/ALAC   MP4 metadata    (node-taglib-sharp)
//
// detect.ts finds files and decides their format; taglib.ts and
// safe-write.ts are shared plumbing. The rest of the app uses only this file.

import type { AudioFormat } from '../../shared/audio-match'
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

export function readAudioTags(path: string, format: AudioFormat): Promise<AudioTags> {
  return HANDLERS[format].readTags(path)
}

/** Write tags into an audio file of any supported format. Empty values remove tags. */
export function writeAudioTags(
  path: string,
  format: AudioFormat,
  tags: Record<string, string>
): Promise<void> {
  return HANDLERS[format].writeTags(path, tags)
}
