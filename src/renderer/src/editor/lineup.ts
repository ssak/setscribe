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
    files.map((file) => (file.error ? undefined : file.title)),
    tracks.map((track) => track.title)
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

  // Each matched [file index, track index] pair anchors a song beside its file.
  // Walk the gaps between anchors (with a sentinel before the start and after
  // the end), placing the gap's files and songs, then the anchor's song.
  const anchors: [number, number][] = [[-1, -1], ...pairs, [files.length, tracks.length]]
  for (let gap = 0; gap < anchors.length - 1; gap++) {
    const [fileBefore, trackBefore] = anchors[gap]
    const [fileAfter, trackAfter] = anchors[gap + 1]
    const gapFiles = files.slice(fileBefore + 1, fileAfter)
    const gapSongs = tracks.slice(trackBefore + 1, trackAfter)
    const songFiles = gapFiles.filter((file) => !isNotASongTitle(file.title))
    const inOrder = songFiles.length === gapSongs.length
    for (const file of gapFiles) {
      // A row takes the disc (set) of the song after it, e.g. a split song opening set 2.
      const disc = tracks[trackAfter]?.disc ?? result.at(-1)?.disc ?? 1
      if (isNotASongTitle(file.title)) addRow(file, true, disc)
      else if (inOrder || (!isMeaningfulTitle(file.title) && gapSongs.length > 0)) {
        result.push(gapSongs.shift()!)
      } else addRow(file, false, disc)
    }
    leftOver.push(...gapSongs)
    // The last anchor is the end sentinel, which has no song.
    if (gap < pairs.length) result.push(tracks[trackAfter])
  }
  const suggested = [...result, ...leftOver]

  const same =
    suggested.length === tracks.length &&
    suggested.every(
      (track, index) => track.id === tracks[index].id && !!track.notSong === !!tracks[index].notSong
    )
  return same ? null : { tracks: suggested, matched: pairs.length }
}
