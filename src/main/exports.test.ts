import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ExportRequest, FlacWriteRequest, ShowInfo, Track } from '../shared/setlist-types'
import { readFlacTags } from './flac'
import { makeFlac } from './test-utils/flac-fixture'

// ---------------------------------------------------------------------------
// Electron + setlist.fm mocks
// ---------------------------------------------------------------------------

type Handler = (event: unknown, ...args: unknown[]) => unknown

const m = vi.hoisted(() => ({
  handlers: new Map<string, Handler>(),
  documents: '/home/user/Documents',
  window: { id: 1 } as object | null,
  showSaveDialog: vi.fn(),
  showOpenDialog: vi.fn(),
  lookUpShow: vi.fn()
}))

vi.mock('electron', () => ({
  app: { getPath: (name: string) => (name === 'documents' ? m.documents : '/tmp') },
  BrowserWindow: { fromWebContents: () => m.window },
  dialog: { showSaveDialog: m.showSaveDialog, showOpenDialog: m.showOpenDialog },
  ipcMain: { handle: (channel: string, fn: Handler) => m.handlers.set(channel, fn) }
}))
vi.mock('./setlistfm', () => ({ lookUpShow: m.lookUpShow }))

const event = { sender: { send: vi.fn() } }
const invoke = (channel: string, ...args: unknown[]): Promise<unknown> => {
  const handler = m.handlers.get(channel)
  if (!handler) throw new Error(`No handler for ${channel}`)
  return Promise.resolve(handler(event, ...args))
}

// ---------------------------------------------------------------------------

const show: ShowInfo = {
  artist: 'Grateful Dead',
  date: '1977-05-08',
  venue: 'Barton Hall',
  city: 'Ithaca',
  state: 'NY'
}
const tracks: Track[] = [
  { title: 'Minglewood', track: 1, disk: 1 },
  { title: 'Loser', track: 2, disk: 1 },
  { title: 'Scarlet Begonias', track: 3, disk: 2 }
]
const ALBUM = '1977-05-08 Barton Hall - Ithaca, NY'
const request: ExportRequest = { show, albumTitle: ALBUM, tracks }

let dir: string

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'exports-test-'))
  m.handlers.clear()
  m.window = { id: 1 }
  m.showSaveDialog.mockReset()
  m.showOpenDialog.mockReset()
  m.lookUpShow.mockReset()
  event.sender.send.mockReset()
  // Fresh module per test so the remembered folder doesn't leak between tests.
  vi.resetModules()
  const { registerSetlistHandlers } = await import('./exports')
  registerSetlistHandlers()
})

afterEach(async () => {
  await rm(dir, { recursive: true, force: true })
})

async function pickFolder(): Promise<{ folder: string; files: unknown[] }> {
  m.showOpenDialog.mockResolvedValueOnce({ canceled: false, filePaths: [dir] })
  return (await invoke('flac:pick-folder')) as { folder: string; files: unknown[] }
}

// ---------------------------------------------------------------------------

describe('registerSetlistHandlers', () => {
  it('registers every IPC channel', () => {
    expect([...m.handlers.keys()].sort()).toEqual([
      'flac:pick-folder',
      'flac:rescan',
      'flac:write',
      'setlist:lookup',
      'setlist:save-text'
    ])
  })
})

describe('setlist:lookup', () => {
  it('passes the query to lookUpShow', async () => {
    m.lookUpShow.mockResolvedValueOnce('result')
    expect(await invoke('setlist:lookup', { band: 'Phish' })).toBe('result')
    expect(m.lookUpShow).toHaveBeenCalledWith({ band: 'Phish' })
  })

  it('uses an empty query when none is sent', async () => {
    m.lookUpShow.mockResolvedValueOnce('result')
    await invoke('setlist:lookup')
    expect(m.lookUpShow).toHaveBeenCalledWith({})
  })
})

