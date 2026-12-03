// Which fields show as columns in the tag table, and in what order. The
// title always shows; the rest can be chosen, and the choice is remembered.

import { TAG_FIELDS, type TagKey } from '../../../shared/tag-fields'
import { useStoredState } from '../stored'

/** A field that can be shown or hidden (the title always shows). */
export type ColumnKey = Exclude<TagKey, 'TITLE'>

/** Every field that can be a column, in the app's usual order. */
export const COLUMN_FIELDS = TAG_FIELDS.filter(
  (field): field is (typeof TAG_FIELDS)[number] & { key: ColumnKey } => field.key !== 'TITLE'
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

/** The keys of every field that can be a column. */
const KNOWN_COLUMNS = new Set<string>(COLUMN_FIELDS.map((field) => field.key))

/**
 * Reads the remembered columns.
 *
 * @param stored - Field keys joined with ",", as saved.
 * @returns The known fields, in order, each once.
 */
export function parseColumns(stored: string): ColumnKey[] {
  const keys = stored.split(',').filter((key): key is ColumnKey => KNOWN_COLUMNS.has(key))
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
  const from = columns.indexOf(key)
  const to = from + by
  if (from < 0 || to < 0 || to >= columns.length) return columns
  const next = [...columns]
  ;[next[from], next[to]] = [next[to], next[from]]
  return next
}

/** The shown columns and how to change them. */
export interface Columns {
  /** The shown columns, in order (the title column isn't listed). */
  shown: ColumnKey[]
  /** Shows or hides a column; a newly shown one goes at the end. */
  toggle: (key: ColumnKey, on: boolean) => void
  /** Moves a shown column left (-1) or right (1). */
  move: (key: ColumnKey, by: -1 | 1) => void
  /** Goes back to the default columns. */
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
  /**
   * Remembers the shown columns.
   *
   * @param columns - The columns to show, in order.
   */
  const save = (columns: ColumnKey[]): void => setStored(columns.join(','))
  return {
    shown,
    toggle: (key, on) => {
      const others = shown.filter((column) => column !== key)
      save(on ? [...others, key] : others)
    },
    move: (key, by) => save(moveColumn(shown, key, by)),
    reset: () => save([...DEFAULT_COLUMNS])
  }
}
