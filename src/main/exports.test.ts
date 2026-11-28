import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ExportRequest, AudioWriteRequest, Track } from '../shared/setlist-types'
import { readAudioTags } from './audio'
import { readFlacTags } from './audio/flac'
import { makeAdts } from './test-utils/aac-fixture'
import { makeMp3 } from './test-utils/mp3-fixture'
import { makeMp4 } from './test-utils/mp4-fixture'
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
  findArtists: vi.fn(),
  getYearRange: vi.fn(),
  countYearShows: vi.fn(),
  listShows: vi.fn(),
  openShow: vi.fn()
}))

vi.mock('electron', () => ({
  app: { getPath: (name: string) => (name === 'documents' ? m.documents : '/tmp') },
  BrowserWindow: { fromWebContents: () => m.window },
  dialog: { showSaveDialog: m.showSaveDialog, showOpenDialog: m.showOpenDialog },
  ipcMain: { handle: (channel: string, fn: Handler) => m.handlers.set(channel, fn) }
}))
vi.mock('./setlistfm', () => ({
  findArtists: m.findArtists,
  getYearRange: m.getYearRange,
  countYearShows: m.countYearShows,
  listShows: m.listShows,
  openShow: m.openShow
}))

const event = { sender: { send: vi.fn() } }
const invoke = (channel: string, ...args: unknown[]): Promise<unknown> => {
  const handler = m.handlers.get(channel)
  if (!handler) throw new Error(`No handler for ${channel}`)
  return Promise.resolve(handler(event, ...args))
}

// ---------------------------------------------------------------------------

const tracks: Track[] = [
  { title: 'Minglewood', track: 1, disk: 1 },
  { title: 'Loser', track: 2, disk: 1 },
  { title: 'Scarlet Begonias', track: 3, disk: 2 }
]
const ALBUM = '1977-05-08 Barton Hall - Ithaca, NY'
const request: ExportRequest = {
  albumTitle: ALBUM,
  artist: 'Grateful Dead',
  albumArtist: 'Grateful Dead',
  date: '1977-05-08',
  tracks
}

let dir: string

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'exports-test-'))
  m.handlers.clear()
  m.window = { id: 1 }
  m.showSaveDialog.mockReset()
  m.showOpenDialog.mockReset()
  for (const f of [m.findArtists, m.getYearRange, m.countYearShows, m.listShows, m.openShow]) {
    f.mockReset()
  }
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
  return (await invoke('audio:pick-folder')) as { folder: string; files: unknown[] }
}

// ---------------------------------------------------------------------------

describe('registerSetlistHandlers', () => {
  it('registers every IPC channel', () => {
    expect([...m.handlers.keys()].sort()).toEqual([
      'audio:pick-folder',
      'audio:rescan',
      'audio:write',
      'setlist:count-year',
      'setlist:find-artists',
      'setlist:open',
      'setlist:save-text',
      'setlist:shows',
      'setlist:year-range'
    ])
  })
})