describe('setlist:save-text', () => {
  it('writes UTF-8 with a BOM and CRLF line endings to the chosen path', async () => {
    const target = join(dir, 'out.txt')
    m.showSaveDialog.mockResolvedValueOnce({ canceled: false, filePath: target })
    expect(await invoke('setlist:save-text', request)).toBe(target)
    const bytes = await readFile(target)
    expect([...bytes.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf])
    expect(bytes.subarray(3).toString('utf8')).toBe(
      [
        `1977-05-08|${ALBUM}|Minglewood|1|1`,
        `1977-05-08|${ALBUM}|Loser|2|1`,
        `1977-05-08|${ALBUM}|Scarlet Begonias|3|2`,
        ''
      ].join('\r\n')
    )
  })

  it('suggests Documents/<album title>.txt, with unsafe characters replaced', async () => {
    m.showSaveDialog.mockResolvedValueOnce({ canceled: true })
    await invoke('setlist:save-text', { ...request, albumTitle: 'AC/DC: "Live" <1979>?' })
    const [win, options] = m.showSaveDialog.mock.calls[0]
    expect(win).toBe(m.window)
    expect(options.defaultPath).toBe(join(m.documents, 'AC_DC_ _Live_ _1979__.txt'))
    expect(options.filters).toEqual([{ name: 'Text files', extensions: ['txt'] }])
  })

  it('falls back to a generic file name when the title has nothing usable', async () => {
    m.showSaveDialog.mockResolvedValueOnce({ canceled: true })
    await invoke('setlist:save-text', { ...request, albumTitle: '   x' })
    expect(m.showSaveDialog.mock.calls[0][1].defaultPath).toBe(join(m.documents, 'x.txt'))
  })

  it('opens the dialog without a parent when the window is gone', async () => {
    m.window = null
    m.showSaveDialog.mockResolvedValueOnce({ canceled: true })
    await invoke('setlist:save-text', request)
    expect(m.showSaveDialog.mock.calls[0]).toHaveLength(1)
  })

  it.each([
    ['cancelled', { canceled: true }],
    ['no path', { canceled: false, filePath: '' }]
  ])('returns null and writes nothing when %s', async (_label, result) => {
    m.showSaveDialog.mockResolvedValueOnce(result)
    expect(await invoke('setlist:save-text', request)).toBeNull()
  })

  it.each([
    ['a missing request', undefined, /album title is required/],
    ['a blank album title', { ...request, albumTitle: '  ' }, /album title is required/],
    ['no songs', { ...request, tracks: [] }, /no songs/]
  ])('rejects %s', async (_label, req, message) => {
    await expect(invoke('setlist:save-text', req)).rejects.toThrow(message)
    expect(m.showSaveDialog).not.toHaveBeenCalled()
  })
})

describe('flac:pick-folder', () => {
  it('returns null when the dialog is cancelled', async () => {
    m.showOpenDialog.mockResolvedValueOnce({ canceled: true, filePaths: [] })
    expect(await invoke('flac:pick-folder')).toBeNull()
  })

  it('opens a folder picker, parented to the window when there is one', async () => {
    await pickFolder()
    const [win, options] = m.showOpenDialog.mock.calls[0]
    expect(win).toBe(m.window)
    expect(options.properties).toEqual(['openDirectory'])

    m.window = null
    await pickFolder()
    expect(m.showOpenDialog.mock.calls[1]).toHaveLength(1)
  })

  it('reads numbers from tags first, then file names, and keeps titles for reference', async () => {
    await writeFile(
      join(dir, '01 x.flac'),
      makeFlac({ comments: ['TITLE=Wrong title', 'tracknumber=3/12', 'DISCNUMBER=2'] }).file
    )
    await writeFile(join(dir, 'gd77d1t02.flac'), makeFlac({ comments: ['TITLE=Loser'] }).file)
    await writeFile(join(dir, 'untitled.flac'), makeFlac().file)
    await writeFile(join(dir, '10 broken.flac'), 'not flac')
    await writeFile(join(dir, 'cover.jpg'), 'jpg')

    expect(await pickFolder()).toEqual({
      folder: dir,
      files: [
        {
          name: '01 x.flac',
          title: 'Wrong title',
          trackNumber: 3,
          discNumber: 2,
          numberSource: 'tag'
        },
        {
          name: '10 broken.flac',
          trackNumber: 10,
          discNumber: undefined,
          numberSource: 'filename',
          error: 'Not a FLAC file (no "fLaC" marker).'
        },
        {
          name: 'gd77d1t02.flac',
          title: 'Loser',
          trackNumber: 2,
          discNumber: 1,
          numberSource: 'filename'
        },
        { name: 'untitled.flac', title: undefined }
      ]
    })
  })
})

describe('flac:rescan', () => {
  it('returns null before a folder has been chosen', async () => {
    expect(await invoke('flac:rescan')).toBeNull()
  })

  it('re-reads the chosen folder', async () => {
    await pickFolder()
    await writeFile(join(dir, '01.flac'), makeFlac({ comments: ['TITLE=New'] }).file)
    expect(await invoke('flac:rescan')).toMatchObject({
      folder: dir,
      files: [{ name: '01.flac', title: 'New' }]
    })
  })
})

