// The tag fields this app writes, and helpers for comparing a file's
// existing tags with the values from the (possibly edited) setlist.

import type { Album, ExistingTags, SharedKey, Track } from './types'

export const TAG_FIELDS = [
  { key: 'TITLE', label: 'Title' },
  { key: 'TRACKNUMBER', label: 'Track' },
  { key: 'TRACKTOTAL', label: 'Track total' },
  { key: 'DISCNUMBER', label: 'Disc' },
  { key: 'DISCTOTAL', label: 'Disc total' },
  { key: 'ALBUM', label: 'Album' },
  { key: 'ARTIST', label: 'Artist' },
  { key: 'ALBUMARTIST', label: 'Album artist' },
  { key: 'DATE', label: 'Date' },
  { key: 'GENRE', label: 'Genre' }
] as const

/** The shared fields, in the order they're shown. */
export const SHARED_FIELDS: readonly { key: SharedKey; label: string }[] = [
  { key: 'ALBUM', label: 'Album' },
  { key: 'ARTIST', label: 'Artist' },
  { key: 'ALBUMARTIST', label: 'Album artist' },
  { key: 'DATE', label: 'Date' },
  { key: 'GENRE', label: 'Genre' }
]

/**
 * Gets the album's own value for a shared field.
 *
 * @param album - The album.
 * @param key - The field.
 * @returns Its value ("" if not set).
 */
export function albumValue(album: Album, key: SharedKey): string {
  switch (key) {
    case 'ALBUM':
      return album.albumTitle
    case 'ARTIST':
      return album.artist
    case 'ALBUMARTIST':
      return album.albumArtist
    case 'DATE':
      return album.date
    case 'GENRE':
      return album.genre ?? ''
  }
}

/**
 * Gets a track's value for a shared field: its own, else the album's.
 *
 * @param album - The album.
 * @param track - The track.
 * @param key - The field.
 * @returns The value ("" if not set).
 */
export function trackValue(album: Album, track: Track, key: SharedKey): string {
  return track.fields?.[key] ?? albumValue(album, key)
}

export type TagKey = (typeof TAG_FIELDS)[number]['key']

export const TAG_KEYS: ReadonlySet<string> = new Set(TAG_FIELDS.map((f) => f.key))

/**
 * Groups "KEY=value" comments by key. Keys are upper-cased; repeated keys
 * keep every value in order; entries without a key are ignored.
 *
 * @param comments - Vorbis comments as stored.
 * @returns Values by upper-cased key.
 */
export function groupComments(comments: string[]): ExistingTags {
  const tags: ExistingTags = {}
  for (const c of comments) {
    const eq = c.indexOf('=')
    if (eq <= 0) continue
    const key = c.slice(0, eq).toUpperCase()
    ;(tags[key] ??= []).push(c.slice(eq + 1))
  }
  return tags
}

/**
 * Gets a field's current value for display and comparison.
 *
 * @param tags - A file's existing tags (may be undefined).
 * @param key - Field key, any case.
 * @returns The value, repeated values joined with "; ", or undefined if not set.
 */
export function existingValue(tags: ExistingTags | undefined, key: string): string | undefined {
  const values = tags?.[key.toUpperCase()]
  return values && values.length > 0 ? values.join('; ') : undefined
}

/**
 * Lists the existing tags this app doesn't manage (genre, comments…), which
 * are kept as they are when writing.
 *
 * @param tags - A file's existing tags (may be undefined).
 * @returns [key, value] pairs sorted by key.
 */
export function otherTags(tags: ExistingTags | undefined): [string, string][] {
  return Object.keys(tags ?? {})
    .filter((k) => !TAG_KEYS.has(k))
    .sort()
    .map((k) => [k, existingValue(tags, k)!])
}

/**
 * Builds the values to write for one song.
 *
 * @param album - The (edited) album: title, artist, album artist, date and all tracks.
 * @param track - The song this file is paired with.
 * @returns Every field, trimmed (the track's own values for shared fields, else the album's); track and disc totals are computed from the album. An empty value means "remove this tag".
 */
export function tagsForTrack(album: Album, track: Track): Record<TagKey, string> {
  const discTotal = Math.max(0, ...album.tracks.map((t) => t.disc))
  return {
    TITLE: track.title.trim(),
    TRACKNUMBER: String(track.track),
    TRACKTOTAL: String(album.tracks.length),
    DISCNUMBER: String(track.disc),
    DISCTOTAL: String(discTotal),
    ALBUM: trackValue(album, track, 'ALBUM').trim(),
    ARTIST: trackValue(album, track, 'ARTIST').trim(),
    ALBUMARTIST: trackValue(album, track, 'ALBUMARTIST').trim(),
    DATE: trackValue(album, track, 'DATE').trim(),
    GENRE: trackValue(album, track, 'GENRE').trim()
  }
}

/**
 * Numbers tracks 1…N in list order.
 *
 * @param tracks - Tracks in their new order (any extra fields, like ids, are kept).
 * @returns A new array; tracks whose number didn't change are the same objects.
 */
export function renumber<T extends Track>(tracks: T[]): T[] {
  return tracks.map((t, i) => (t.track === i + 1 ? t : { ...t, track: i + 1 }))
}
