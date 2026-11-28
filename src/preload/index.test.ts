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
  m.invoke.mockReset().mockResolvedValue('reply')
  m.on.mockReset()
  m.removeListener.mockReset()
})

const request = {
  albumTitle: 'Album',
  artist: 'A',
  albumArtist: 'A',
  date: '1977-05-08',
  tracks: [{ title: 'T', track: 1, disk: 1 }]
}

describe('preload bridge', () => {
  it('exposes the API as window.api', () => {
    expect(exposeCalls).toHaveLength(1)
    expect(exposeCalls[0][0]).toBe('api')
  })

  it('exposes only the documented methods', () => {
    expect(Object.keys(api).sort()).toEqual(['audio', 'setlist', 'versions'])
    expect(Object.keys(api.setlist).sort()).toEqual([
      'countYear',
      'findArtists',
      'open',
      'saveText',
      'shows',
      'yearRange'
    ])
    expect(Object.keys(api.audio).sort()).toEqual(['onProgress', 'pickFolder', 'rescan', 'write'])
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
    ['flac.pickFolder', () => api.audio.pickFolder(), 'audio:pick-folder', []],
    ['flac.rescan', () => api.audio.rescan(), 'audio:rescan', []],
    [
      'flac.write',
      () => api.audio.write({ folder: '/f', files: [{ file: 'a.flac', tags: { TITLE: 'T' } }] }),
      'audio:write',
      [{ folder: '/f', files: [{ file: 'a.flac', tags: { TITLE: 'T' } }] }]
    ]
  ])('%s invokes %s', async (_name, call, channel, args) => {
    await expect(call()).resolves.toBe('reply')
    expect(m.invoke).toHaveBeenCalledWith(channel, ...(args as unknown[]))
  })

  it('flac.onProgress forwards progress events and can unsubscribe', () => {
    const cb = vi.fn()
    const unsubscribe = api.audio.onProgress(cb)
    const [channel, handler] = m.on.mock.calls[0]
    expect(channel).toBe('audio:progress')

    handler({ sender: 'ignored' }, { done: 1, total: 3 })
    expect(cb).toHaveBeenCalledWith({ done: 1, total: 3 })

    unsubscribe()
    expect(m.removeListener).toHaveBeenCalledWith('audio:progress', handler)
  })

  it('reports the runtime versions', () => {
    expect(api.versions).toEqual({
      node: process.versions.node,
      chrome: process.versions.chrome,
      electron: process.versions.electron
    })
  })
})
