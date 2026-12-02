import { createHash } from 'node:crypto'
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Album, AudioWriteRequest, Track } from '../../shared/types'
import { readAudioTags } from '../audio'
import { readFlacTags } from '../audio/flac'
import { makeAdts } from '../test-utils/aac-fixture'
import { makeMp3 } from '../test-utils/mp3-fixture'
import { makeMp4 } from '../test-utils/mp4-fixture'
import { makeFlac } from '../test-utils/flac-fixture'
import { makeShn, makeWav, pcmBytes, tone } from '../test-utils/shn-fixture'
import { AudioFolderSession } from '../audio-folder'
import type { ApiKeyStore } from '../api-key'
import type { EtreeService } from '../etree'
import type { SetlistService } from '../setlistfm'
import { DEFAULT_BAND } from '../../shared/defaults'
import type { IpcResult } from '../../shared/ipc'
import { registerIpcHandlers } from '.'

// ---------------------------------------------------------------------------
// Electron mock and a fake setlist.fm service
// ---------------------------------------------------------------------------

type Handler = (event: unknown, ...args: unknown[]) => unknown

const m = vi.hoisted(() => ({
  handlers: new Map<string, Handler>(),
  documents: '/home/user/Documents',
  window: { id: 1 } as object | null,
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
    open: vi.fn()
  },
  keys: { status: vi.fn(), save: vi.fn(), remove: vi.fn() },
  verifyKey: vi.fn(),
  trashItem: vi.fn()
}))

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

const event = { sender: { send: vi.fn() } }
/**
 * Calls a channel the way the preload bridge does: unwraps the result, and
 * turns a failure into a thrown Error with its message.
 *
 * @param channel - The channel.
 * @param args - Its arguments.
 * @returns The handler's value.
 */
const invoke = async (channel: string, ...args: unknown[]): Promise<unknown> => {
  const handler = m.handlers.get(channel)
  if (!handler) throw new Error(`No handler for ${channel}`)
  const result = (await handler(event, ...args)) as IpcResult<unknown>
  if (!result.ok) throw new Error(result.message)
  return result.value
}

// ---------------------------------------------------------------------------

const tracks: Track[] = [
  { title: 'Minglewood', track: 1, disc: 1 },
  { title: 'Loser', track: 2, disc: 1 },
  { title: 'Scarlet Begonias', track: 3, disc: 2 }
]
const ALBUM = '1977-05-08 Barton Hall - Ithaca, NY'
const request: Album = {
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
  for (const f of Object.values(m.setlist)) f.mockReset()
  for (const f of Object.values(m.etree)) f.mockReset()
  for (const f of Object.values(m.keys)) f.mockReset()
  m.verifyKey.mockReset().mockResolvedValue(undefined)
  m.trashItem.mockReset().mockResolvedValue(undefined)
  event.sender.send.mockReset()
  // A fresh folder session per test, so the chosen folder doesn't leak between tests,
  // with a real trash (not WSL's permanent delete) whatever system the tests run on.
  registerIpcHandlers({
    setlist: m.setlist as unknown as SetlistService,
    etree: m.etree as unknown as EtreeService,
    folders: new AudioFolderSession(undefined, false),
    keys: m.keys as unknown as ApiKeyStore,
    verifyKey: m.verifyKey
  })
})

afterEach(async () => {
  await rm(dir, { recursive: true, force: true })
})

async function pickFolder(): Promise<{ folder: string; files: unknown[] }> {
  m.showOpenDialog.mockResolvedValueOnce({ canceled: false, filePaths: [dir] })
  return (await invoke('audio:pick-folder')) as { folder: string; files: unknown[] }
}

// ---------------------------------------------------------------------------

