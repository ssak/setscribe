// Which fields show as columns in the tag table, and in what order. The
// title always shows; the rest can be chosen, and the choice is remembered.

import { TAG_FIELDS, type TagKey } from '../../../shared/tag-fields'
import { useStoredState } from '../stored'

/** A field that can be shown or hidden (the title always shows). */
export type ColumnKey = Exclude<TagKey, 'TITLE'>

/** Every field that can be a column, in the app's usual order. */
export const COLUMN_FIELDS = TAG_FIELDS.filter(
  (f): f is (typeof TAG_FIELDS)[number] & { key: ColumnKey } => f.key !== 'TITLE'
)

/** The columns shown until the user chooses: the fields the app has always shown. */
export const DEFAULT_COLUMNS: readonly ColumnKey[] = [
  'TRACKNUMBER',
  'TRACKTOTAL',
  'DISCNUMBER',
  'DISCTOTAL',
  'ALBUM',
  'ARTIST',
  'ALBUMARTIST',
  'DATE'
]

const KNOWN = new Set<string>(COLUMN_FIELDS.map((f) => f.key))

/**
 * Reads the remembered columns.
 *
 * @param stored - Field keys joined with ",", as saved.
 * @returns The known fields, in order, each once.
 */
export function parseColumns(stored: string): ColumnKey[] {
  const keys = stored.split(',').filter((k): k is ColumnKey => KNOWN.has(k))
  return [...new Set(keys)]
}

/**
 * Moves one column up or down among the shown ones.
 *
 * @param columns - The shown columns, in order.
 * @param key - The column to move.
 * @param by - -1 for up (left), 1 for down (right).
 * @returns The new order; unchanged at either end.
 */
export function moveColumn(columns: ColumnKey[], key: ColumnKey, by: -1 | 1): ColumnKey[] {
  const at = columns.indexOf(key)
  const to = at + by
  if (at < 0 || to < 0 || to >= columns.length) return columns
  const next = [...columns]
  ;[next[at], next[to]] = [next[to], next[at]]
  return next
}

/** The shown columns and how to change them. */
export interface Columns {
  shown: ColumnKey[]
  /** Shows or hides a column; a newly shown one goes at the end. */
  toggle: (key: ColumnKey, on: boolean) => void
  move: (key: ColumnKey, by: -1 | 1) => void
  reset: () => void
}

/**
 * The tag table's columns, remembered between runs.
 *
 * @returns The shown columns and ways to change them.
 */
export function useColumns(): Columns {
  const [stored, setStored] = useStoredState<string>('setscribe.columns', DEFAULT_COLUMNS.join(','))
  const shown = parseColumns(stored)
  const save = (columns: ColumnKey[]): void => setStored(columns.join(','))
  return {
    shown,
    toggle: (key, on) =>
      save(on ? [...shown.filter((k) => k !== key), key] : shown.filter((k) => k !== key)),
    move: (key, by) => save(moveColumn(shown, key, by)),
    reset: () => save([...DEFAULT_COLUMNS])
  }
}
