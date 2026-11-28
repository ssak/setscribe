// The tag fields this app writes, and helpers for comparing a file's
// existing tags with the values from the (possibly edited) setlist.

import type { ExportRequest, Track } from './setlist-types'

export const TAG_FIELDS = [
  { key: 'TITLE', label: 'Title' },
  { key: 'TRACKNUMBER', label: 'Track' },
  { key: 'TRACKTOTAL', label: 'Track total' },
  { key: 'DISCNUMBER', label: 'Disc' },
  { key: 'DISCTOTAL', label: 'Disc total' },
  { key: 'ALBUM', label: 'Album' },
  { key: 'ARTIST', label: 'Artist' },
  { key: 'ALBUMARTIST', label: 'Album artist' },
  { key: 'DATE', label: 'Date' }
] as const

export type TagKey = (typeof TAG_FIELDS)[number]['key']

export const TAG_KEYS: ReadonlySet<string> = new Set(TAG_FIELDS.map((f) => f.key))

/** A file's existing Vorbis comments: upper-cased key → values (a key may repeat). */
export type ExistingTags = Record<string, string[]>

/** Group "KEY=value" comments by upper-cased key. Entries without "=" are ignored. */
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

/** A field's current value for display/comparison; repeated values are joined with "; ". */
export function existingValue(tags: ExistingTags | undefined, key: string): string | undefined {
  const values = tags?.[key.toUpperCase()]
  return values && values.length > 0 ? values.join('; ') : undefined
}

/** Existing tags this app doesn't manage (kept as-is when writing), sorted by key. */
export function otherTags(tags: ExistingTags | undefined): [string, string][] {
  return Object.keys(tags ?? {})
    .filter((k) => !TAG_KEYS.has(k))
    .sort()
    .map((k) => [k, existingValue(tags, k)!])
}

/** The values to write for one song. An empty value means "remove this tag". */
export function tagsForTrack(album: ExportRequest, track: Track): Record<TagKey, string> {
  const discTotal = Math.max(0, ...album.tracks.map((t) => t.disk))
  return {
    TITLE: track.title.trim(),
    TRACKNUMBER: String(track.track),
    TRACKTOTAL: String(album.tracks.length),
    DISCNUMBER: String(track.disk),
    DISCTOTAL: String(discTotal),
    ALBUM: album.albumTitle.trim(),
    ARTIST: album.artist.trim(),
    ALBUMARTIST: album.albumArtist.trim(),
    DATE: album.date.trim()
  }
}

/** Number tracks 1…N in list order. */
export function renumber<T extends Track>(tracks: T[]): T[] {
  return tracks.map((t, i) => (t.track === i + 1 ? t : { ...t, track: i + 1 }))
}
