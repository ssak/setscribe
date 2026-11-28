// The interface every audio format module implements.

import type { ExistingTags } from '../../shared/tag-fields'

export interface AudioTags {
  /** Existing tags by Vorbis-style key (TITLE, ARTIST, DATE…). */
  tags: ExistingTags
  /** Human-readable codec, e.g. "FLAC", "MP3", "ALAC (M4A)". */
  codec: string
}

export interface TagHandler {
  readTags(path: string): Promise<AudioTags>
  /** Write tags (Vorbis-style keys). An empty value removes that tag. */
  writeTags(path: string, tags: Record<string, string>): Promise<void>
}
