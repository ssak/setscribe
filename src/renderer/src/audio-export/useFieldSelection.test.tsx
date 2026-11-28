// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { useFieldSelection } from './useFieldSelection'

describe('useFieldSelection', () => {
  it('starts empty', () => {
    const { result } = renderHook(() => useFieldSelection())
    expect(result.current.isSelected('a.flac', 'TITLE')).toBe(false)
  })

  it('ticks and unticks cells', () => {
    const { result } = renderHook(() => useFieldSelection())
    act(() =>
      result.current.set(
        [
          { file: 'a.flac', key: 'TITLE' },
          { file: 'b.flac', key: 'TITLE' }
        ],
        true
      )
    )
    expect(
      result.current.count([
        { file: 'a.flac', key: 'TITLE' },
        { file: 'b.flac', key: 'TITLE' },
        { file: 'a.flac', key: 'DATE' }
      ])
    ).toBe(2)
    act(() => result.current.set([{ file: 'a.flac', key: 'TITLE' }], false))
    expect(result.current.isSelected('a.flac', 'TITLE')).toBe(false)
    expect(result.current.isSelected('b.flac', 'TITLE')).toBe(true)
  })

  it('selects exactly a set of cells, clearing the rest', () => {
    const { result } = renderHook(() => useFieldSelection())
    act(() => result.current.set([{ file: 'a.flac', key: 'TITLE' }], true))
    act(() =>
      result.current.only([
        { file: 'b.flac', key: 'DATE' },
        { file: 'b.flac', key: 'TITLE' }
      ])
    )
    expect(result.current.isSelected('a.flac', 'TITLE')).toBe(false)
    expect(result.current.isSelected('b.flac', 'DATE')).toBe(true)
    expect(result.current.isSelected('b.flac', 'TITLE')).toBe(true)
  })
})