describe('registerIpcHandlers', () => {
  it('registers every IPC channel', () => {
    expect([...m.handlers.keys()].sort()).toEqual([
      'audio:cancel-convert',
      'audio:convert',
      'audio:open-recent',
      'audio:pick-folder',
      'audio:pick-setlist',
      'audio:recent-folders',
      'audio:rename',
      'audio:rescan',
      'audio:write',
      'etree:count-year',
      'etree:find-artists',
      'etree:open',
      'etree:shows',
      'etree:year-range',
      'key:remove',
      'key:save',
      'key:status',
      'setlist:count-year',
      'setlist:find-artists',
      'setlist:open',
      'setlist:save-text',
      'setlist:shows',
      'setlist:year-range'
    ])
  })
})

const GD = DEFAULT_BAND.mbid

describe('API key', () => {
  const saved = { source: 'saved', encrypted: true }

  it('key:status reports where the key comes from', async () => {
    m.keys.status.mockReturnValueOnce({ source: 'environment', encrypted: false })
    await expect(invoke('key:status')).resolves.toEqual({
      source: 'environment',
      encrypted: false
    })
  })

  it('key:save checks the key (trimmed) with setlist.fm, then saves it', async () => {
    m.keys.save.mockResolvedValueOnce(saved)
    await expect(invoke('key:save', '  abc-123 ')).resolves.toEqual(saved)
    expect(m.verifyKey).toHaveBeenCalledWith('abc-123')
    expect(m.keys.save).toHaveBeenCalledWith('abc-123')
    expect(m.verifyKey.mock.invocationCallOrder[0]).toBeLessThan(
      m.keys.save.mock.invocationCallOrder[0]
    )
  })

  it('key:save doesn’t save a key setlist.fm rejects', async () => {
    m.verifyKey.mockRejectedValueOnce(new Error('setlist.fm rejected the API key.'))
    await expect(invoke('key:save', 'bad')).rejects.toThrow('setlist.fm rejected the API key.')
    expect(m.keys.save).not.toHaveBeenCalled()
  })

  it.each([
    ['', 'Enter your setlist.fm API key.'],
    ['   ', 'Enter your setlist.fm API key.'],
    ['two words', 'A setlist.fm API key has no spaces in it.'],
    ['x'.repeat(101), 'That’s too long to be a setlist.fm API key.']
  ])('key:save refuses %j', async (key, message) => {
    await expect(invoke('key:save', key)).rejects.toThrow(message)
    expect(m.verifyKey).not.toHaveBeenCalled()
  })

  it('key:remove deletes the saved key', async () => {
    m.keys.remove.mockResolvedValueOnce({ source: null, encrypted: false })
    await expect(invoke('key:remove')).resolves.toEqual({ source: null, encrypted: false })
  })
})