describe('flac:write', () => {
  const write = (extra: Partial<FlacWriteRequest>): Promise<unknown> =>
    invoke('flac:write', { ...request, folder: dir, pairs: [], ...extra })

  beforeEach(async () => {
    for (const name of ['a.flac', 'b.flac', 'c.flac']) {
      await writeFile(join(dir, name), makeFlac({ comments: ['TITLE=Old', 'COMMENT=keep'] }).file)
    }
  })

  it('writes every tag for each paired file and leaves unpaired files alone', async () => {
    await pickFolder()
    const before = await readFile(join(dir, 'c.flac'))
    const results = await write({
      pairs: [
        { file: 'b.flac', track: 3 },
        { file: 'a.flac', track: 1 }
      ]
    })
    expect(results).toEqual([
      { file: 'b.flac', title: 'Scarlet Begonias', ok: true },
      { file: 'a.flac', title: 'Minglewood', ok: true }
    ])
    expect((await readFlacTags(join(dir, 'b.flac')))?.comments).toEqual([
      'COMMENT=keep',
      'TITLE=Scarlet Begonias',
      `ALBUM=${ALBUM}`,
      'ARTIST=Grateful Dead',
      'ALBUMARTIST=Grateful Dead',
      'DATE=1977-05-08',
      'TRACKNUMBER=3',
      'TRACKTOTAL=3',
      'DISCNUMBER=2',
      'DISCTOTAL=2'
    ])
    expect((await readFile(join(dir, 'c.flac'))).equals(before)).toBe(true)
  })

  it('reports progress after each file', async () => {
    await pickFolder()
    await write({
      pairs: [
        { file: 'a.flac', track: 1 },
        { file: 'b.flac', track: 2 }
      ]
    })
    expect(event.sender.send.mock.calls).toEqual([
      ['flac:progress', { done: 1, total: 2 }],
      ['flac:progress', { done: 2, total: 2 }]
    ])
  })

  it('keeps going when one file fails and reports which one', async () => {
    await writeFile(join(dir, 'b.flac'), 'corrupt')
    await pickFolder()
    const results = await write({
      pairs: [
        { file: 'a.flac', track: 1 },
        { file: 'b.flac', track: 2 },
        { file: 'c.flac', track: 3 }
      ]
    })
    expect(results).toEqual([
      { file: 'a.flac', title: 'Minglewood', ok: true },
      { file: 'b.flac', title: 'Loser', ok: false, error: 'Not a FLAC file (no "fLaC" marker).' },
      { file: 'c.flac', title: 'Scarlet Begonias', ok: true }
    ])
  })

  it('refuses to write before a folder has been chosen in the dialog', async () => {
    await expect(write({ pairs: [{ file: 'a.flac', track: 1 }] })).rejects.toThrow(
      /Choose the folder again/
    )
  })

  it('refuses a folder other than the one chosen', async () => {
    await pickFolder()
    await expect(
      write({ folder: tmpdir(), pairs: [{ file: 'a.flac', track: 1 }] })
    ).rejects.toThrow(/Choose the folder again/)
  })

  it.each([
    ['no pairs', [], /No files are paired/],
    [
      'a file outside the folder',
      [{ file: '../a.flac', track: 1 }],
      /isn’t a FLAC file in the chosen folder/
    ],
    ['a file that does not exist', [{ file: 'z.flac', track: 1 }], /isn’t a FLAC file/],
    ['a song not in the setlist', [{ file: 'a.flac', track: 9 }], /isn’t in the setlist/],
    [
      'the same file twice',
      [
        { file: 'a.flac', track: 1 },
        { file: 'a.flac', track: 2 }
      ],
      /listed twice/
    ],
    [
      'the same song twice',
      [
        { file: 'a.flac', track: 1 },
        { file: 'b.flac', track: 1 }
      ],
      /same song/
    ]
  ])('rejects %s without touching any file', async (_label, pairs, message) => {
    await pickFolder()
    const before = await readFile(join(dir, 'a.flac'))
    await expect(write({ pairs })).rejects.toThrow(message)
    expect((await readFile(join(dir, 'a.flac'))).equals(before)).toBe(true)
  })

  it('rejects a request without an album title', async () => {
    await pickFolder()
    await expect(write({ albumTitle: '', pairs: [{ file: 'a.flac', track: 1 }] })).rejects.toThrow(
      /album title is required/
    )
  })
})
