import { vi } from 'vitest'
/** The bridge the preload script exposes (declared in src/preload/index.d.ts). */
type Api = Window['api']

type Progress = { done: number; total: number }

/** Install a mock window.api and return it plus a way to fire progress events. */
export function mockApi(): {
  api: Api & {
    setlist: { [K in keyof Api['setlist']]: ReturnType<typeof vi.fn> }
    audio: { [K in keyof Api['audio']]: ReturnType<typeof vi.fn> }
  }
  emitProgress: (p: Progress) => void
  progressListeners: () => number
} {
  const listeners = new Set<(p: Progress) => void>()
  const api = {
    setlist: {
      findArtists: vi.fn(),
      yearRange: vi.fn(),
      countYear: vi.fn(),
      shows: vi.fn(),
      open: vi.fn(),
      saveText: vi.fn()
    },
    audio: {
      pickFolder: vi.fn(),
      rescan: vi.fn().mockResolvedValue(null),
      write: vi.fn(),
      onProgress: vi.fn((cb: (p: Progress) => void) => {
        listeners.add(cb)
        return () => listeners.delete(cb)
      })
    },
    versions: { node: '24', chrome: '140', electron: '45' }
  }
  Object.defineProperty(window, 'api', { value: api, configurable: true, writable: true })
  return {
    api: api as never,
    emitProgress: (p) => listeners.forEach((cb) => cb(p)),
    progressListeners: () => listeners.size
  }
}

/** A promise you resolve or reject from the test. */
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
