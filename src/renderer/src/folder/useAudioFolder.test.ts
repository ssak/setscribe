// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import { mockApi } from '../test-utils/api-mock'
import { useAudioFolder } from './useAudioFolder'

let mock: ReturnType<typeof mockApi>

beforeEach(() => {
  mock = mockApi()
})

const folder = { folder: '/music/gd77-05-08', files: [{ name: '01.flac' }] }

describe('useAudioFolder', () => {
  it('loads the recent folders', async () => {
    mock.api.audio.recentFolders.mockResolvedValue(['/music/a'])
    const { result } = renderHook(() => useAudioFolder())
    await waitFor(() => expect(result.current.recent).toEqual(['/music/a']))
  })

  it('opens a folder, counts the open and refreshes the recent list', async () => {
    const { result } = renderHook(() => useAudioFolder())
    mock.api.audio.recentFolders.mockResolvedValue([folder.folder])
    let opened: unknown
    await act(async () => {
      opened = await result.current.open(() => Promise.resolve(folder))
    })
    expect(opened).toBe(folder)
    expect(result.current).toMatchObject({ folder, openId: 1, error: null })
    expect(result.current.recent).toEqual([folder.folder])
  })

  it('leaves everything as it was when the picker is cancelled', async () => {
    const { result } = renderHook(() => useAudioFolder())
    await act(async () => {
      expect(await result.current.open(() => Promise.resolve(null))).toBeNull()
    })
    expect(result.current).toMatchObject({ folder: null, openId: 0, error: null })
  })

  it('keeps a failure to open as the error, and clears it on the next open', async () => {
    const { result } = renderHook(() => useAudioFolder())
    await act(async () => {
      expect(await result.current.open(() => Promise.reject(new Error('EACCES')))).toBeNull()
    })
    expect(result.current.error).toContain('EACCES')
    expect(result.current.openId).toBe(0)
    await act(() => result.current.open(() => Promise.resolve(folder)))
    expect(result.current.error).toBeNull()
  })

  it('reloads the folder, keeping a failure as the error', async () => {
    const { result } = renderHook(() => useAudioFolder())
    await act(() => result.current.open(() => Promise.resolve(folder)))
    const updated = { ...folder, files: [...folder.files, { name: '02.flac' }] }
    mock.api.audio.rescan.mockResolvedValueOnce(updated)
    await act(() => result.current.reload())
    expect(result.current.folder).toBe(updated)
    expect(result.current.openId).toBe(1)

    mock.api.audio.rescan.mockRejectedValueOnce(new Error('ENOENT'))
    await act(() => result.current.reload())
    expect(result.current.error).toContain('ENOENT')
    expect(result.current.folder).toBe(updated)
  })

  it('counts it as opening a folder when the open folder has moved (files saved from a CD)', async () => {
    const { result } = renderHook(() => useAudioFolder())
    await act(() => result.current.open(() => Promise.resolve(folder)))
    const saved = { folder: '/music/out/gd77-05-08', files: [{ name: '01.flac' }] }
    mock.api.audio.rescan.mockResolvedValueOnce(saved)
    mock.api.audio.recentFolders.mockResolvedValue([saved.folder, folder.folder])
    await act(() => result.current.rescan())
    expect(result.current).toMatchObject({ folder: saved, openId: 2 })
    expect(result.current.recent).toEqual([saved.folder, folder.folder])
  })

  it('lets rescan failures reach the caller', async () => {
    const { result } = renderHook(() => useAudioFolder())
    mock.api.audio.rescan.mockRejectedValueOnce(new Error('ENOENT'))
    await act(async () => {
      await expect(result.current.rescan()).rejects.toThrow('ENOENT')
    })
    expect(result.current.error).toBeNull()
  })
})
