// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useStoredState } from './stored'

beforeEach(() => localStorage.clear())
afterEach(() => vi.restoreAllMocks())

describe('useStoredState', () => {
  it('starts with the default, and remembers changes', () => {
    const { result } = renderHook(() => useStoredState<string>('k', 'a'))
    expect(result.current[0]).toBe('a')
    act(() => result.current[1]('b'))
    expect(result.current[0]).toBe('b')
    expect(renderHook(() => useStoredState<string>('k', 'a')).result.current[0]).toBe('b')
  })

  it('ignores a stored value of the wrong type, or one that isn’t JSON', () => {
    localStorage.setItem('flag', '"yes"')
    expect(renderHook(() => useStoredState<boolean>('flag', false)).result.current[0]).toBe(false)
    localStorage.setItem('flag', '{')
    expect(renderHook(() => useStoredState<boolean>('flag', true)).result.current[0]).toBe(true)
  })

  it('still works when storage can’t be written', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('full')
    })
    const { result } = renderHook(() => useStoredState<boolean>('k', false))
    act(() => result.current[1](true))
    expect(result.current[0]).toBe(true)
  })
})