describe('setlist lookups', () => {
  it.each([
    ['setlist:find-artists', ['Phish'], 'findArtists', ['Phish', undefined]],
    ['setlist:find-artists', ['the band', 3], 'findArtists', ['the band', 3]],
    ['setlist:year-range', [GD], 'yearRange', [GD]],
    ['setlist:count-year', [GD, 1977], 'countYear', [GD, 1977]],
    ['setlist:shows', [GD, { year: 1977, month: 5 }], 'shows', [GD, { year: 1977, month: 5 }]],
    ['setlist:shows', [GD, { date: '1977-05-08' }], 'shows', [GD, { date: '1977-05-08' }]],
    ['setlist:open', ['bd60516', 'Grateful Dead'], 'open', ['bd60516', 'Grateful Dead']]
  ] as const)('%s passes its arguments to the service', async (channel, args, fn, expected) => {
    m.setlist[fn].mockResolvedValueOnce('result')
    expect(await invoke(channel, ...args)).toBe('result')
    expect(m.setlist[fn]).toHaveBeenCalledWith(...expected)
  })

  it('sends back the service’s error message, unwrapped', async () => {
    m.setlist.findArtists.mockRejectedValueOnce(
      new Error('No band found on setlist.fm matching "zz".')
    )
    await expect(invoke('setlist:find-artists', 'zz')).rejects.toThrow(
      /^No band found on setlist.fm matching "zz".$/
    )
  })

  it.each([
    ['setlist:find-artists', [42], /expected string/],
    ['setlist:find-artists', ['x', 0], /Too small/],
    ['setlist:find-artists', ['x'.repeat(201)], /Too big/],
    ['setlist:year-range', ['../../etc'], 'That isn’t a valid setlist.fm artist id.'],
    ['setlist:count-year', [GD, 1977.5], 'That isn’t a valid year.'],
    ['setlist:count-year', [GD, 99], 'That isn’t a valid year.'],
    ['setlist:count-year', [GD, '1977'], 'That isn’t a valid year.'],
    ['setlist:shows', [GD, { year: 1977, month: 13 }], 'That isn’t a valid month.'],
    ['setlist:shows', [GD, { year: 1977, month: 1.5 }], 'That isn’t a valid month.'],
    ['setlist:shows', [GD, { date: '1977-02-30' }], 'Use a real date in yyyy-mm-dd form.'],
    ['setlist:shows', [GD, { date: '1977-5-8' }], 'Use a real date in yyyy-mm-dd form.'],
    ['setlist:shows', [GD, {}], 'That isn’t a valid year.'],
    ['setlist:shows', [GD, { year: 1977, extra: 1 }], /Unrecognized key/],
    ['setlist:open', ['../x', 'GD'], 'That isn’t a valid setlist.fm setlist id.'],
    ['setlist:open', ['', 'GD'], 'That isn’t a valid setlist.fm setlist id.']
  ])('%s rejects %j before calling the service', async (channel, args, message) => {
    await expect(invoke(channel, ...args)).rejects.toThrow(message)
    for (const f of Object.values(m.setlist)) expect(f).not.toHaveBeenCalled()
  })
})

