// Which fields will be written to which files (the ticks in Review & write).

import { useState } from 'react'
import type { TagKey } from '../../../shared/tag-fields'

/** One cell of the comparison grid: a file and a field. */
export interface Cell {
  file: string
  key: TagKey
}

/** Which fields are ticked in which files, and ways to change that. */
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
  const keysByFile = new Map<string, Set<TagKey>>()
  for (const { file, key } of cells) {
    const keys = keysByFile.get(file) ?? new Set<TagKey>()
    keys.add(key)
    keysByFile.set(file, keys)
  }
  return keysByFile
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
  const [seen, setSeen] = useState(() => new Set(defaults.map((cell) => cell.file)))
  const fresh = defaults.filter((cell) => !seen.has(cell.file))
  if (fresh.length > 0) {
    // Adjusting state while rendering, as React recommends for derived state.
    setSeen(new Set([...seen, ...fresh.map((cell) => cell.file)]))
    setSelected((previous) => {
      const next = new Map(previous)
      for (const [file, keys] of toMap(fresh)) {
        next.set(file, new Set([...(previous.get(file) ?? []), ...keys]))
      }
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
      setSelected((previous) => {
        const next = new Map(previous)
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
      return cells.filter((cell) => isSelected(cell.file, cell.key)).length
    }
  }
}
