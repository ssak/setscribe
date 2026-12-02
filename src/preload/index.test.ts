import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Api } from './index'

const m = vi.hoisted(() => ({
  exposeInMainWorld: vi.fn(),
  invoke: vi.fn(),
  on: vi.fn(),
  removeListener: vi.fn()
}))

vi.mock('electron', () => ({
  contextBridge: { exposeInMainWorld: m.exposeInMainWorld },
  ipcRenderer: { invoke: m.invoke, on: m.on, removeListener: m.removeListener }
}))

let api: Api
let exposeCalls: unknown[][]

beforeAll(async () => {
  await import('./index')
  // Captured now: restoreMocks clears call history before each test.
  exposeCalls = [...m.exposeInMainWorld.mock.calls]
  api = exposeCalls[0][1] as Api
})

beforeEach(() => {
  m.invoke.mockReset().mockResolvedValue({ ok: true, value: 'reply' })
  m.on.mockReset()
  m.removeListener.mockReset()
})

const request = {
  albumTitle: 'Album',
  artist: 'A',
  albumArtist: 'A',
  date: '1977-05-08',
  tracks: [{ title: 'T', track: 1, disc: 1 }]
}

describe('preload bridge', () => {
  it('exposes the API as window.api', () => {
    expect(exposeCalls).toHaveLength(1)
    expect(exposeCalls[0][0]).toBe('api')
  })

  it('exposes only the documented methods', () => {
    expect(Object.keys(api).sort()).toEqual(['audio', 'etree', 'key', 'setlist'])
    expect(Object.keys(api.etree).sort()).toEqual([
      'countYear',
      'findArtists',
      'open',
      'openSource',
      'shows',
      'yearRange'
    ])
    expect(Object.keys(api.setlist).sort()).toEqual([
      'countYear',
      'findArtists',
      'open',
      'saveText',
      'shows',
      'yearRange'
    ])
    expect(Object.keys(api.audio).sort()).toEqual([
      'cancelConvert',
      'convert',
      'onConvertProgress',
      'onOpenConverted',
      'onProgress',
      'openRecent',
      'outputFolder',
      'pickFolder',
      'pickOutputFolder',
      'pickSetlist',
      'recentFolders',
      'rename',
      'rescan',
      'write'
    ])
    expect(Object.keys(api.key).sort()).toEqual(['onNeeded', 'remove', 'save', 'status'])
  })

  it.each([
    [
      'setlist.findArtists',
      () => api.setlist.findArtists('Phish'),
      'setlist:find-artists',
      ['Phish', undefined]
    ],
    [
      'setlist.findArtists page',
      () => api.setlist.findArtists('x', 2),
      'setlist:find-artists',
      ['x', 2]
    ],
    ['setlist.yearRange', () => api.setlist.yearRange('m'), 'setlist:year-range', ['m']],
    [
      'setlist.countYear',
      () => api.setlist.countYear('m', 1977),
      'setlist:count-year',
      ['m', 1977]
    ],
    [
      'setlist.shows',
      () => api.setlist.shows('m', { year: 1977 }),
      'setlist:shows',
      ['m', { year: 1977 }]
    ],
    ['setlist.open', () => api.setlist.open('id1', 'GD'), 'setlist:open', ['id1', 'GD']],
    ['setlist.saveText', () => api.setlist.saveText(request), 'setlist:save-text', [request]],
    ['audio.pickFolder', () => api.audio.pickFolder(), 'audio:pick-folder', []],
    ['audio.recentFolders', () => api.audio.recentFolders(), 'audio:recent-folders', []],
    ['audio.openRecent', () => api.audio.openRecent('/m/s'), 'audio:open-recent', ['/m/s']],
    ['audio.rescan', () => api.audio.rescan(), 'audio:rescan', []],
    ['audio.pickSetlist', () => api.audio.pickSetlist('a.txt'), 'audio:pick-setlist', ['a.txt']],
    [
      'audio.write',
      () => api.audio.write({ folder: '/f', files: [{ file: 'a.flac', tags: { TITLE: 'T' } }] }),
      'audio:write',
      [{ folder: '/f', files: [{ file: 'a.flac', tags: { TITLE: 'T' } }] }]
    ],
    [
      'audio.rename',
      () => api.audio.rename({ folder: '/f', files: [{ from: 'a.flac', to: 'b.flac' }] }),
      'audio:rename',
      [{ folder: '/f', files: [{ from: 'a.flac', to: 'b.flac' }] }]
    ],
    [
      'audio.convert',
      () =>
        api.audio.convert({
          folder: '/f',
          files: ['a.shn'],
          output: { format: 'flac', level: 5 },
          originals: { mode: 'keep' }
        }),
      'audio:convert',
      [
        {
          folder: '/f',
          files: ['a.shn'],
          output: { format: 'flac', level: 5 },
          originals: { mode: 'keep' }
        }
      ]
    ],
    ['audio.cancelConvert', () => api.audio.cancelConvert(), 'audio:cancel-convert', []],
    ['audio.outputFolder', () => api.audio.outputFolder(), 'audio:output-folder', []],
    ['audio.pickOutputFolder', () => api.audio.pickOutputFolder(), 'audio:pick-output-folder', []],
    ['etree.findArtists', () => api.etree.findArtists('Phish'), 'etree:find-artists', ['Phish']],
    ['etree.yearRange', () => api.etree.yearRange('4'), 'etree:year-range', ['4']],
    ['etree.countYear', () => api.etree.countYear('4', 1990), 'etree:count-year', ['4', 1990]],
    [
      'etree.shows',
      () => api.etree.shows('4', { year: 1990 }),
      'etree:shows',
      ['4', { year: 1990 }]
    ],
    [
      'etree.open',
      () => api.etree.open('etree-2613', 'Phish'),
      'etree:open',
      ['etree-2613', 'Phish', undefined]
    ],
    [
      'etree.open with a shnid',
      () => api.etree.open('etree-2613', 'Phish', 2453),
      'etree:open',
      ['etree-2613', 'Phish', 2453]
    ],
    [
      'etree.openSource',
      () => api.etree.openSource(2453, 'Phish'),
      'etree:open-source',
      [2453, 'Phish']
    ],
    ['key.status', () => api.key.status(), 'key:status', []],
    ['key.save', () => api.key.save('abc'), 'key:save', ['abc']],
    ['key.remove', () => api.key.remove(), 'key:remove', []]
  ])('%s invokes %s', async (_name, call, channel, args) => {
    await expect(call()).resolves.toBe('reply')
    expect(m.invoke).toHaveBeenCalledWith(channel, ...(args as unknown[]))
  })

  it('audio.onProgress forwards progress events and can unsubscribe', () => {
    const cb = vi.fn()
    const unsubscribe = api.audio.onProgress(cb)
    const [channel, handler] = m.on.mock.calls[0]
    expect(channel).toBe('audio:progress')

    handler({ sender: 'ignored' }, { done: 1, total: 3 })
    expect(cb).toHaveBeenCalledWith({ done: 1, total: 3 })

    unsubscribe()
    expect(m.removeListener).toHaveBeenCalledWith('audio:progress', handler)
  })

  it('audio.onConvertProgress forwards conversion progress and can unsubscribe', () => {
    const cb = vi.fn()
    const unsubscribe = api.audio.onConvertProgress(cb)
    const [channel, handler] = m.on.mock.calls[0]
    expect(channel).toBe('audio:convert-progress')

    handler({ sender: 'ignored' }, { done: 1, total: 3, file: 'b.shn' })
    expect(cb).toHaveBeenCalledWith({ done: 1, total: 3, file: 'b.shn' })

    unsubscribe()
    expect(m.removeListener).toHaveBeenCalledWith('audio:convert-progress', handler)
  })

  it('audio.onOpenConverted forwards the folder to open and can unsubscribe', () => {
    const cb = vi.fn()
    const unsubscribe = api.audio.onOpenConverted(cb)
    const [channel, handler] = m.on.mock.calls[0]
    expect(channel).toBe('audio:open-converted')

    handler({ sender: 'ignored' }, '/music/gd77-05-08')
    expect(cb).toHaveBeenCalledWith('/music/gd77-05-08')

    unsubscribe()
    expect(m.removeListener).toHaveBeenCalledWith('audio:open-converted', handler)
  })

  it('key.onNeeded forwards key requests and can unsubscribe', () => {
    const cb = vi.fn()
    const unsubscribe = api.key.onNeeded(cb)
    const [channel, handler] = m.on.mock.calls[0]
    expect(channel).toBe('key:needed')

    handler({ sender: 'ignored' }, 'rejected')
    expect(cb).toHaveBeenCalledWith('rejected')

    unsubscribe()
    expect(m.removeListener).toHaveBeenCalledWith('key:needed', handler)
  })

  it('turns a failed result into an Error with the handler’s message', async () => {
    m.invoke.mockResolvedValueOnce({
      ok: false,
      message: 'No band found on setlist.fm matching "zz".'
    })
    await expect(api.setlist.findArtists('zz')).rejects.toThrow(
      /^No band found on setlist.fm matching "zz".$/
    )
  })

  it('passes a null result through as a value, not an error', async () => {
    m.invoke.mockResolvedValueOnce({ ok: true, value: null })
    await expect(api.audio.pickFolder()).resolves.toBeNull()
  })
})