describe('setlist lookups', () => {
  it.each([
    ['setlist:find-artists', ['Phish'], 'findArtists', ['Phish', undefined]],
    ['setlist:find-artists', ['the band', 3], 'findArtists', ['the band', 3]],
    ['setlist:year-range', ['mbid'], 'getYearRange', ['mbid']],
    ['setlist:count-year', ['mbid', 1977], 'countYearShows', ['mbid', 1977]],
    [
      'setlist:shows',
      ['mbid', { year: 1977, month: 5 }],
      'listShows',
      ['mbid', { year: 1977, month: 5 }]
    ],
    ['setlist:open', ['bd60516', 'Grateful Dead'], 'openShow', ['bd60516', 'Grateful Dead']]
  ] as const)('%s passes its arguments through', async (channel, args, fn, expected) => {
    const mock = m[fn] as ReturnType<typeof vi.fn>
    mock.mockResolvedValueOnce('result')
    expect(await invoke(channel, ...args)).toBe('result')
    expect(mock).toHaveBeenCalledWith(...expected)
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

describe('audio:pick-folder', () => {
  it('returns null when the dialog is cancelled', async () => {
    m.showOpenDialog.mockResolvedValueOnce({ canceled: true, filePaths: [] })
    expect(await invoke('audio:pick-folder')).toBeNull()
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

  it('reads every existing tag, and numbers from tags first, then file names', async () => {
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
          numberSource: 'tag',
          format: 'flac',
          codec: 'FLAC',
          tags: { TITLE: ['Wrong title'], TRACKNUMBER: ['3/12'], DISCNUMBER: ['2'] }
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
          numberSource: 'filename',
          format: 'flac',
          codec: 'FLAC',
          tags: { TITLE: ['Loser'] }
        },
        { name: 'untitled.flac', format: 'flac', codec: 'FLAC', title: undefined, tags: {} }
      ]
    })
  })
})

describe('audio:pick-folder with mixed formats', () => {
  it('detects each file’s format and codec and reads its tags', async () => {
    await writeFile(join(dir, '01.flac'), makeFlac({ comments: ['TITLE=A'] }).file)
    await writeFile(join(dir, '02.mp3'), makeMp3().file)
    await writeFile(join(dir, '03.aac'), makeAdts().file)
    await writeFile(join(dir, '04.m4a'), makeMp4({ codec: 'alac', withUserData: true }).file)
    await writeFile(join(dir, '05.mp3'), makeFlac().file)
    const { files } = (await pickFolder()) as { files: Record<string, unknown>[] }
    expect(files.map((f) => [f.name, f.format, f.codec, f.note])).toEqual([
      ['01.flac', 'flac', 'FLAC', undefined],
      ['02.mp3', 'mp3', 'MP3', undefined],
      ['03.aac', 'aac', 'AAC', undefined],
      ['04.m4a', 'mp4', 'ALAC (M4A)', undefined],
      ['05.mp3', 'flac', 'FLAC', 'Named .mp3 but contains FLAC audio.']
    ])
    expect(files[3]).toMatchObject({
      title: 'Existing title',
      trackNumber: 4,
      numberSource: 'filename'
    })
  })
})

describe('audio:write with mixed formats', () => {
  it('writes each file in its own format', async () => {
    const tags = { TITLE: 'Loser', TRACKNUMBER: '2', DATE: '1977-05-08', ARTIST: 'AC/DC' }
    await writeFile(join(dir, 'a.flac'), makeFlac().file)
    await writeFile(join(dir, 'b.mp3'), makeMp3().file)
    await writeFile(join(dir, 'c.aac'), makeAdts().file)
    await writeFile(join(dir, 'd.m4a'), makeMp4().file)
    await writeFile(join(dir, 'e.m4a'), makeMp4({ codec: 'alac' }).file)
    await pickFolder()
    const names = ['a.flac', 'b.mp3', 'c.aac', 'd.m4a', 'e.m4a']
    const results = await invoke('audio:write', {
      folder: dir,
      files: names.map((file) => ({ file, tags }))
    })
    expect(results).toEqual(names.map((file) => ({ file, ok: true })))
    const formats = ['flac', 'mp3', 'aac', 'mp4', 'mp4'] as const
    for (const [i, name] of names.entries()) {
      const { tags: read } = await readAudioTags(join(dir, name), formats[i])
      expect(read).toMatchObject({
        TITLE: ['Loser'],
        TRACKNUMBER: ['2'],
        DATE: ['1977-05-08'],
        ARTIST: ['AC/DC']
      })
    }
  })

  it('reports a file it can’t identify without stopping the others', async () => {
    await writeFile(join(dir, 'a.mp3'), makeMp3().file)
    await writeFile(join(dir, 'b.mp3'), 'not audio at all')
    await pickFolder()
    const results = await invoke('audio:write', {
      folder: dir,
      files: [
        { file: 'b.mp3', tags: { TITLE: 'x' } },
        { file: 'a.mp3', tags: { TITLE: 'y' } }
      ]
    })
    expect(results).toEqual([
      { file: 'b.mp3', ok: false, error: expect.any(String) },
      { file: 'a.mp3', ok: true }
    ])
  })
})

describe('audio:pick-folder with combined disc/track numbers', () => {
  it('decodes TRACKNUMBER=101 as disc 1, track 1 when there is no DISCNUMBER', async () => {
    await writeFile(join(dir, 'gd73d1t01.flac'), makeFlac({ comments: ['TRACKNUMBER=101'] }).file)
    await writeFile(join(dir, 'gd73d3t02.flac'), makeFlac({ comments: ['TRACKNUMBER=302'] }).file)
    const { files } = (await pickFolder()) as { files: Record<string, unknown>[] }
    expect(files.map((f) => [f.name, f.discNumber, f.trackNumber, f.numberSource])).toEqual([
      ['gd73d1t01.flac', 1, 1, 'tag'],
      ['gd73d3t02.flac', 3, 2, 'tag']
    ])
  })
})

describe('audio:rescan', () => {
  it('returns null before a folder has been chosen', async () => {
    expect(await invoke('audio:rescan')).toBeNull()
  })

  it('re-reads the chosen folder', async () => {
    await pickFolder()
    await writeFile(join(dir, '01.flac'), makeFlac({ comments: ['TITLE=New'] }).file)
    expect(await invoke('audio:rescan')).toMatchObject({
      folder: dir,
      files: [{ name: '01.flac', title: 'New' }]
    })
  })
})

describe('audio:write', () => {
  const write = (files: AudioWriteRequest['files'], folder = dir): Promise<unknown> =>
    invoke('audio:write', { folder, files })

  const ALL = {
    TITLE: 'Scarlet Begonias',
    TRACKNUMBER: '3',
    TRACKTOTAL: '3',
    DISCNUMBER: '2',
    DISCTOTAL: '2',
    ALBUM,
    ARTIST: 'Grateful Dead',
    ALBUMARTIST: 'Grateful Dead',
    DATE: '1977-05-08'
  }

  beforeEach(async () => {
    for (const name of ['a.flac', 'b.flac', 'c.flac']) {
      await writeFile(
        join(dir, name),
        makeFlac({ comments: ['TITLE=Old', 'COMMENT=keep', 'DATE=1977'] }).file
      )
    }
  })

  it('writes exactly the fields sent for each file and leaves other files alone', async () => {
    await pickFolder()
    const before = await readFile(join(dir, 'c.flac'))
    const results = await write([
      { file: 'b.flac', tags: ALL },
      { file: 'a.flac', tags: { TITLE: 'Minglewood' } }
    ])
    expect(results).toEqual([
      { file: 'b.flac', ok: true },
      { file: 'a.flac', ok: true }
    ])
    expect((await readFlacTags(join(dir, 'b.flac')))?.comments).toEqual([
      'COMMENT=keep',
      ...Object.entries(ALL).map(([k, v]) => `${k}=${v}`)
    ])
    expect((await readFlacTags(join(dir, 'a.flac')))?.comments).toEqual([
      'COMMENT=keep',
      'DATE=1977',
      'TITLE=Minglewood'
    ])
    expect((await readFile(join(dir, 'c.flac'))).equals(before)).toBe(true)
  })

  it('removes a field sent with an empty value', async () => {
    await pickFolder()
    await write([{ file: 'a.flac', tags: { DATE: '' } }])
    expect((await readFlacTags(join(dir, 'a.flac')))?.comments).toEqual([
      'TITLE=Old',
      'COMMENT=keep'
    ])
  })

  it('reports progress after each file', async () => {
    await pickFolder()
    await write([
      { file: 'a.flac', tags: { TITLE: 'x' } },
      { file: 'b.flac', tags: { TITLE: 'y' } }
    ])
    expect(event.sender.send.mock.calls).toEqual([
      ['audio:progress', { done: 1, total: 2 }],
      ['audio:progress', { done: 2, total: 2 }]
    ])
  })

  it('keeps going when one file fails and reports which one', async () => {
    await writeFile(join(dir, 'b.flac'), 'corrupt')
    await pickFolder()
    const results = await write([
      { file: 'a.flac', tags: { TITLE: 'x' } },
      { file: 'b.flac', tags: { TITLE: 'y' } },
      { file: 'c.flac', tags: { TITLE: 'z' } }
    ])
    expect(results).toEqual([
      { file: 'a.flac', ok: true },
      { file: 'b.flac', ok: false, error: 'Not a FLAC file (no "fLaC" marker).' },
      { file: 'c.flac', ok: true }
    ])
  })

  it('refuses to write before a folder has been chosen in the dialog', async () => {
    await expect(write([{ file: 'a.flac', tags: { TITLE: 'x' } }])).rejects.toThrow(
      /Choose the folder again/
    )
  })

  it('refuses a folder other than the one chosen', async () => {
    await pickFolder()
    await expect(write([{ file: 'a.flac', tags: { TITLE: 'x' } }], tmpdir())).rejects.toThrow(
      /Choose the folder again/
    )
  })

  it('refuses a missing request', async () => {
    await pickFolder()
    await expect(invoke('audio:write')).rejects.toThrow(/Choose the folder again/)
  })

  it.each([
    ['nothing to write', [], /Nothing is selected/],
    [
      'a file outside the folder',
      [{ file: '../a.flac', tags: { TITLE: 'x' } }],
      /isn’t an audio file in the chosen folder/
    ],
    [
      'a file that does not exist',
      [{ file: 'z.flac', tags: { TITLE: 'x' } }],
      /isn’t an audio file in the chosen folder/
    ],
    [
      'a file name that is not text',
      [{ file: 1, tags: { TITLE: 'x' } }],
      /isn’t an audio file in the chosen folder/
    ],
    ['a file with no fields', [{ file: 'a.flac', tags: {} }], /No fields are selected/],
    ['a file with no tags object', [{ file: 'a.flac' }], /No fields are selected/],
    ['a field the app does not manage', [{ file: 'a.flac', tags: { COMMENT: 'x' } }], /"COMMENT"/],
    ['a lower-case field name', [{ file: 'a.flac', tags: { title: 'x' } }], /"title"/],
    ['a value that is not text', [{ file: 'a.flac', tags: { TITLE: 3 } }], /"TITLE"/],
    [
      'the same file twice',
      [
        { file: 'a.flac', tags: { TITLE: 'x' } },
        { file: 'a.flac', tags: { TITLE: 'y' } }
      ],
      /listed twice/
    ]
  ])('rejects %s without touching any file', async (_label, files, message) => {
    await pickFolder()
    const before = await readFile(join(dir, 'a.flac'))
    await expect(write(files as AudioWriteRequest['files'])).rejects.toThrow(message)
    expect((await readFile(join(dir, 'a.flac'))).equals(before)).toBe(true)
  })
})
