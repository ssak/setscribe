// "Line up by titles": a suggested track list, built from the files' existing
// titles, in which every track sits beside the file it belongs to.

import { alignByTitles, isMeaningfulTitle, isNotASongTitle } from '../../../shared/audio-match'
import type { AudioFileInfo } from '../../../shared/types'
import type { EditableTrack } from '../album'
import { nextTrackId } from './track-list'

/** A suggested track list and how many songs the titles placed. */
export interface LineUp {
  /** The tracks in their new order (not yet renumbered). */
  tracks: EditableTrack[]
  /** Songs placed beside a file whose title matches. */
  matched: number
}

/**
 * Suggests a track list that lines up with the files, using their titles.
 * Songs whose title matches a file go beside it. Between those, files titled
 * tuning, crowd and the like get "not a song" rows; other files are paired
 * with the songs left in between in order when the counts agree, and
 * otherwise get rows of their own (with their own title, e.g. the second part
 * of a split song). Songs no file was found for go to the end.
 *
 * @param files - The folder's files, in folder order.
 * @param tracks - The current tracks.
 * @returns The suggestion, or null if the titles don't place at least half
 * the songs (and at least two), or the suggestion is the current list.
 */
export function suggestLineUp(files: AudioFileInfo[], tracks: EditableTrack[]): LineUp | null {
  const pairs = alignByTitles(
    files.map((f) => (f.error ? undefined : f.title)),
    tracks.map((t) => t.title)
  )
  if (pairs.length < 2 || pairs.length < tracks.length / 2) return null

  let nextId = nextTrackId(tracks)
  const result: EditableTrack[] = []
  const leftOver: EditableTrack[] = []
  /**
   * Adds a new row for a file that has no song of its own.
   *
   * @param file - The file.
   * @param notSong - Whether it's tuning, crowd noise or the like.
   * @param disc - The disc to put it on.
   */
  const addRow = (file: AudioFileInfo, notSong: boolean, disc: number): void => {
    const title = isMeaningfulTitle(file.title) ? file.title!.trim() : ''
    result.push({ id: nextId++, title, track: 0, disc, ...(notSong ? { notSong: true } : {}) })
  }

  const bounds: [number, number][] = [[-1, -1], ...pairs, [files.length, tracks.length]]
  for (let k = 0; k < bounds.length - 1; k++) {
    const [f0, t0] = bounds[k]
    const [f1, t1] = bounds[k + 1]
    const gapFiles = files.slice(f0 + 1, f1)
    const queue = tracks.slice(t0 + 1, t1)
    const songFiles = gapFiles.filter((f) => !isNotASongTitle(f.title))
    const inOrder = songFiles.length === queue.length
    for (const file of gapFiles) {
      // A row takes the disc (set) of the song after it, e.g. a split song opening set 2.
      const disc = tracks[t1]?.disc ?? result.at(-1)?.disc ?? 1
      if (isNotASongTitle(file.title)) addRow(file, true, disc)
      else if (inOrder || (!isMeaningfulTitle(file.title) && queue.length > 0)) {
        result.push(queue.shift()!)
      } else addRow(file, false, disc)
    }
    leftOver.push(...queue)
    if (k < pairs.length) result.push(tracks[t1])
  }
  const suggested = [...result, ...leftOver]

  const same =
    suggested.length === tracks.length &&
    suggested.every((t, i) => t.id === tracks[i].id && !!t.notSong === !!tracks[i].notSong)
  return same ? null : { tracks: suggested, matched: pairs.length }
}
