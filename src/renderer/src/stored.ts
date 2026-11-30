// Settings kept in this window's local storage, so they're remembered between runs.

import { useState } from 'react'

/**
 * Like useState, but the value is remembered under a key. If storage can't
 * be read or written (or holds something else), the default is used and the
 * value still works for this run.
 *
 * @param key - The local storage key.
 * @param initial - The value when nothing (valid) is stored.
 * @returns The value, and a setter that also stores it.
 */
export function useStoredState<T extends string | boolean>(
  key: string,
  initial: T
): [T, (value: T) => void] {
  const [value, setValue] = useState<T>(() => {
    try {
      const raw = localStorage.getItem(key)
      const parsed: unknown = raw === null ? null : JSON.parse(raw)
      return typeof parsed === typeof initial ? (parsed as T) : initial
    } catch {
      return initial
    }
  })
  return [
    value,
    (next) => {
      setValue(next)
      try {
        localStorage.setItem(key, JSON.stringify(next))
      } catch {
        // Not remembered; nothing else to do.
      }
    }
  ]
}
