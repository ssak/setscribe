// Changing the track list: inserting, duplicating and moving tracks, and
// where a dragged row would land.

import type { EditableTrack } from '../album'

/**
 * Picks an id for a new track.
 *
 * @param tracks - The current tracks.
 * @returns One more than the highest id (1 for an empty list).
 */
export function nextTrackId(tracks: EditableTrack[]): number {
  return Math.max(0, ...tracks.map((track) => track.id)) + 1
}

/**
 * Inserts an empty track at a position, on the same disc as the track it goes
 * before (or the last track's disc when added at the end).
 *
 * @param tracks - The tracks.
 * @param index - Where to insert it (0…length).
 * @returns The tracks with the new one, and its id.
 */
export function insertTrack(
  tracks: EditableTrack[],
  index: number
): { tracks: EditableTrack[]; id: number } {
  const id = nextTrackId(tracks)
  const disc = (tracks[index] ?? tracks.at(-1))?.disc ?? 1
  const next = [...tracks]
  next.splice(index, 0, { id, title: '', track: 0, disc })
  return { tracks: next, id }
}

/**
 * Copies a track to just after itself, e.g. for a song split across two files.
 *
 * @param tracks - The tracks.
 * @param index - The track to copy.
 * @returns The tracks with the copy, and its id.
 */
export function duplicateTrack(
  tracks: EditableTrack[],
  index: number
): { tracks: EditableTrack[]; id: number } {
  const id = nextTrackId(tracks)
  const next = [...tracks]
  next.splice(index + 1, 0, { ...tracks[index], id })
  return { tracks: next, id }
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
  const rowBelow = midpoints.findIndex((midpoint) => y < midpoint)
  return rowBelow === -1 ? midpoints.length : rowBelow
}
