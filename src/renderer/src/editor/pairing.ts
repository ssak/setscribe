// Pure helpers for pairing a folder's files with the album's tracks (by
// position: track N goes into file N) and working out what to write.

import { TAG_FIELDS, tagsForTrack, existingValue, type TagKey } from '../../../shared/tag-fields'
import type { AudioFileInfo } from '../../../shared/types'
import type { EditableAlbum, EditableTrack } from '../album'

/** No files, as one stable array (so hooks keyed on the files don't rerun). */
export const NO_FILES: AudioFileInfo[] = []

/** One file with the track beside it and, if it can be written, the values to write. */
export interface Row {
  file: AudioFileInfo
  /** The track in the same position, if there is one. */
  track?: EditableTrack
  /** Undefined when there's no track for the file or the file can't be read. */
  newTags?: Record<TagKey, string>
}

/** A row that will be written. */
export type PairedRow = Required<Row>

/**
 * Pairs files with tracks by position: the first track with the first file,
 * and so on. Extra files get no track; a file that can't be read keeps its
 * place but isn't written.
 *
 * @param files - The folder's files, in folder order.
 * @param album - The (edited) album.
 * @returns One row per file, in folder order.
 */
export function buildRows(files: AudioFileInfo[], album: EditableAlbum): Row[] {
  return files.map((file, position) => {
    const track = album.tracks.at(position)
    if (!track) return { file }
    return { file, track, newTags: file.error ? undefined : tagsForTrack(album, track) }
  })
}

/**
 * Finds the file to play after another: the next one in folder order that
 * can be read.
 *
 * @param files - The folder's files, in folder order.
 * @param after - The file that was playing.
 * @returns The next playable file's name, or null at the end (or if `after` isn't listed).
 */
export function nextPlayable(files: AudioFileInfo[], after: string): string | null {
  const afterIndex = files.findIndex((file) => file.name === after)
  if (afterIndex < 0) return null
  return files.slice(afterIndex + 1).find((file) => !file.error)?.name ?? null
}

/**
 * Describes the track number a file was found to have.
 *
 * @param file - The file.
 * @returns e.g. "d1 t3" or "t3", or "—" if it has none.
 */
export function describeNumber(file: AudioFileInfo): string {
  if (file.trackNumber === undefined) return '—'
  const disc = file.discNumber !== undefined ? `d${file.discNumber} ` : ''
  return `${disc}t${file.trackNumber}`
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
 * Lists every field of the given files, e.g. to select them all.
 *
 * @param files - File names.
 * @returns One cell per file and field.
 */
export function cellsFor(files: string[]): { file: string; key: TagKey }[] {
  return files.flatMap((file) => TAG_FIELDS.map(({ key }) => ({ file, key })))
}

/** Fields left unticked by default in a file that already has a value for them. */
const KEEP_IF_SET: readonly TagKey[] = ['ALBUM', 'DATE', 'GENRE']

/**
 * Lists the fields ticked by default: every field of every file, except the
 * album, date and genre of a file that already has one (so values the user chose
 * aren't overwritten unless they tick them).
 *
 * @param files - The folder's files.
 * @returns One cell per file and field, less the albums, dates and genres already set.
 */
export function defaultCells(files: AudioFileInfo[]): { file: string; key: TagKey }[] {
  const byName = new Map(files.map((file) => [file.name, file]))
  return cellsFor(files.map((file) => file.name)).filter(
    ({ file, key }) =>
      !KEEP_IF_SET.includes(key) || !existingValue(byName.get(file)!.tags, key)?.trim()
  )
}

/** What the Write button would do. */
export interface WriteSummary {
  /** Files with at least one field selected, and those fields' values. */
  files: { file: string; tags: Record<string, string> }[]
  /** Selected fields across those files. */
  fieldCount: number
  /** Selected fields whose value would change. */
  changedCount: number
}

/**
 * Sums up what writing the selected fields would do.
 *
 * @param paired - The rows that will be written.
 * @param isSelected - Whether a file's field is ticked.
 * @returns The files and fields to write, and how many values would change.
 */
export function writeSummary(
  paired: PairedRow[],
  isSelected: (file: string, key: TagKey) => boolean
): WriteSummary {
  const files = filesToWrite(paired, isSelected)
  return {
    files,
    fieldCount: files.reduce((count, write) => count + Object.keys(write.tags).length, 0),
    changedCount: paired.reduce(
      (count, row) =>
        count +
        TAG_FIELDS.filter(({ key }) => isSelected(row.file.name, key) && differs(row, key)).length,
      0
    )
  }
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
    .map((row) => ({
      file: row.file.name,
      tags: Object.fromEntries(
        TAG_FIELDS.filter(({ key }) => isSelected(row.file.name, key)).map(({ key }) => [
          key,
          row.newTags[key]
        ])
      )
    }))
    .filter((write) => Object.keys(write.tags).length > 0)
}
