// The interface every audio format module implements.

import type { ExistingTags } from '../../shared/types'

/** What reading a file's tags gives. */
export interface AudioTags {
  /** Existing tags by Vorbis-style key (TITLE, ARTIST, DATE…). */
  tags: ExistingTags
  /** Human-readable codec, e.g. "FLAC", "MP3", "ALAC (M4A)". */
  codec: string
}

/** Reads and writes the tags of one audio format. */
export interface TagHandler {
  /**
   * Reads a file's existing tags.
   *
   * @param path - Path of the audio file.
   * @returns Tags by Vorbis-style key, and a readable codec name.
   */
  readTags(path: string): Promise<AudioTags>
  /**
   * Writes tags (Vorbis-style keys) safely. An empty value removes that tag.
   *
   * @param path - Path of the audio file.
   * @param tags - Values to write by key.
   * @returns Resolves once the file has been replaced.
   */
  writeTags(path: string, tags: Record<string, string>): Promise<void>
}
