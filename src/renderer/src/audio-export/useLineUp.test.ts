// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import { useState } from 'react'
import { describe, expect, it } from 'vitest'
import type { AudioFileInfo } from '../../../shared/types'
import type { EditableAlbum } from '../album'
import { useLineUp } from './useLineUp'

const album: EditableAlbum = {
  albumTitle: 'A',
  artist: 'Grateful Dead',
  albumArtist: 'Grateful Dead',
  date: '1977-05-08',
  tracks: [
    { id: 1, title: 'Minglewood', track: 1, disc: 1 },
    { id: 2, title: 'Loser', track: 2, disc: 1 },
    { id: 3, title: 'Deal', track: 3, disc: 1 }
  ]
}

/** A tuning file first, then the songs: the line-up adds a row for it. */
const files: AudioFileInfo[] = ['tuning', 'Minglewood', 'Loser', 'Deal'].map((title, i) => ({
  name: `0${i + 1}.flac`,
  title
}))

/**
 * Runs the hook over an album kept in state, as AudioExport does.
 *
 * @param withFiles - The folder's files.
 * @returns The hook's result, with the current album beside it.
 */
function setup(withFiles: AudioFileInfo[]) {
  return renderHook(() => {
    const [current, setCurrent] = useState(album)
    return { album: current, setAlbum: setCurrent, ...useLineUp(withFiles, current, setCurrent) }
  })
}

const titles = (a: EditableAlbum): string[] => a.tracks.map((t) => t.title)

describe('useLineUp', () => {
  it('offers nothing when the files have no matching titles', () => {
    const { result } = setup(files.map((f) => ({ ...f, title: undefined })))
    expect(result.current.suggestion).toBeNull()
    act(() => result.current.apply())
    expect(result.current.album).toBe(album)
  })

  it('applies the suggestion, renumbered, and can undo it', () => {
    const { result } = setup(files)
    expect(result.current.suggestion).not.toBeNull()
    expect(result.current.canUndo).toBe(false)

    act(() => result.current.apply())
    expect(titles(result.current.album)).toEqual(['tuning', 'Minglewood', 'Loser', 'Deal'])
    expect(result.current.album.tracks.map((t) => t.track)).toEqual([1, 2, 3, 4])
    expect(result.current.canUndo).toBe(true)

    act(() => result.current.undo())
    expect(result.current.album.tracks).toBe(album.tracks)
    expect(result.current.canUndo).toBe(false)
  })

  it('stops offering undo once the tracks change again', () => {
    const { result } = setup(files)
    act(() => result.current.apply())
    const edited = result.current.album.tracks.map((t) => ({ ...t }))
    act(() => result.current.setAlbum({ ...result.current.album, tracks: edited }))
    expect(result.current.canUndo).toBe(false)
    act(() => result.current.undo())
    expect(result.current.album.tracks).toBe(edited)
  })
})
