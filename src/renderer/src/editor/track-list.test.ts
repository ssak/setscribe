import { describe, expect, it } from 'vitest'
import {
  duplicateTrack,
  insertTrack,
  insertionIndex,
  moveItem,
  movesItem,
  nextTrackId
} from './track-list'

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

describe('row actions', () => {
  const tracks = [
    { id: 4, title: 'Minglewood', track: 1, disc: 1 },
    { id: 7, title: 'Scarlet Begonias', track: 2, disc: 2 }
  ]

  it('inserts an empty track on the disc of the track it goes before', () => {
    const { tracks: next, id } = insertTrack(tracks, 1)
    expect(id).toBe(8)
    expect(next.map((t) => [t.id, t.title, t.disc])).toEqual([
      [4, 'Minglewood', 1],
      [8, '', 2],
      [7, 'Scarlet Begonias', 2]
    ])
  })

  it('inserts at the end on the last disc, or on disc 1 when there are no tracks', () => {
    expect(insertTrack(tracks, 2).tracks.at(-1)).toMatchObject({ id: 8, disc: 2 })
    expect(insertTrack([], 0)).toEqual({ tracks: [{ id: 1, title: '', track: 0, disc: 1 }], id: 1 })
  })

  it('duplicates a track just after itself with a new id', () => {
    const { tracks: next, id } = duplicateTrack(tracks, 0)
    expect(id).toBe(8)
    expect(next.map((t) => [t.id, t.title])).toEqual([
      [4, 'Minglewood'],
      [8, 'Minglewood'],
      [7, 'Scarlet Begonias']
    ])
    expect(tracks).toHaveLength(2)
  })
})
