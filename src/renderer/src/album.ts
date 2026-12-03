// The editable album the UI works on: an album with tracks that keep stable
// ids, the values every track shares (or overrides), and what blocks writing.

import type { Album, LookupResult, SharedKey, Track } from '../../shared/types'
import { albumValue, renumber, trackValue } from '../../shared/tag-fields'
import { noun, plural } from '../../shared/text'

/** A track with a stable id, so rows stay steady while tracks are reordered and deleted. */
export interface EditableTrack extends Track {
  id: number
}

/** An album whose tracks have stable ids. */
export interface EditableAlbum extends Album {
  tracks: EditableTrack[]
}

/**
 * Builds the editable album from a show. Album artist starts as the artist,
 * and each track gets a stable id.
 *
 * @param result - The show's details and songs.
 * @param albumTitle - The title to start with (empty if the user must choose one).
 * @returns The editable album.
 */
export function albumFromLookup(result: LookupResult, albumTitle: string): EditableAlbum {
  return {
    albumTitle,
    artist: result.show.artist,
    albumArtist: result.albumArtist ?? result.show.artist,
    date: result.show.date,
    ...(result.genre ? { genre: result.genre } : {}),
    tracks: renumber(result.tracks.map((track, index) => ({ ...track, id: index + 1 })))
  }
}

/**
 * Sets the album's own value for a shared field.
 *
 * @param album - The album.
 * @param key - The field.
 * @param value - The new value.
 * @returns The album with that value (tracks unchanged).
 */
function withAlbumValue(album: EditableAlbum, key: SharedKey, value: string): EditableAlbum {
  switch (key) {
    case 'ALBUM':
      return { ...album, albumTitle: value }
    case 'ARTIST':
      return { ...album, artist: value }
    case 'ALBUMARTIST':
      return { ...album, albumArtist: value }
    case 'DATE':
      return { ...album, date: value }
    case 'GENRE':
      return { ...album, genre: value }
  }
}

/**
 * Describes a shared field across the tracks: the value they all have, or
 * that they differ.
 *
 * @param album - The album.
 * @param key - The field.
 * @returns The value every track has (the album's if there are no tracks), and whether they differ.
 */
export function sharedState(
  album: EditableAlbum,
  key: SharedKey
): { value: string; mixed: boolean } {
  const values = new Set(album.tracks.map((track) => trackValue(album, track, key)))
  if (values.size > 1) return { value: '', mixed: true }
  return { value: values.size === 1 ? [...values][0] : albumValue(album, key), mixed: false }
}

/**
 * Gives every track the same value for a shared field: the album's value
 * becomes it, and the tracks' own values for it are dropped.
 *
 * @param album - The album.
 * @param key - The field.
 * @param value - The value for every track.
 * @returns The updated album.
 */
export function applyShared(album: EditableAlbum, key: SharedKey, value: string): EditableAlbum {
  const updated = withAlbumValue(album, key, value)
  return {
    ...updated,
    tracks: album.tracks.map((track) => {
      if (track.fields?.[key] === undefined) return track
      const otherFields = { ...track.fields }
      delete otherFields[key]
      return { ...track, fields: otherFields }
    })
  }
}

/**
 * Sets one track's value for a shared field. A value equal to the album's
 * isn't kept separately, so the track follows the album again.
 *
 * @param album - The album.
 * @param track - The track.
 * @param key - The field.
 * @param value - The track's value.
 * @returns The updated track.
 */
export function withTrackValue(
  album: EditableAlbum,
  track: EditableTrack,
  key: SharedKey,
  value: string
): EditableTrack {
  const fields = { ...track.fields }
  if (value === albumValue(album, key)) delete fields[key]
  else fields[key] = value
  return { ...track, fields }
}

/**
 * Lists why the album can't be exported yet.
 *
 * @param album - The album.
 * @returns Messages for a missing title, no tracks, or untitled tracks; empty when it can be exported.
 */
export function albumProblems(album: EditableAlbum): string[] {
  const problems: string[] = []
  if (
    album.tracks.some((track) => !trackValue(album, track, 'ALBUM').trim()) ||
    (album.tracks.length === 0 && !album.albumTitle.trim())
  ) {
    problems.push('Set an album title to export this show.')
  }
  if (album.tracks.length === 0) problems.push('Add at least one track.')
  const untitled = album.tracks.filter((track) => !track.title.trim()).map((track) => track.track)
  if (untitled.length > 0) {
    problems.push(
      `${noun(untitled.length, 'Track')} ${untitled.join(', ')} ${noun(untitled.length, 'has', 'have')} no title.`
    )
  }
  return problems
}

/**
 * Describes how many songs (and other tracks) the album has.
 *
 * @param tracks - The tracks.
 * @returns e.g. "19 songs" or "19 songs · 2 other tracks".
 */
export function describeTrackCount(tracks: EditableTrack[]): string {
  const others = tracks.filter((track) => track.notSong).length
  const songs = plural(tracks.length - others, 'song')
  return others > 0 ? `${songs} · ${plural(others, 'other track')}` : songs
}
