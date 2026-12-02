// Shared setup for the IPC tests (src/main/ipc/*.test.ts): Electron and the
// lookup services mocked, a fresh temp folder and handlers per test, and a way
// to call a channel as the preload bridge does.
//
// Import it before anything that imports Electron: its vi.mock replaces
// Electron for the test file. The IPC module and the folder session are
// loaded in beforeEach, once the mocks below exist.

import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, vi, type Mock } from 'vitest'
import { DEFAULT_BAND } from '../../shared/defaults'
import type { IpcResult } from '../../shared/ipc'
import type { Album, Track } from '../../shared/types'
import type { ApiKeyStore } from '../api-key'
import type { EtreeService } from '../etree'
import type { SetlistService } from '../setlistfm'

type Handler = (event: unknown, ...args: unknown[]) => unknown
type Fn = ReturnType<typeof vi.fn>
type Lookups = Record<'findArtists' | 'yearRange' | 'countYear' | 'shows' | 'open', Fn>

/** The mocks: Electron's parts, the setlist.fm and etree services, the key store. */
export const m: {
  handlers: Map<string, Handler>
  documents: string
  window: object | null
  showSaveDialog: Fn
  showOpenDialog: Fn
  setlist: Lookups
  etree: Lookups & Record<'openSource', Fn>
  keys: Record<'status' | 'save' | 'remove', Fn>
  verifyKey: Mock<(key: string) => Promise<void>>
  trashItem: Fn
  /** notifyConverted: the system notification for a finished rip. */
  notify: Fn
} = {
  handlers: new Map<string, Handler>(),
  documents: '/home/user/Documents',
  window: { id: 1 },
  showSaveDialog: vi.fn(),
  showOpenDialog: vi.fn(),
  setlist: {
    findArtists: vi.fn(),
    yearRange: vi.fn(),
    countYear: vi.fn(),
    shows: vi.fn(),
    open: vi.fn()
  },
  etree: {
    findArtists: vi.fn(),
    yearRange: vi.fn(),
    countYear: vi.fn(),
    shows: vi.fn(),
    open: vi.fn(),
    openSource: vi.fn()
  },
  keys: { status: vi.fn(), save: vi.fn(), remove: vi.fn() },
  verifyKey: vi.fn<(key: string) => Promise<void>>(),
  trashItem: vi.fn(),
  notify: vi.fn()
}

vi.mock('electron', () => ({
  app: {
    getPath: (name: string) => (name === 'documents' ? m.documents : '/tmp'),
    addRecentDocument: vi.fn()
  },
  BrowserWindow: { fromWebContents: () => m.window },
  dialog: { showSaveDialog: m.showSaveDialog, showOpenDialog: m.showOpenDialog },
  shell: { trashItem: m.trashItem },
  ipcMain: { handle: (channel: string, fn: Handler) => m.handlers.set(channel, fn) }
}))

vi.mock('../notify', () => ({ notifyConverted: m.notify }))

/** The event handlers receive; `sender.send` records progress events. */
export const event: { sender: { send: Fn } } = { sender: { send: vi.fn() } }

/**
 * Calls a channel the way the preload bridge does: unwraps the result, and
 * turns a failure into a thrown Error with its message.
 *
 * @param channel - The channel.
 * @param args - Its arguments.
 * @returns The handler's value.
 */
export async function invoke(channel: string, ...args: unknown[]): Promise<unknown> {
  const handler = m.handlers.get(channel)
  if (!handler) throw new Error(`No handler for ${channel}`)
  const result = (await handler(event, ...args)) as IpcResult<unknown>
  if (!result.ok) throw new Error(result.message)
  return result.value
}

export const tracks: Track[] = [
  { title: 'Minglewood', track: 1, disc: 1 },
  { title: 'Loser', track: 2, disc: 1 },
  { title: 'Scarlet Begonias', track: 3, disc: 2 }
]
export const ALBUM = '1977-05-08 Barton Hall - Ithaca, NY'
export const request: Album = {
  albumTitle: ALBUM,
  artist: 'Grateful Dead',
  albumArtist: 'Grateful Dead',
  date: '1977-05-08',
  tracks
}
export const GD = DEFAULT_BAND.mbid

/** The current test's temp folder. */
export let dir = ''

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'exports-test-'))
  m.handlers.clear()
  m.window = { id: 1 }
  m.showSaveDialog.mockReset()
  m.showOpenDialog.mockReset()
  for (const f of Object.values(m.setlist)) f.mockReset()
  for (const f of Object.values(m.etree)) f.mockReset()
  for (const f of Object.values(m.keys)) f.mockReset()
  m.verifyKey.mockReset().mockResolvedValue(undefined)
  m.trashItem.mockReset().mockResolvedValue(undefined)
  m.notify.mockReset()
  event.sender.send.mockReset()
  const { registerIpcHandlers } = await import('../ipc')
  const { AudioFolderSession } = await import('../audio-folder')
  // A fresh folder session per test, so the chosen folder doesn't leak between tests,
  // with a real trash (not WSL's permanent delete) and no audio CD reader, whatever
  // system the tests run on.
  registerIpcHandlers({
    setlist: m.setlist as unknown as SetlistService,
    etree: m.etree as unknown as EtreeService,
    folders: new AudioFolderSession(undefined, false, undefined, undefined, null),
    keys: m.keys as unknown as ApiKeyStore,
    verifyKey: m.verifyKey
  })
})

afterEach(async () => {
  await rm(dir, { recursive: true, force: true })
})

/**
 * Chooses the temp folder in the (mocked) folder picker.
 *
 * @returns The folder as scanned.
 */
export async function pickFolder(): Promise<{ folder: string; files: unknown[] }> {
  m.showOpenDialog.mockResolvedValueOnce({ canceled: false, filePaths: [dir] })
  return (await invoke('audio:pick-folder')) as { folder: string; files: unknown[] }
}
