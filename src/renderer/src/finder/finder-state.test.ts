import { describe, expect, it } from 'vitest'
import type { ArtistMatch, ShowSummary } from '../../../shared/types'
import {
  finderReducer,
  initialFinderState,
  type FinderAction,
  type FinderState
} from './finder-state'

const GD: ArtistMatch = { mbid: '6faa7ca7-0d99-4a5e-bfa6-1fd5037520c6', name: 'Grateful Dead' }
const show = (id: string): ShowSummary => ({
  id,
  date: '1977-05-08',
  artist: 'Grateful Dead',
  venue: 'V',
  city: 'C',
  songCount: 1
})
const listed = (searchId = 1): FinderState =>
  finderReducer(finderReducer(initialFinderState, { type: 'search', searchId }), {
    type: 'listed',
    searchId,
    artist: GD,
    heading: 'h',
    shows: [show('a')]
  })

describe('finderReducer', () => {
  it('starts idle', () => {
    expect(initialFinderState).toEqual({
      searchId: 0,
      stage: { kind: 'idle' },
      openError: null,
      collapsed: false
    })
  })

  it('a new search resets everything, even mid-open', () => {
    let s = listed()
    s = finderReducer(s, { type: 'opening', searchId: 1, id: 'a' })
    s = finderReducer(s, { type: 'opened', searchId: 1, id: 'a' })
    s = finderReducer(s, { type: 'opening', searchId: 1, id: 'b' })
    s = finderReducer(s, { type: 'search', searchId: 2 })
    expect(s).toEqual({
      searchId: 2,
      stage: { kind: 'searching' },
      openError: null,
      collapsed: false
    })
  })

  it('ignores results from an older search', () => {
    const s = finderReducer(initialFinderState, { type: 'search', searchId: 2 })
    const stale: FinderAction[] = [
      { type: 'searching', searchId: 1 },
      { type: 'failed', searchId: 1, message: 'old' },
      { type: 'years', searchId: 1, artist: GD },
      { type: 'listed', searchId: 1, artist: GD, heading: 'old', shows: [] },
      { type: 'pick-artist', searchId: 1, name: 'x', candidates: [], query: { kind: 'any' } },
      { type: 'more-artists', searchId: 1, candidates: [GD] },
      { type: 'opening', searchId: 1, id: 'a' },
      { type: 'opened', searchId: 1, id: 'a' },
      { type: 'open-failed', searchId: 1, message: 'old' }
    ]
    for (const action of stale) expect(finderReducer(s, action)).toBe(s)
  })

  it('records band choices and adds more without repeats', () => {
    let s = finderReducer(initialFinderState, { type: 'search', searchId: 1 })
    s = finderReducer(s, {
      type: 'pick-artist',
      searchId: 1,
      name: 'genesis',
      candidates: [GD],
      nextPage: 3,
      query: { kind: 'year', year: 1977 }
    })
    const other = { mbid: '11111111-1111-1111-1111-111111111111', name: 'Other' }
    s = finderReducer(s, { type: 'more-artists', searchId: 1, candidates: [GD, other] })
    expect(s.stage).toEqual({
      kind: 'pick-artist',
      name: 'genesis',
      candidates: [GD, other],
      nextPage: undefined,
      query: { kind: 'year', year: 1977 }
    })
  })

  it('ignores more bands when not choosing a band', () => {
    const s = listed()
    expect(finderReducer(s, { type: 'more-artists', searchId: 1, candidates: [GD] })).toBe(s)
  })

  it('tracks opening a show, then hides the list until asked', () => {
    let s = finderReducer(listed(), { type: 'opening', searchId: 1, id: 'a' })
    expect(s).toMatchObject({ openingId: 'a', openError: null })
    s = finderReducer(s, { type: 'opened', searchId: 1, id: 'a' })
    expect(s).toMatchObject({ openingId: undefined, openedId: 'a', collapsed: true })
    s = finderReducer(s, { type: 'show-list' })
    expect(s.collapsed).toBe(false)
  })

  it('records an open failure and keeps the list', () => {
    let s = finderReducer(listed(), { type: 'opening', searchId: 1, id: 'a' })
    s = finderReducer(s, { type: 'open-failed', searchId: 1, message: 'gone' })
    expect(s).toMatchObject({ openingId: undefined, openError: 'gone', collapsed: false })
    expect(s.stage.kind).toBe('list')
  })

  it('shows the year browser, searching and errors', () => {
    const s = finderReducer(initialFinderState, { type: 'search', searchId: 1 })
    expect(finderReducer(s, { type: 'years', searchId: 1, artist: GD }).stage).toEqual({
      kind: 'years',
      artist: GD
    })
    expect(finderReducer(s, { type: 'searching', searchId: 1 }).stage).toEqual({
      kind: 'searching'
    })
    expect(finderReducer(s, { type: 'failed', searchId: 1, message: 'm' }).stage).toEqual({
      kind: 'error',
      message: 'm'
    })
  })
})
