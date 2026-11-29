// The editable album the UI works on, built from a setlist.fm lookup.

import type { Album, LookupResult, Track } from '../../shared/types'
import { renumber } from '../../shared/tag-fields'
import { noun } from '../../shared/text'

/** A track with a stable id, so file pairings survive reordering and deletes. */
export interface EditableTrack extends Track {
  id: number
}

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
    albumArtist: result.show.artist,
    date: result.show.date,
    tracks: renumber(result.tracks.map((t, i) => ({ ...t, id: i + 1 })))
  }
}

/**
 * Lists why the album can't be exported yet.
 *
 * @param album - The album.
 * @returns Messages for a missing title, no tracks, or untitled tracks; empty when it can be exported.
 */
export function albumProblems(album: EditableAlbum): string[] {
  const problems: string[] = []
  if (!album.albumTitle.trim()) problems.push('Set an album title to export this show.')
  if (album.tracks.length === 0) problems.push('Add at least one track.')
  const untitled = album.tracks.filter((t) => !t.title.trim()).map((t) => t.track)
  if (untitled.length > 0) {
    problems.push(
      `${noun(untitled.length, 'Track')} ${untitled.join(', ')} ${noun(untitled.length, 'has', 'have')} no title.`
    )
  }
  return problems
}

/**
 * Picks an id for a new track.
 *
 * @param tracks - The current tracks.
 * @returns One more than the highest id (1 for an empty list).
 */
export function nextTrackId(tracks: EditableTrack[]): number {
  return Math.max(0, ...tracks.map((t) => t.id)) + 1
}

/**
 * Checks whether inserting an item at a point would actually move it.
 * Inserting just before or just after itself leaves it where it is.
 *
 * @param from - The item's current index.
 * @param to - The insertion index (0…length).
 * @returns True if the item would change place.
 */
export function movesItem(from: number, to: number): boolean {
  return to !== from && to !== from + 1
}

/**
 * Moves an item to an insertion point.
 *
 * @param items - The list.
 * @param from - The item's current index.
 * @param to - Where to insert it, as an index into the original list (0 = before the first item, `items.length` = after the last).
 * @returns A new list with the item moved, or the same list if `to` leaves it where it is.
 */
export function moveItem<T>(items: T[], from: number, to: number): T[] {
  if (!movesItem(from, to)) return items
  const next = [...items]
  const [item] = next.splice(from, 1)
  next.splice(to > from ? to - 1 : to, 0, item)
  return next
}

/**
 * Works out where a dragged row would be inserted.
 *
 * @param midpoints - The vertical middle of each row, top to bottom (page or viewport coordinates, matching `y`).
 * @param y - The pointer's vertical position.
 * @returns The insertion index: before the first row whose middle is below the pointer, or after the last row.
 */
export function insertionIndex(midpoints: number[], y: number): number {
  const i = midpoints.findIndex((m) => y < m)
  return i === -1 ? midpoints.length : i
}
