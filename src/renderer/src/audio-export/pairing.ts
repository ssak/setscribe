// Pure helpers for pairing a folder's files with the album's tracks and
// working out what to write.

import { autoMatchWithSource, type AutoMatch } from '../../../shared/audio-match'
import { TAG_FIELDS, tagsForTrack, existingValue, type TagKey } from '../../../shared/tag-fields'
import type { Assignment, AudioFileInfo } from '../../../shared/types'
import type { EditableAlbum, EditableTrack } from '../album'

/** One file in the grid, with the song it's paired with and the values to write. */
export interface Row {
  file: AudioFileInfo
  track?: EditableTrack
  newTags?: Record<TagKey, string>
}

/** A row that's paired with a song. */
export type PairedRow = Required<Row>

/** The automatic pairing, by track id, and how it was made. */
export interface AutoPairing {
  /** File name → track id, or null. */
  assignment: Assignment
  source: AutoMatch['source']
  /** How many files it paired. */
  count: number
}

/**
 * Makes the default pairing for the album's current tracks, by track id (so
 * it survives reordering).
 *
 * @param files - The folder's files.
 * @param tracks - The album's tracks.
 * @returns The pairing by track id, how it was made, and how many files it paired.
 */
export function autoPair(files: AudioFileInfo[], tracks: EditableTrack[]): AutoPairing {
  const { assignment, source } = autoMatchWithSource(files, tracks)
  const byId: Assignment = Object.fromEntries(
    Object.entries(assignment).map(([name, n]) => [
      name,
      n === null ? null : (tracks.find((t) => t.track === n)?.id ?? null)
    ])
  )
  return {
    assignment: byId,
    source,
    count: Object.values(byId).filter((id) => id !== null).length
  }
}

/**
 * Builds the grid's rows: each file with its paired track and new values.
 *
 * @param files - The folder's files.
 * @param assignment - File name → track id, or null.
 * @param album - The (edited) album.
 * @returns One row per file, in folder order.
 */
export function buildRows(
  files: AudioFileInfo[],
  assignment: Assignment,
  album: EditableAlbum
): Row[] {
  const byId = new Map(album.tracks.map((t) => [t.id, t]))
  return files.map((file) => {
    const id = assignment[file.name]
    const track = id == null ? undefined : byId.get(id)
    return { file, track, newTags: track ? tagsForTrack(album, track) : undefined }
  })
}

/**
 * Checks whether writing a field would change it.
 *
 * @param row - A paired row.
 * @param key - Field key.
 * @returns True if the new value differs from the file's current one.
 */
export function differs(row: PairedRow, key: TagKey): boolean {
  return (existingValue(row.file.tags, key) ?? '') !== row.newTags[key]
}

/**
 * Lists what to write: for each paired file, its selected fields' new values.
 *
 * @param paired - The paired rows.
 * @param isSelected - Whether a file's field is ticked.
 * @returns Files with at least one field selected, and those fields' values.
 */
export function filesToWrite(
  paired: PairedRow[],
  isSelected: (file: string, key: TagKey) => boolean
): { file: string; tags: Record<string, string> }[] {
  return paired
    .map((r) => ({
      file: r.file.name,
      tags: Object.fromEntries(
        TAG_FIELDS.filter(({ key }) => isSelected(r.file.name, key)).map(({ key }) => [
          key,
          r.newTags[key]
        ])
      )
    }))
    .filter((w) => Object.keys(w.tags).length > 0)
}
