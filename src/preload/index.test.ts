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
  show: { artist: 'A', date: '1977-05-08', venue: 'V', city: 'C', state: 'S' },
  albumTitle: 'Album',
  tracks: [{ title: 'T', track: 1, disk: 1 }]
}

describe('preload bridge', () => {
  it('exposes the API as window.api', () => {
    expect(exposeCalls).toHaveLength(1)
    expect(exposeCalls[0][0]).toBe('api')
  })

  it('exposes only the documented methods', () => {
    expect(Object.keys(api).sort()).toEqual(['flac', 'setlist', 'versions'])
    expect(Object.keys(api.setlist).sort()).toEqual(['lookup', 'saveText'])
    expect(Object.keys(api.flac).sort()).toEqual(['onProgress', 'pickFolder', 'rescan', 'write'])
  })

  it.each([
    [
      'setlist.lookup',
      () => api.setlist.lookup({ band: 'Phish' }),
      'setlist:lookup',
      [{ band: 'Phish' }]
    ],
    ['setlist.saveText', () => api.setlist.saveText(request), 'setlist:save-text', [request]],
    ['flac.pickFolder', () => api.flac.pickFolder(), 'flac:pick-folder', []],
    ['flac.rescan', () => api.flac.rescan(), 'flac:rescan', []],
    [
      'flac.write',
      () => api.flac.write({ ...request, folder: '/f', pairs: [{ file: 'a.flac', track: 1 }] }),
      'flac:write',
      [{ ...request, folder: '/f', pairs: [{ file: 'a.flac', track: 1 }] }]
    ]
  ])('%s invokes %s', async (_name, call, channel, args) => {
    await expect(call()).resolves.toBe('reply')
    expect(m.invoke).toHaveBeenCalledWith(channel, ...(args as unknown[]))
  })

  it('flac.onProgress forwards progress events and can unsubscribe', () => {
    const cb = vi.fn()
    const unsubscribe = api.flac.onProgress(cb)
    const [channel, handler] = m.on.mock.calls[0]
    expect(channel).toBe('flac:progress')

    handler({ sender: 'ignored' }, { done: 1, total: 3 })
    expect(cb).toHaveBeenCalledWith({ done: 1, total: 3 })

    unsubscribe()
    expect(m.removeListener).toHaveBeenCalledWith('flac:progress', handler)
  })

  it('reports the runtime versions', () => {
    expect(api.versions).toEqual({
      node: process.versions.node,
      chrome: process.versions.chrome,
      electron: process.versions.electron
    })
  })
})
