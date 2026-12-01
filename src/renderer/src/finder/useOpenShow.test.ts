// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { LookupResult } from '../../../shared/types'
import { useOpenShow } from './useOpenShow'

const show = (titleIssues: string[] = []): LookupResult => ({
  show: { artist: 'Grateful Dead', date: '1977-05-08', venue: 'Barton Hall', city: 'Ithaca' },
  tracks: [{ title: 'Minglewood', track: 1, disc: 1 }],
  suggestedTitle: '1977-05-08 Barton Hall - Ithaca',
  titleIssues
})

describe('useOpenShow', () => {
  it('starts with nothing open and the search in front', () => {
    const { result } = renderHook(() => useOpenShow())
    expect(result.current).toMatchObject({ result: null, album: null })
  })

  it('opens a show with its suggested title and brings it to the front', () => {
    const { result } = renderHook(() => useOpenShow())
    act(() => result.current.open(show()))
    expect(result.current.album?.albumTitle).toBe('1977-05-08 Barton Hall - Ithaca')
    expect(result.current).toMatchObject({ promptOpen: false, lookupId: 1 })
  })

  it('asks for a title when the suggestion doesn’t fit, and uses the one confirmed', () => {
    const { result } = renderHook(() => useOpenShow())
    act(() => result.current.open(show(['No state'])))
    expect(result.current.promptOpen).toBe(true)
    expect(result.current.album?.albumTitle).toBe('')
    act(() => result.current.confirmTitle('My title'))
    expect(result.current.album?.albumTitle).toBe('My title')
    expect(result.current.promptOpen).toBe(false)
  })

  it('closes the show and its title prompt', () => {
    const { result } = renderHook(() => useOpenShow())
    act(() => result.current.open(show(['No state'])))
    act(() => result.current.close())
    expect(result.current).toMatchObject({ result: null, album: null, promptOpen: false })
  })
})
