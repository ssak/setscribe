// Test helpers for renderer tests: a mock of the preload bridge (window.api)
// and a promise the test settles by hand.

import { vi } from 'vitest'
import type { ConvertProgress } from '../../../shared/ipc'
import type { KeyNeededReason } from '../../../shared/types'
/** The bridge the preload script exposes (declared in src/preload/index.d.ts). */
type Api = Window['api']

type Progress = { done: number; total: number }

/**
 * Installs a mock `window.api` whose methods are Vitest mocks, for component tests.
 *
 * @returns The mock API, ways to send write-progress and "key needed" events, and how many listeners each has.
 */
export function mockApi(): {
  api: Api & {
    setlist: { [K in keyof Api['setlist']]: ReturnType<typeof vi.fn> }
    etree: { [K in keyof Api['etree']]: ReturnType<typeof vi.fn> }
    audio: { [K in keyof Api['audio']]: ReturnType<typeof vi.fn> }
    key: { [K in keyof Api['key']]: ReturnType<typeof vi.fn> }
  }
  emitProgress: (p: Progress) => void
  progressListeners: () => number
  emitKeyNeeded: (reason: KeyNeededReason) => void
  keyListeners: () => number
  emitConvertProgress: (p: ConvertProgress) => void
  convertListeners: () => number
  emitOpenConverted: (folder: string) => void
  openConvertedListeners: () => number
} {
  const openListeners = new Set<(folder: string) => void>()
  const convertListeners = new Set<(p: ConvertProgress) => void>()
  const listeners = new Set<(p: Progress) => void>()
  const keyListeners = new Set<(reason: KeyNeededReason) => void>()
  const api = {
    setlist: {
      findArtists: vi.fn(),
      yearRange: vi.fn(),
      countYear: vi.fn(),
      shows: vi.fn(),
      open: vi.fn(),
      saveText: vi.fn()
    },
    etree: {
      findArtists: vi.fn(),
      yearRange: vi.fn(),
      countYear: vi.fn(),
      shows: vi.fn(),
      open: vi.fn(),
      openSource: vi.fn()
    },
    audio: {
      pickFolder: vi.fn(),
      recentFolders: vi.fn().mockResolvedValue([]),
      openRecent: vi.fn(),
      rescan: vi.fn().mockResolvedValue(null),
      pickSetlist: vi.fn().mockResolvedValue(null),
      write: vi.fn(),
      rename: vi.fn(),
      convert: vi.fn(),
      cancelConvert: vi.fn().mockResolvedValue(undefined),
      outputFolder: vi.fn().mockResolvedValue(null),
      pickOutputFolder: vi.fn().mockResolvedValue(null),
      onConvertProgress: vi.fn((cb: (p: ConvertProgress) => void) => {
        convertListeners.add(cb)
        return () => convertListeners.delete(cb)
      }),
      onOpenConverted: vi.fn((cb: (folder: string) => void) => {
        openListeners.add(cb)
        return () => openListeners.delete(cb)
      }),
      onProgress: vi.fn((cb: (p: Progress) => void) => {
        listeners.add(cb)
        return () => listeners.delete(cb)
      })
    },
    // A key from the environment by default, so the key dialog doesn't open.
    key: {
      status: vi.fn().mockResolvedValue({ source: 'environment', encrypted: false }),
      save: vi.fn(),
      remove: vi.fn(),
      onNeeded: vi.fn((cb: (reason: KeyNeededReason) => void) => {
        keyListeners.add(cb)
        return () => keyListeners.delete(cb)
      })
    },
    versions: { node: '24', chrome: '140', electron: '45' }
  }
  Object.defineProperty(window, 'api', { value: api, configurable: true, writable: true })
  return {
    api: api as never,
    /**
     * Sends a write-progress event to every subscriber.
     *
     * @param p - Files done and total.
     */
    emitProgress: (p) => {
      for (const cb of listeners) cb(p)
    },
    /**
     * Counts progress subscribers (to check components unsubscribe).
     *
     * @returns The number subscribed.
     */
    progressListeners: () => listeners.size,
    /**
     * Sends a "key needed" event to every subscriber.
     *
     * @param reason - Why a key is needed.
     */
    emitKeyNeeded: (reason) => {
      for (const cb of keyListeners) cb(reason)
    },
    /**
     * Counts "key needed" subscribers (to check components unsubscribe).
     *
     * @returns The number subscribed.
     */
    keyListeners: () => keyListeners.size,
    /**
     * Sends a conversion-progress event to every subscriber.
     *
     * @param p - Files done, the total, and the file being converted.
     */
    emitConvertProgress: (p) => {
      for (const cb of convertListeners) cb(p)
    },
    /**
     * Counts conversion-progress subscribers.
     *
     * @returns The number subscribed.
     */
    convertListeners: () => convertListeners.size,
    /**
     * Sends an "open the converted folder" event (a notification was clicked).
     *
     * @param folder - The folder's path.
     */
    emitOpenConverted: (folder) => {
      for (const cb of openListeners) cb(folder)
    },
    /**
     * Counts "open the converted folder" subscribers.
     *
     * @returns The number subscribed.
     */
    openConvertedListeners: () => openListeners.size
  }
}

/**
 * Makes a promise that the test settles when it chooses, to check in-between states.
 *
 * @returns The promise and functions to resolve or reject it.
 */
export function deferred<T>(): {
  promise: Promise<T>
  resolve: (v: T) => void
  reject: (e: unknown) => void
} {
  let resolve!: (v: T) => void
  let reject!: (e: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}