describe('etree lookups', () => {
  it.each([
    ['etree:find-artists', [' Phish '], 'findArtists', ['Phish']],
    ['etree:year-range', ['4'], 'yearRange', ['4']],
    ['etree:count-year', ['4', 1990], 'countYear', ['4', 1990]],
    ['etree:shows', ['2', { date: '1977-05-08' }], 'shows', ['2', { date: '1977-05-08' }]],
    ['etree:shows', ['4', { year: 1990, month: 6 }], 'shows', ['4', { year: 1990, month: 6 }]],
    ['etree:open', ['etree-2613', 'Phish'], 'open', ['etree-2613', 'Phish']]
  ] as const)('%s passes its arguments to the service', async (channel, args, fn, expected) => {
    m.etree[fn].mockResolvedValueOnce('result')
    expect(await invoke(channel, ...args)).toBe('result')
    expect(m.etree[fn]).toHaveBeenCalledWith(...expected)
  })

  it.each([
    ['etree:find-artists', ['   '], /Too small/],
    ['etree:find-artists', ['x'.repeat(201)], /Too big/],
    ['etree:year-range', ['../4'], 'That isn’t a valid etreedb.org artist id.'],
    ['etree:count-year', ['4', 99], 'That isn’t a valid year.'],
    ['etree:shows', ['4', { date: '1990-6-5' }], 'Use a real date in yyyy-mm-dd form.'],
    ['etree:open', ['2613', 'Phish'], 'That isn’t a valid etreedb.org show id.'],
    ['etree:open', ['etree-x', 'Phish'], 'That isn’t a valid etreedb.org show id.']
  ])('%s rejects %j before calling the service', async (channel, args, message) => {
    await expect(invoke(channel, ...args)).rejects.toThrow(message)
    for (const f of Object.values(m.etree)) expect(f).not.toHaveBeenCalled()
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

  it('keeps a track’s own date and album (the per-row values reach the main process)', async () => {
    const target = join(dir, 'rows.txt')
    m.showSaveDialog.mockResolvedValueOnce({ canceled: false, filePath: target })
    const [first, ...rest] = request.tracks
    const tracks = [{ ...first, fields: { DATE: '1977-05-09', ALBUM: 'Bonus' } }, ...rest]
    await invoke('setlist:save-text', { ...request, tracks })
    const lines = (await readFile(target, 'utf8')).split('\r\n')
    expect(lines[0]).toBe('\ufeff1977-05-09|Bonus|Minglewood|1|1')
    expect(lines[1]).toBe(`1977-05-08|${ALBUM}|Loser|2|1`)
  })

  it('suggests Documents/<album title>.txt, made safe as renamed files are', async () => {
    m.showSaveDialog.mockResolvedValueOnce({ canceled: true })
    await invoke('setlist:save-text', { ...request, albumTitle: 'AC/DC: "Live" <1979>?' })
    const [win, options] = m.showSaveDialog.mock.calls[0]
    expect(win).toBe(m.window)
    expect(options.defaultPath).toBe(join(m.documents, "AC-DC - 'Live' 1979.txt"))
    expect(options.filters).toEqual([{ name: 'Text files', extensions: ['txt'] }])
  })

  it('falls back to a generic file name when the title has nothing usable', async () => {
    m.showSaveDialog.mockResolvedValueOnce({ canceled: true })
    await invoke('setlist:save-text', { ...request, albumTitle: ' ?*. ' })
    expect(m.showSaveDialog.mock.calls[0][1].defaultPath).toBe(join(m.documents, 'setlist.txt'))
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
    ['a missing request', undefined, /expected object/],
    ['a blank album title', { ...request, albumTitle: '  ' }, /album title is required/],
    ['no songs', { ...request, tracks: [] }, /no songs/]
  ])('rejects %s', async (_label, req, message) => {
    await expect(invoke('setlist:save-text', req)).rejects.toThrow(message)
    expect(m.showSaveDialog).not.toHaveBeenCalled()
  })
})

describe('recent folders', () => {
  it('lists folders picked before, and starts the next picker beside the last one', async () => {
    expect(await invoke('audio:recent-folders')).toEqual([])
    expect(m.showOpenDialog.mock.calls.length).toBe(0)
    await pickFolder()
    expect(m.showOpenDialog.mock.calls[0][1].defaultPath).toBeUndefined()
    expect(await invoke('audio:recent-folders')).toEqual([dir])
    await pickFolder()
    expect(m.showOpenDialog.mock.calls[1][1].defaultPath).toBe(join(dir, '..'))
  })

  it('reopens a recent folder without the picker, which can then be written to', async () => {
    await writeFile(join(dir, '01.flac'), makeFlac().file)
    await pickFolder()
    m.showOpenDialog.mockClear()
    const opened = (await invoke('audio:open-recent', dir)) as { folder: string; files: unknown[] }
    expect(opened.folder).toBe(dir)
    expect(opened.files).toHaveLength(1)
    expect(m.showOpenDialog).not.toHaveBeenCalled()
    await expect(
      invoke('audio:write', { folder: dir, files: [{ file: '01.flac', tags: { TITLE: 'T' } }] })
    ).resolves.toEqual([{ file: '01.flac', ok: true }])
  })

  it('says when a recent folder has since been removed', async () => {
    const show = join(dir, 'show')
    await mkdir(show)
    m.showOpenDialog.mockResolvedValueOnce({ canceled: false, filePaths: [show] })
    await invoke('audio:pick-folder')
    await rm(show, { recursive: true })
    expect(await invoke('audio:recent-folders')).toEqual([])
    await expect(invoke('audio:open-recent', show)).rejects.toThrow(
      `The folder “${show}” can’t be found any more.`
    )
  })

  it('refuses to open a folder that wasn’t picked before', async () => {
    await expect(invoke('audio:open-recent', tmpdir())).rejects.toThrow(
      'That folder isn’t in the recent list'
    )
    await expect(invoke('audio:open-recent', '')).rejects.toThrow()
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
      // No text file lists a setlist.
      setlists: [],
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
    const tags = {
      TITLE: 'Loser',
      TRACKNUMBER: '2',
      DATE: '1977-05-08',
      ARTIST: 'AC/DC',
      GENRE: 'Rock'
    }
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
        ARTIST: ['AC/DC'],
        GENRE: ['Rock']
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

describe('audio:pick-setlist', () => {
  it('asks for a folder first, and accepts only a file name or nothing to select', async () => {
    await expect(invoke('audio:pick-setlist', null)).rejects.toThrow('Choose the folder first.')
    await expect(invoke('audio:pick-setlist', '')).rejects.toThrow()
    await expect(invoke('audio:pick-setlist', 'x'.repeat(256))).rejects.toThrow()
    expect(m.showOpenDialog).not.toHaveBeenCalled()
  })

  it('reads the text file chosen in the picked folder', async () => {
    await pickFolder()
    const list = join(dir, 'gd77.txt')
    await writeFile(list, '1. Bertha\n2. Loser')
    m.showOpenDialog.mockResolvedValueOnce({ canceled: false, filePaths: [list] })
    expect(await invoke('audio:pick-setlist', 'gd77.txt')).toEqual({
      name: 'gd77.txt',
      setlist: { tracks: [{ title: 'Bertha' }, { title: 'Loser' }] }
    })
    const [win, options] = m.showOpenDialog.mock.calls.at(-1)!
    expect(win).toBe(m.window)
    expect(options.defaultPath).toBe(list)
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

describe('audio:rename', () => {
  it('renames files in the chosen folder', async () => {
    await writeFile(join(dir, '01.flac'), makeFlac().file)
    await pickFolder()
    expect(
      await invoke('audio:rename', {
        folder: dir,
        files: [{ from: '01.flac', to: '01 Loser.flac' }]
      })
    ).toEqual([{ from: '01.flac', to: '01 Loser.flac', ok: true }])
    expect(await readdir(dir)).toEqual(['01 Loser.flac'])
  })

  it('refuses a request with no files, or before a folder is chosen', async () => {
    await expect(invoke('audio:rename', { folder: dir, files: [] })).rejects.toThrow(
      'There are no files to rename.'
    )
    await expect(
      invoke('audio:rename', { folder: dir, files: [{ from: 'a.flac', to: 'b.flac' }] })
    ).rejects.toThrow('Choose the folder again before renaming files.')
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
    await expect(invoke('audio:write')).rejects.toThrow(/Too small/)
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
    ['a file name that is not text', [{ file: 1, tags: { TITLE: 'x' } }], /expected string/],
    ['a file with no fields', [{ file: 'a.flac', tags: {} }], /No fields are selected/],
    ['a file with no tags object', [{ file: 'a.flac' }], /expected record/],
    ['a field the app does not manage', [{ file: 'a.flac', tags: { COMMENT: 'x' } }], /"COMMENT"/],
    ['a lower-case field name', [{ file: 'a.flac', tags: { title: 'x' } }], /"title"/],
    ['a value that is not text', [{ file: 'a.flac', tags: { TITLE: 3 } }], /expected string/],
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

describe('audio:convert', () => {
  const samples = tone(600)
  const pcm = createHash('md5').update(pcmBytes(samples)).digest('hex')
  const flac = { format: 'flac', level: 5 }
  const listing = async (path = dir): Promise<string[]> => (await readdir(path)).sort()

  /**
   * Puts SHN files in the folder and opens it.
   *
   * @param names - The SHN files.
   * @returns The folder as scanned.
   */
  async function openShn(...names: string[]): Promise<Record<string, unknown>> {
    for (const name of names) await writeFile(join(dir, name), makeShn(samples))
    return (await pickFolder()) as Record<string, unknown>
  }

  it('lists convertible files when the folder is read, with what the first one holds', async () => {
    const folder = await openShn('d1t02.shn', 'd1t01.shn')
    expect(folder.files).toEqual([])
    expect(folder.convertible).toEqual({
      files: [
        { name: 'd1t01.shn', format: 'shn' },
        { name: 'd1t02.shn', format: 'shn' }
      ],
      about: { sampleRate: 44100, channels: 2, bits: 16 }
    })
  })

  it('lists convertible files even when ffmpeg can’t read the first one', async () => {
    await writeFile(join(dir, 'a.shn'), 'not audio')
    expect(((await pickFolder()) as Record<string, unknown>).convertible).toEqual({
      files: [{ name: 'a.shn', format: 'shn' }]
    })
  })

  it('converts, reports progress, moves the originals into a subfolder with copies of the text and checksum files', async () => {
    await writeFile(join(dir, 'gd.txt'), 'setlist')
    await writeFile(join(dir, 'gd.st5'), `${pcm}  [shntool]  d1t01.shn\n`)
    await writeFile(join(dir, 'gd.ffp'), 'ffp')
    await openShn('d1t01.shn', 'd1t02.shn')
    const results = await invoke('audio:convert', {
      folder: dir,
      files: ['d1t01.shn', 'd1t02.shn'],
      output: flac,
      originals: { mode: 'subfolder', name: 'shn' }
    })
    expect(results).toEqual([
      { file: 'd1t01.shn', ok: true, output: 'd1t01.flac', checksum: 'ok', moved: true },
      { file: 'd1t02.shn', ok: true, output: 'd1t02.flac', checksum: 'none', moved: true }
    ])
    expect(await listing()).toEqual([
      'd1t01.flac',
      'd1t02.flac',
      'gd.ffp',
      'gd.st5',
      'gd.txt',
      'shn'
    ])
    expect(await listing(join(dir, 'shn'))).toEqual([
      'd1t01.shn',
      'd1t02.shn',
      'gd.ffp',
      'gd.st5',
      'gd.txt'
    ])
    expect(event.sender.send.mock.calls).toEqual([
      ['audio:convert-progress', { done: 0, total: 2, file: 'd1t01.shn' }],
      ['audio:convert-progress', { done: 1, total: 2, file: 'd1t02.shn' }],
      ['audio:convert-progress', { done: 2, total: 2 }]
    ])
    // The new files are what the folder now holds.
    const rescanned = (await invoke('audio:rescan')) as Record<string, unknown>
    expect((rescanned.files as { name: string }[]).map((f) => f.name)).toEqual([
      'd1t01.flac',
      'd1t02.flac'
    ])
    expect(rescanned).not.toHaveProperty('convertible')
  })

  it('skips a file whose checksum doesn’t match, and leaves it in place', async () => {
    await writeFile(join(dir, 'gd.md5'), `${'0'.repeat(32)} *d1t01.shn\n`)
    await openShn('d1t01.shn', 'd1t02.shn')
    const results = await invoke('audio:convert', {
      folder: dir,
      files: ['d1t01.shn', 'd1t02.shn'],
      output: { format: 'mp3', quality: 'v2' },
      originals: { mode: 'subfolder', name: 'shn' }
    })
    expect(results).toEqual([
      {
        file: 'd1t01.shn',
        ok: false,
        error: 'It doesn’t match its checksum in “gd.md5”, so the copy may be damaged.'
      },
      { file: 'd1t02.shn', ok: true, output: 'd1t02.mp3', checksum: 'none', moved: true }
    ])
    expect(await listing()).toEqual(['d1t01.shn', 'd1t02.mp3', 'gd.md5', 'shn'])
  })

  it('checks whole-file MD5s and audio MD5s, and reports an audio mismatch', async () => {
    const file = makeWav(samples)
    await writeFile(join(dir, 'a.wav'), file)
    await writeFile(join(dir, 'b.wav'), file)
    await writeFile(
      join(dir, 'x.md5'),
      `${createHash('md5').update(file).digest('hex')} *a.wav\n${'1'.repeat(32)}  [shntool]  b.wav\n`
    )
    await pickFolder()
    const results = (await invoke('audio:convert', {
      folder: dir,
      files: ['a.wav', 'b.wav'],
      output: flac,
      originals: { mode: 'keep' }
    })) as Record<string, unknown>[]
    expect(results.map((r) => [r.file, r.ok, r.checksum, r.error])).toEqual([
      ['a.wav', true, 'ok', undefined],
      [
        'b.wav',
        false,
        undefined,
        'It doesn’t match its checksum in “x.md5”, so the copy may be damaged.'
      ]
    ])
    expect(await listing()).toEqual(['a.flac', 'a.wav', 'b.wav', 'x.md5'])
  })

  it('deletes an original the subfolder already holds from an earlier conversion, but only an identical one', async () => {
    await openShn('a.shn', 'b.shn', 'c.shn')
    await mkdir(join(dir, 'shn'))
    await writeFile(join(dir, 'shn', 'a.shn'), makeShn(samples))
    await writeFile(join(dir, 'shn', 'b.shn'), 'a different file')
    await mkdir(join(dir, 'shn', 'c.shn'))
    const results = (await invoke('audio:convert', {
      folder: dir,
      files: ['a.shn', 'b.shn', 'c.shn'],
      output: flac,
      originals: { mode: 'subfolder', name: 'shn' }
    })) as Record<string, unknown>[]
    expect(results.map((r) => [r.file, r.moved])).toEqual([
      ['a.shn', true],
      ['b.shn', undefined],
      ['c.shn', undefined]
    ])
    expect(await listing()).toEqual(['a.flac', 'b.flac', 'b.shn', 'c.flac', 'c.shn', 'shn'])
    expect(await readFile(join(dir, 'shn', 'b.shn'), 'utf8')).toBe('a different file')
  })

  it('leaves originals in place when asked, and when the subfolder already has them', async () => {
    await openShn('a.shn', 'b.shn')
    await mkdir(join(dir, 'old'))
    await writeFile(join(dir, 'old', 'a.shn'), 'older copy')
    await writeFile(join(dir, 'notes.txt'), 'new notes')
    await writeFile(join(dir, 'old', 'notes.txt'), 'old notes')
    const results = (await invoke('audio:convert', {
      folder: dir,
      files: ['a.shn', 'b.shn'],
      output: flac,
      originals: { mode: 'subfolder', name: 'old' }
    })) as Record<string, unknown>[]
    expect(results.map((r) => [r.file, r.moved])).toEqual([
      ['a.shn', undefined],
      ['b.shn', true]
    ])
    expect(await readFile(join(dir, 'old', 'notes.txt'), 'utf8')).toBe('old notes')
    expect(await listing()).toEqual(['a.flac', 'a.shn', 'b.flac', 'notes.txt', 'old'])
  })

  it('moves the converted originals to the trash, leaving any it can’t in place', async () => {
    await writeFile(join(dir, 'c.shn'), 'not audio')
    await openShn('a.shn', 'b.shn')
    m.trashItem.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('No trash here'))
    const results = await invoke('audio:convert', {
      folder: dir,
      files: ['a.shn', 'b.shn', 'c.shn'],
      output: flac,
      originals: { mode: 'trash' }
    })
    expect(results).toEqual([
      { file: 'a.shn', ok: true, output: 'a.flac', checksum: 'none', trashed: true },
      { file: 'b.shn', ok: true, output: 'b.flac', checksum: 'none', notTrashed: 'No trash here' },
      { file: 'c.shn', ok: false, error: expect.any(String) }
    ])
    // Only the originals that converted go to the trash.
    expect(m.trashItem.mock.calls).toEqual([[join(dir, 'a.shn')], [join(dir, 'b.shn')]])
  })

  it('deletes the converted originals for good where there’s no real trash (WSL), and says so', async () => {
    registerIpcHandlers({
      setlist: m.setlist as unknown as SetlistService,
      etree: m.etree as unknown as EtreeService,
      folders: new AudioFolderSession(undefined, true),
      keys: m.keys as unknown as ApiKeyStore,
      verifyKey: m.verifyKey
    })
    const folder = await openShn('a.shn')
    expect(folder.convertible).toMatchObject({ deletePermanently: true })
    const results = await invoke('audio:convert', {
      folder: dir,
      files: ['a.shn'],
      output: flac,
      originals: { mode: 'trash' }
    })
    expect(results).toEqual([
      { file: 'a.shn', ok: true, output: 'a.flac', checksum: 'none', trashed: true }
    ])
    expect(m.trashItem).not.toHaveBeenCalled()
    expect(await listing()).toEqual(['a.flac'])
  })

  it('moves nothing when nothing converted', async () => {
    await writeFile(join(dir, 'a.shn'), 'not audio')
    await pickFolder()
    const [result] = (await invoke('audio:convert', {
      folder: dir,
      files: ['a.shn'],
      output: flac,
      originals: { mode: 'subfolder', name: 'shn' }
    })) as Record<string, unknown>[]
    expect(result.ok).toBe(false)
    expect(await listing()).toEqual(['a.shn'])
  })

  it('stops at the file being converted when cancelled, marking the rest cancelled', async () => {
    await openShn('a.shn', 'b.shn', 'c.shn')
    event.sender.send.mockImplementation((_channel: string, p: { done: number }) => {
      if (p.done === 1) void invoke('audio:cancel-convert')
    })
    const results = (await invoke('audio:convert', {
      folder: dir,
      files: ['a.shn', 'b.shn', 'c.shn'],
      output: flac,
      originals: { mode: 'keep' }
    })) as Record<string, unknown>[]
    expect(results.map((r) => [r.file, r.ok, r.error])).toEqual([
      ['a.shn', true, undefined],
      ['b.shn', false, 'Cancelled.'],
      ['c.shn', false, 'Cancelled.']
    ])
    expect(await listing()).toEqual(['a.flac', 'a.shn', 'b.shn', 'c.shn'])
    // Cancelling with nothing running does nothing.
    await expect(invoke('audio:cancel-convert')).resolves.toBeUndefined()
  })

  it('checks the request', async () => {
    await openShn('a.shn')
    await writeFile(join(dir, 'b.flac'), makeFlac().file)
    const ask = (patch: Record<string, unknown>): Promise<unknown> =>
      invoke('audio:convert', {
        folder: dir,
        files: ['a.shn'],
        output: flac,
        originals: { mode: 'keep' },
        ...patch
      })
    await expect(ask({ folder: tmpdir() })).rejects.toThrow('Choose the folder again')
    await expect(ask({ files: ['b.flac'] })).rejects.toThrow('isn’t a file that can be converted')
    await expect(ask({ files: ['a.shn', 'a.shn'] })).rejects.toThrow('A file is listed twice.')
    await expect(ask({ originals: { mode: 'subfolder', name: '../up' } })).rejects.toThrow(
      'can’t be used as a folder name'
    )
    await expect(ask({ files: [] })).rejects.toThrow('There are no files to convert.')
    await expect(ask({ output: { format: 'flac', level: 9 } })).rejects.toThrow()
    await expect(ask({ output: { format: 'ogg' } })).rejects.toThrow()
  })

  it('refuses a second conversion while one is running', async () => {
    await openShn('a.shn')
    const request = { folder: dir, files: ['a.shn'], output: flac, originals: { mode: 'keep' } }
    const first = invoke('audio:convert', request)
    await expect(invoke('audio:convert', request)).rejects.toThrow('already being converted')
    await first
  })

  it('needs a folder', async () => {
    await expect(
      invoke('audio:convert', {
        folder: dir,
        files: ['a.shn'],
        output: flac,
        originals: { mode: 'keep' }
      })
    ).rejects.toThrow('Choose the folder again')
  })
})
