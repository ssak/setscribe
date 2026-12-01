import { describe, expect, it } from 'vitest'
import { DEFAULT_COLUMNS, moveColumn, parseColumns } from './columns'

describe('parseColumns', () => {
  it('reads known fields once, in order', () => {
    expect(parseColumns('DATE,TITLE,BOGUS,DATE,ARTIST')).toEqual(['DATE', 'ARTIST'])
    expect(parseColumns('')).toEqual([])
    expect(parseColumns(DEFAULT_COLUMNS.join(','))).toEqual(DEFAULT_COLUMNS)
  })
})

describe('moveColumn', () => {
  it('swaps a column with its neighbour, staying put at the ends or when not shown', () => {
    expect(moveColumn(['DATE', 'ARTIST'], 'ARTIST', -1)).toEqual(['ARTIST', 'DATE'])
    const at = ['DATE', 'ARTIST'] as const
    expect(moveColumn([...at], 'DATE', -1)).toEqual(at)
    expect(moveColumn([...at], 'ARTIST', 1)).toEqual(at)
    expect(moveColumn([...at], 'GENRE', 1)).toEqual(at)
  })
})
