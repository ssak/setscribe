import { useState } from 'react'
import type { TagKey } from '../../../shared/tag-fields'

/** One cell of the comparison grid: a file and a field. */
export interface Cell {
  file: string
  key: TagKey
}

export interface FieldSelection {
  /**
   * Checks whether a cell is ticked.
   *
   * @param file - File name.
   * @param key - Field key.
   * @returns True if that field will be written to that file.
   */
  isSelected(file: string, key: TagKey): boolean
  /**
   * Ticks or unticks cells.
   *
   * @param cells - The cells.
   * @param on - True to tick, false to untick.
   */
  set(cells: Cell[], on: boolean): void
  /**
   * Ticks exactly these cells and unticks everything else.
   *
   * @param cells - The cells to tick.
   */
  only(cells: Cell[]): void
  /**
   * Counts ticked cells.
   *
   * @param cells - The cells to count among.
   * @returns How many are ticked.
   */
  count(cells: Cell[]): number
}

/**
 * Builds the selection map for a list of cells.
 *
 * @param cells - The cells to tick.
 * @returns file name → ticked fields.
 */
function toMap(cells: Cell[]): Map<string, Set<TagKey>> {
  const map = new Map<string, Set<TagKey>>()
  for (const { file, key } of cells) map.set(file, new Set(map.get(file)).add(key))
  return map
}

/**
 * Keeps track of which fields will be written to which files.
 *
 * @param defaults - The cells ticked by default (e.g. every field of every
 *   file). They're ticked to start with; later, a file that appears among them
 *   for the first time (say, after the folder is read again) gets its default
 *   cells ticked, while files already seen keep the user's choices.
 * @returns The selection and ways to change it.
 */
export function useFieldSelection(defaults: Cell[] = []): FieldSelection {
  /** file name → ticked fields */
  const [selected, setSelected] = useState(() => toMap(defaults))
  /** Files whose defaults have been applied. */
  const [seen, setSeen] = useState(() => new Set(defaults.map((c) => c.file)))
  const fresh = defaults.filter((c) => !seen.has(c.file))
  if (fresh.length > 0) {
    // Adjusting state while rendering, as React recommends for derived state.
    setSeen(new Set([...seen, ...fresh.map((c) => c.file)]))
    setSelected((prev) => {
      const next = new Map(prev)
      for (const [file, keys] of toMap(fresh))
        next.set(file, new Set([...(prev.get(file) ?? []), ...keys]))
      return next
    })
  }
  /**
   * Checks whether a cell is ticked.
   *
   * @param file - File name.
   * @param key - Field key.
   * @returns True if that field will be written to that file.
   */
  const isSelected = (file: string, key: TagKey): boolean => selected.get(file)?.has(key) ?? false
  return {
    isSelected,
    /**
     * Ticks or unticks cells.
     *
     * @param cells - The cells.
     * @param on - True to tick, false to untick.
     */
    set(cells, on) {
      setSelected((prev) => {
        const next = new Map(prev)
        for (const { file, key } of cells) {
          const keys = new Set(next.get(file))
          if (on) keys.add(key)
          else keys.delete(key)
          next.set(file, keys)
        }
        return next
      })
    },
    /**
     * Ticks exactly these cells and unticks everything else.
     *
     * @param cells - The cells to tick.
     */
    only(cells) {
      setSelected(toMap(cells))
    },
    /**
     * Counts ticked cells.
     *
     * @param cells - The cells to count among.
     * @returns How many are ticked.
     */
    count(cells) {
      return cells.filter((c) => isSelected(c.file, c.key)).length
    }
  }
}
