import { describe, expect, it } from 'vitest'
import type { LookupResult } from '../../shared/types'
import {
  albumFromLookup,
  albumProblems,
  insertionIndex,
  moveItem,
  movesItem,
  nextTrackId,
  type EditableAlbum
} from './album'

const result: LookupResult = {
  show: { artist: 'Grateful Dead', date: '1977-05-08', venue: 'V', city: 'C', state: 'NY' },
  tracks: [
    { title: 'A', track: 1, disc: 1 },
    { title: 'B', track: 2, disc: 2 }
  ],
  suggestedTitle: 'S',
  titleIssues: []
}

const album = (patch: Partial<EditableAlbum> = {}): EditableAlbum => ({
  ...albumFromLookup(result, 'Title'),
  ...patch
})

describe('albumFromLookup', () => {
  it('copies the show details, sets album artist to the artist and gives tracks ids', () => {
    expect(albumFromLookup(result, 'My title')).toEqual({
      albumTitle: 'My title',
      artist: 'Grateful Dead',
      albumArtist: 'Grateful Dead',
      date: '1977-05-08',
      tracks: [
        { id: 1, title: 'A', track: 1, disc: 1 },
        { id: 2, title: 'B', track: 2, disc: 2 }
      ]
    })
  })
})

describe('albumProblems', () => {
  it('finds nothing wrong with a complete album', () => {
    expect(albumProblems(album())).toEqual([])
  })

  it('needs an album title', () => {
    expect(albumProblems(album({ albumTitle: '  ' }))).toEqual([
      'Set an album title to export this show.'
    ])
  })

  it('needs at least one track', () => {
    expect(albumProblems(album({ tracks: [] }))).toEqual(['Add at least one track.'])
  })

  it('names untitled tracks', () => {
    const one = album({ tracks: [{ id: 1, title: ' ', track: 1, disc: 1 }] })
    expect(albumProblems(one)).toEqual(['Track 1 has no title.'])
    const two = album({
      tracks: [
        { id: 1, title: '', track: 1, disc: 1 },
        { id: 2, title: 'ok', track: 2, disc: 1 },
        { id: 3, title: '', track: 3, disc: 1 }
      ]
    })
    expect(albumProblems(two)).toEqual(['Tracks 1, 3 have no title.'])
  })
})

describe('nextTrackId', () => {
  it('is one more than the highest id', () => {
    expect(
      nextTrackId([
        { id: 4, title: '', track: 1, disc: 1 },
        { id: 2, title: '', track: 2, disc: 1 }
      ])
    ).toBe(5)
  })

  it('starts at 1 for an empty list', () => {
    expect(nextTrackId([])).toBe(1)
  })
})

describe('moveItem', () => {
  const items = ['a', 'b', 'c', 'd']

  it('moves an item down to an insertion point', () => {
    expect(moveItem(items, 0, 2)).toEqual(['b', 'a', 'c', 'd'])
    expect(moveItem(items, 1, 4)).toEqual(['a', 'c', 'd', 'b'])
  })

  it('moves an item up to an insertion point', () => {
    expect(moveItem(items, 3, 0)).toEqual(['d', 'a', 'b', 'c'])
    expect(moveItem(items, 2, 1)).toEqual(['a', 'c', 'b', 'd'])
  })

  it('returns the same list when the item stays put', () => {
    expect(moveItem(items, 1, 1)).toBe(items)
    expect(moveItem(items, 1, 2)).toBe(items)
  })

  it('never changes the original list', () => {
    moveItem(items, 0, 4)
    expect(items).toEqual(['a', 'b', 'c', 'd'])
  })
})

describe('movesItem', () => {
  it('is false for inserting just before or after the item itself', () => {
    expect(movesItem(2, 2)).toBe(false)
    expect(movesItem(2, 3)).toBe(false)
  })

  it('is true anywhere else', () => {
    expect(movesItem(2, 0)).toBe(true)
    expect(movesItem(2, 1)).toBe(true)
    expect(movesItem(2, 4)).toBe(true)
  })
})

describe('insertionIndex', () => {
  const mids = [20, 60, 100]

  it('inserts before the first row whose middle is below the pointer', () => {
    expect(insertionIndex(mids, 0)).toBe(0)
    expect(insertionIndex(mids, 21)).toBe(1)
    expect(insertionIndex(mids, 99)).toBe(2)
  })

  it('inserts after the last row when the pointer is below every middle', () => {
    expect(insertionIndex(mids, 100)).toBe(3)
    expect(insertionIndex(mids, 500)).toBe(3)
  })

  it('handles an empty list', () => {
    expect(insertionIndex([], 10)).toBe(0)
  })
})
