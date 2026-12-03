// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { parseDateQuery } from '../../../shared/dates'
import type { ArtistSearch, DateQuery, LookupResult, ShowSummary } from '../../../shared/types'
import { deferred, mockApi } from '../test-utils/api-mock'
import { useShowSearch, type SearchRequest } from './useShowSearch'

const GD = { mbid: '6faa7ca7-0d99-4a5e-bfa6-1fd5037520c6', name: 'Grateful Dead' }
const ETREE_GD = { mbid: '2', name: 'Grateful Dead', source: 'etree' as const }
const GENESIS = {
  mbid: '11111111-1111-1111-1111-111111111111',
  name: 'Genesis',
  disambiguation: 'English rock band'
}
const GENESIS_US = {
  mbid: '22222222-2222-2222-2222-222222222222',
  name: 'Genesis',
  disambiguation: 'obscure American progressive rock band'
}

const show = (id: string, date: string, extra: Partial<ShowSummary> = {}): ShowSummary => ({
  id,
  date,
  artist: 'Grateful Dead',
  venue: `Venue ${id}`,
  city: 'City',
  songCount: 10,
  ...extra
})
const etreeShow = (id: string, date: string): ShowSummary => ({
  ...show(id, date),
  source: 'etree'
})
const result: LookupResult = {
  show: {
    artist: 'Grateful Dead',
    date: '1977-05-08',
    venue: 'Barton Hall',
    city: 'Ithaca',
    state: 'NY'
  },
  tracks: [{ title: 'Minglewood', track: 1, disc: 1 }],
  suggestedTitle: '1977-05-08 Barton Hall - Ithaca, NY',
  titleIssues: []
}
const recording: LookupResult = { ...result, fromEtree: 2613, fromShnid: 2453 }
const exact = (artist: typeof GD | typeof ETREE_GD = GD): ArtistSearch => ({
  exact: artist,
  candidates: []
})

/**
 * Parses a date box's text.
 *
 * @param text - What was typed.
 * @returns The query.
 */
const date = (text: string): DateQuery => parseDateQuery(text)!

/**
 * A search for the Grateful Dead on setlist.fm, any date, with the fallback off.
 *
 * @param over - What differs.
 * @returns The request.
 */
const request = (over: Partial<SearchRequest> = {}): SearchRequest => ({
  name: 'Grateful Dead',
  query: date(''),
  choice: 'setlistfm',
  exactFirst: true,
  fallback: false,
  ...over
})

let mock: ReturnType<typeof mockApi>
beforeEach(() => {
  mock = mockApi()
})

/**
 * Runs the hook.
 *
 * @param options - The folder's shnid and whether there's a setlist.fm key (yes by default).
 * @param options.shnid - The folder's shnid.
 * @param options.hasKey - Whether there's a key.
 * @returns The hook and its callbacks.
 */
function setup({ shnid, hasKey = true }: { shnid?: number; hasKey?: boolean } = {}) {
  const onOpen = vi.fn()
  const onSearch = vi.fn()
  const hook = renderHook(() => useShowSearch({ onOpen, onSearch, shnid, hasKey }))
  /**
   * Runs a search to the end.
   *
   * @param over - What differs from {@link request}.
   * @returns Resolves when it's done.
   */
  const search = (over: Partial<SearchRequest> = {}): Promise<void> =>
    act(() => hook.result.current.search(request(over)))
  return { hook, onOpen, onSearch, search, current: () => hook.result.current }
}

describe('useShowSearch: choosing the band', () => {
  it('asks which band was meant, and continues with the choice', async () => {
    const { search, current } = setup()
    mock.api.setlist.findArtists.mockResolvedValueOnce({ candidates: [GENESIS, GENESIS_US] })
    await search({ name: 'genesis', query: date('1977') })
    const { stage } = current().state
    expect(stage).toMatchObject({
      kind: 'pick-artist',
      name: 'genesis',
      candidates: [GENESIS, GENESIS_US]
    })
    mock.api.setlist.shows.mockResolvedValueOnce([show('g1', '1977-01-01', { artist: 'Genesis' })])
    mock.api.setlist.open.mockResolvedValueOnce(result)
    await act(() => current().pickArtist(GENESIS_US, date('1977')))
    expect(mock.api.setlist.shows).toHaveBeenCalledWith(GENESIS_US.mbid, { year: 1977 })
    expect(current().state.stage).toMatchObject({
      kind: 'list',
      heading: '1 show by Genesis in 1977'
    })
  })

  it('loads more bands on request, without repeats', async () => {
    const { search, current } = setup()
    mock.api.setlist.findArtists.mockResolvedValueOnce({ candidates: [GENESIS], nextPage: 3 })
    await search({ name: 'genesis' })
    mock.api.setlist.findArtists.mockResolvedValueOnce({ candidates: [GENESIS, GENESIS_US] })
    await act(() => current().moreArtists())
    expect(mock.api.setlist.findArtists).toHaveBeenLastCalledWith('genesis', 3)
    expect(current().state.stage).toMatchObject({
      candidates: [GENESIS, GENESIS_US],
      nextPage: undefined
    })
  })

  it('does nothing for more bands when there are no more', async () => {
    const { search, current } = setup()
    mock.api.setlist.findArtists.mockResolvedValueOnce({ candidates: [GENESIS] })
    await search({ name: 'genesis' })
    await act(() => current().moreArtists())
    expect(mock.api.setlist.findArtists).toHaveBeenCalledTimes(1)
  })

  it('shows an error from loading more bands', async () => {
    const { search, current } = setup()
    mock.api.setlist.findArtists.mockResolvedValueOnce({ candidates: [GENESIS], nextPage: 2 })
    await search({ name: 'genesis' })
    mock.api.setlist.findArtists.mockRejectedValueOnce(new Error('offline'))
    await act(() => current().moreArtists())
    expect(current().state.stage).toEqual({ kind: 'error', message: 'offline' })
  })

  it('shows an error when no band matches', async () => {
    const { search, current } = setup()
    mock.api.setlist.findArtists.mockRejectedValueOnce(
      new Error('No band found on setlist.fm matching "zz".')
    )
    await search({ name: 'zz' })
    expect(current().state.stage).toEqual({
      kind: 'error',
      message: 'No band found on setlist.fm matching "zz".'
    })
  })
})

describe('useShowSearch: dates', () => {
  it('with no date, browses the band’s years', async () => {
    const { search, current } = setup()
    mock.api.setlist.findArtists.mockResolvedValueOnce(exact())
    await search()
    expect(current().state.stage).toEqual({ kind: 'years', artist: GD })
    expect(mock.api.setlist.shows).not.toHaveBeenCalled()
  })

  it.each([
    ['1977', { year: 1977 }, '2 shows by Grateful Dead in 1977'],
    ['1977-5', { year: 1977, month: 5 }, '2 shows by Grateful Dead in May 1977'],
    ['1970-01-18', { date: '1970-01-18' }, '2 shows by Grateful Dead on 1970-01-18']
  ])('with %j, lists the matching shows in date order', async (text, query, heading) => {
    const { search, current, onOpen } = setup()
    mock.api.setlist.findArtists.mockResolvedValueOnce(exact())
    mock.api.setlist.shows.mockResolvedValueOnce([show('b', '1977-12-31'), show('a', '1977-02-26')])
    await search({ query: date(text) })
    expect(mock.api.setlist.shows).toHaveBeenCalledWith(GD.mbid, query)
    const { stage } = current().state
    expect(stage).toMatchObject({ kind: 'list', heading })
    expect(stage.kind === 'list' && stage.shows.map((s) => s.id)).toEqual(['a', 'b'])
    // Two shows: nothing to open until the user chooses.
    expect(onOpen).not.toHaveBeenCalled()
  })

  it('opens the only show found straight away, keeping the list behind “Choose another show”', async () => {
    const { search, current, onOpen } = setup()
    mock.api.setlist.findArtists.mockResolvedValueOnce(exact())
    mock.api.setlist.shows.mockResolvedValueOnce([show('a', '1977-05-08')])
    mock.api.setlist.open.mockResolvedValueOnce(result)
    await search({ query: date('1977-05-08') })
    expect(mock.api.setlist.open).toHaveBeenCalledWith('a', 'Grateful Dead')
    expect(onOpen).toHaveBeenCalledWith(result)
    expect(current().state).toMatchObject({ openedId: 'a', collapsed: true })
    act(() => current().showList())
    expect(current().state).toMatchObject({ openedId: 'a', collapsed: false })
  })

  it('keeps the list with an error when the only show found can’t be opened', async () => {
    const { search, current, onOpen } = setup()
    mock.api.setlist.findArtists.mockResolvedValueOnce(exact())
    mock.api.setlist.shows.mockResolvedValueOnce([show('a', '1977-05-08')])
    mock.api.setlist.open.mockRejectedValueOnce(new Error('offline'))
    await search({ query: date('1977-05-08') })
    expect(current().state).toMatchObject({ openError: 'offline', collapsed: false })
    expect(current().state.stage.kind).toBe('list')
    expect(onOpen).not.toHaveBeenCalled()
  })

  it('says when nothing matches the date', async () => {
    const { search, current } = setup()
    mock.api.setlist.findArtists.mockResolvedValueOnce(exact())
    mock.api.setlist.shows.mockResolvedValueOnce([])
    await search({ query: date('1996') })
    expect(current().state.stage).toEqual({
      kind: 'error',
      message: 'No shows found for Grateful Dead in 1996.'
    })
  })

  it('shows an error from listing shows', async () => {
    const { search, current } = setup()
    mock.api.setlist.findArtists.mockResolvedValueOnce(exact())
    mock.api.setlist.shows.mockRejectedValueOnce(new Error('setlist.fm is having problems'))
    await search({ query: date('1977') })
    expect(current().state.stage).toEqual({
      kind: 'error',
      message: 'setlist.fm is having problems'
    })
  })

  it('shows an error, or that nothing matched, after choosing a band', async () => {
    const { search, current } = setup()
    mock.api.setlist.findArtists.mockResolvedValueOnce({ candidates: [GENESIS] })
    await search({ name: 'genesis', query: date('1977') })
    mock.api.setlist.shows.mockRejectedValueOnce(new Error('offline'))
    await act(() => current().pickArtist(GENESIS, date('1977')))
    expect(current().state.stage).toEqual({ kind: 'error', message: 'offline' })
    mock.api.setlist.shows.mockResolvedValueOnce([])
    await act(() => current().pickArtist(GENESIS, date('1977')))
    expect(current().state.stage).toEqual({
      kind: 'error',
      message: 'No shows found for Genesis in 1977.'
    })
  })
})

describe('useShowSearch: opening a show', () => {
  /**
   * Lists two shows in May 1977, the first naming no artist.
   *
   * @returns The hook.
   */
  async function listed(): Promise<ReturnType<typeof setup>> {
    const s = setup()
    mock.api.setlist.findArtists.mockResolvedValueOnce(exact())
    mock.api.setlist.shows.mockResolvedValueOnce([
      show('a', '1977-05-08', { artist: '' }),
      show('b', '1977-05-09')
    ])
    await s.search({ query: date('1977-05') })
    return s
  }

  it('opens the chosen show with the band’s name when it names none, and hides the list', async () => {
    const { current, onOpen } = await listed()
    mock.api.setlist.open.mockResolvedValueOnce(result)
    await act(() => current().open(show('a', '1977-05-08', { artist: '' }), GD))
    expect(mock.api.setlist.open).toHaveBeenCalledWith('a', 'Grateful Dead')
    expect(onOpen).toHaveBeenCalledWith(result)
    expect(current().state).toMatchObject({ openedId: 'a', openingId: undefined, collapsed: true })
  })

  it('says it’s opening a show, then why it couldn’t, keeping the list', async () => {
    const { current, onOpen } = await listed()
    const slow = deferred<LookupResult>()
    mock.api.setlist.open.mockReturnValueOnce(slow.promise)
    let opening!: Promise<void>
    act(() => void (opening = current().open(show('b', '1977-05-09'), GD)))
    expect(current().state.openingId).toBe('b')
    await act(async () => {
      slow.reject(new Error('setlist.fm has this show but no songs listed for it yet.'))
      await opening
    })
    expect(current().state).toMatchObject({
      openingId: undefined,
      openError: 'setlist.fm has this show but no songs listed for it yet.',
      collapsed: false
    })
    expect(onOpen).not.toHaveBeenCalled()
  })

  it('tells the app a new search started, every time, before anything is found', async () => {
    const { current, onSearch } = setup()
    const pending = deferred<ArtistSearch>()
    mock.api.setlist.findArtists.mockReturnValueOnce(pending.promise)
    let searching!: Promise<void>
    act(() => void (searching = current().search(request({ query: date('1977-05') }))))
    expect(onSearch).toHaveBeenCalledTimes(1)
    expect(current().state.stage).toEqual({ kind: 'searching' })
    await act(async () => {
      pending.resolve(exact())
      await searching
    })
    mock.api.setlist.findArtists.mockResolvedValueOnce(exact())
    await act(() => current().search(request()))
    expect(onSearch).toHaveBeenCalledTimes(2)
  })

  it('starts over on a new search: nothing open, the list showing', async () => {
    const { current, search } = await listed()
    mock.api.setlist.open.mockResolvedValueOnce(result)
    await act(() => current().open(show('a', '1977-05-08'), GD))
    mock.api.setlist.findArtists.mockResolvedValueOnce(exact())
    mock.api.setlist.shows.mockResolvedValueOnce([show('c', '1977-06-09'), show('d', '1977-06-10')])
    await search({ query: date('1977-06') })
    expect(current().state.openedId).toBeUndefined()
    expect(current().state.collapsed).toBe(false)
    expect(current().state.stage).toMatchObject({
      heading: '2 shows by Grateful Dead in June 1977'
    })
    expect(mock.api.setlist.open).toHaveBeenCalledTimes(1)
  })

  it('ignores more bands that arrive after a newer search', async () => {
    const { current, search } = setup()
    mock.api.setlist.findArtists.mockResolvedValueOnce({ candidates: [GENESIS], nextPage: 2 })
    await search({ name: 'genesis' })
    const slow = deferred<ArtistSearch>()
    mock.api.setlist.findArtists.mockReturnValueOnce(slow.promise)
    let more!: Promise<void>
    act(() => void (more = current().moreArtists()))
    mock.api.setlist.findArtists.mockResolvedValueOnce(exact())
    mock.api.setlist.shows.mockResolvedValueOnce([show('b', '1978-01-01'), show('c', '1978-01-02')])
    await search({ query: date('1978') })
    await act(async () => {
      slow.resolve({ candidates: [GENESIS_US] })
      await more
    })
    expect(current().state.stage).toMatchObject({ heading: '2 shows by Grateful Dead in 1978' })
  })

  it('doesn’t open a show that finishes loading after a new search started', async () => {
    const { current, search, onOpen } = await listed()
    const slow = deferred<LookupResult>()
    mock.api.setlist.open.mockReturnValueOnce(slow.promise)
    let opening!: Promise<void>
    act(() => void (opening = current().open(show('a', '1977-05-08'), GD)))
    mock.api.setlist.findArtists.mockResolvedValueOnce(exact())
    mock.api.setlist.shows.mockResolvedValueOnce([show('c', '1977-06-09'), show('d', '1977-06-10')])
    await search({ query: date('1977-06') })
    await act(async () => {
      slow.resolve(result)
      await opening
    })
    expect(onOpen).not.toHaveBeenCalled()
    expect(current().state.openedId).toBeUndefined()
  })
})

describe('useShowSearch: where to search', () => {
  it('searches etree alone when chosen, opening the only show found', async () => {
    const { search, onOpen } = setup({ hasKey: false })
    mock.api.etree.findArtists.mockResolvedValueOnce(exact(ETREE_GD))
    mock.api.etree.shows.mockResolvedValueOnce([etreeShow('etree-1', '1977-05-08')])
    mock.api.etree.open.mockResolvedValueOnce(result)
    await search({ choice: 'etree', query: date('1977-05-08') })
    expect(mock.api.etree.shows).toHaveBeenCalledWith('2', { date: '1977-05-08' })
    expect(mock.api.etree.open).toHaveBeenCalledWith('etree-1', 'Grateful Dead')
    expect(onOpen).toHaveBeenCalledWith(result)
    expect(mock.api.setlist.findArtists).not.toHaveBeenCalled()
  })

  it('searches both with a key, listing the shows together by date', async () => {
    const { search, current } = setup()
    mock.api.etree.findArtists.mockResolvedValueOnce(exact(ETREE_GD))
    mock.api.setlist.findArtists.mockResolvedValueOnce(exact())
    mock.api.etree.shows.mockResolvedValueOnce([etreeShow('etree-1', '1977-05-09')])
    mock.api.setlist.shows.mockResolvedValueOnce([show('a', '1977-05-08')])
    await search({ choice: 'both', query: date('1977-05') })
    const { stage } = current().state
    expect(stage).toMatchObject({ heading: '2 shows by Grateful Dead in May 1977' })
    expect(stage.kind === 'list' && stage.shows.map((s) => s.id)).toEqual(['a', 'etree-1'])
  })

  it('searches etree alone for “both” without a key', async () => {
    const { search } = setup({ hasKey: false })
    mock.api.etree.findArtists.mockResolvedValueOnce(exact(ETREE_GD))
    await search({ choice: 'both' })
    expect(mock.api.etree.findArtists).toHaveBeenCalled()
    expect(mock.api.setlist.findArtists).not.toHaveBeenCalled()
  })

  it('carries on with the source that answered when the other fails', async () => {
    const { search, current } = setup()
    mock.api.etree.findArtists.mockRejectedValueOnce(new Error('etree is down'))
    mock.api.setlist.findArtists.mockResolvedValueOnce(exact())
    mock.api.setlist.shows.mockResolvedValueOnce([show('a', '1977-05-08'), show('b', '1977-05-09')])
    await search({ choice: 'both', query: date('1977-05') })
    expect(current().state.stage).toMatchObject({ kind: 'list', shows: [{ id: 'a' }, { id: 'b' }] })

    mock.api.etree.findArtists.mockResolvedValueOnce(exact(ETREE_GD))
    mock.api.setlist.findArtists.mockResolvedValueOnce(exact())
    mock.api.etree.shows.mockRejectedValueOnce(new Error('etree is down'))
    mock.api.setlist.shows.mockResolvedValueOnce([show('c', '1977-05-10'), show('d', '1977-05-11')])
    await search({ choice: 'both', query: date('1977-05') })
    expect(current().state.stage).toMatchObject({ kind: 'list', shows: [{ id: 'c' }, { id: 'd' }] })
  })

  it('shows the first error when every source fails', async () => {
    const { search, current } = setup()
    mock.api.etree.findArtists.mockRejectedValueOnce(new Error('etree is down'))
    mock.api.setlist.findArtists.mockRejectedValueOnce(new Error('setlist.fm is down'))
    await search({ choice: 'both' })
    expect(current().state.stage).toEqual({ kind: 'error', message: 'etree is down' })

    mock.api.etree.findArtists.mockResolvedValueOnce(exact(ETREE_GD))
    mock.api.setlist.findArtists.mockResolvedValueOnce(exact())
    mock.api.etree.shows.mockRejectedValueOnce(new Error('etree shows failed'))
    mock.api.setlist.shows.mockRejectedValueOnce(new Error('setlist.fm shows failed'))
    await search({ choice: 'both', query: date('1977') })
    expect(current().state.stage).toEqual({ kind: 'error', message: 'etree shows failed' })
  })

  it('lists bands from both sources, with no more bands to load', async () => {
    const { search, current } = setup()
    const etreeGenesis = { mbid: '7', name: 'Genesis', source: 'etree' as const }
    mock.api.etree.findArtists.mockResolvedValueOnce({ candidates: [etreeGenesis] })
    mock.api.setlist.findArtists.mockResolvedValueOnce({ candidates: [GENESIS], nextPage: 2 })
    await search({ choice: 'both', name: 'Genesis' })
    // More bands come from setlist.fm alone, so not when searching both.
    expect(current().state.stage).toMatchObject({
      candidates: [etreeGenesis, GENESIS],
      nextPage: undefined
    })
  })
})

describe('useShowSearch: the exact recording', () => {
  it('opens it by hand, saying so while it loads and once it’s open', async () => {
    const { current, onOpen, onSearch } = setup({ shnid: 2453 })
    const pending = deferred<LookupResult>()
    mock.api.etree.openSource.mockReturnValueOnce(pending.promise)
    let looking!: Promise<void>
    act(() => void (looking = current().lookUpExact('Grateful Dead')))
    expect(onSearch).toHaveBeenCalled()
    expect(current().state.stage).toEqual({
      kind: 'searching',
      label: 'Opening shnid 2453 on etree…'
    })
    await act(async () => {
      pending.resolve(recording)
      await looking
    })
    expect(mock.api.etree.openSource).toHaveBeenCalledWith(2453, 'Grateful Dead')
    expect(onOpen).toHaveBeenCalledWith(recording)
    expect(current().exact).toEqual({ id: 'etree-2613', shnid: 2453 })
    expect(current().state).toMatchObject({
      openedId: 'etree-2613',
      exactNote: 'Opened shnid 2453 from etree: Grateful Dead · 1977-05-08.'
    })
  })

  it('says why it couldn’t be opened by hand', async () => {
    const { current, onOpen } = setup({ shnid: 77 })
    mock.api.etree.openSource.mockRejectedValueOnce(
      new Error('etreedb.org has no recording with shnid 77.')
    )
    await act(() => current().lookUpExact('Grateful Dead'))
    expect(current().state.stage).toEqual({
      kind: 'error',
      message: 'etreedb.org has no recording with shnid 77.'
    })
    expect(onOpen).not.toHaveBeenCalled()
  })

  it('opens it first when searching, dropping a band list found alongside', async () => {
    const { search, current, onOpen } = setup({ shnid: 2453 })
    mock.api.etree.openSource.mockResolvedValueOnce(recording)
    mock.api.setlist.findArtists.mockResolvedValueOnce({ candidates: [GENESIS] })
    await search()
    expect(onOpen).toHaveBeenCalledWith(recording)
    // There's no show list to go back to.
    expect(current().state.stage).toEqual({ kind: 'idle' })
  })

  it('lists the band’s shows too, opening none, and opens its show as that recording', async () => {
    const { search, current, onOpen } = setup({ shnid: 2453 })
    mock.api.etree.openSource.mockResolvedValueOnce(recording)
    mock.api.etree.findArtists.mockResolvedValueOnce(exact(ETREE_GD))
    mock.api.etree.shows.mockResolvedValueOnce([etreeShow('etree-2613', '1990-06-05')])
    await search({ choice: 'etree', query: date('1990-06') })
    expect(onOpen).toHaveBeenCalledTimes(1)
    expect(mock.api.etree.open).not.toHaveBeenCalled()
    expect(current().state).toMatchObject({ stage: { kind: 'list' }, collapsed: true })
    mock.api.etree.open.mockResolvedValueOnce(recording)
    await act(() => current().open(etreeShow('etree-2613', '1990-06-05'), ETREE_GD))
    expect(mock.api.etree.open).toHaveBeenCalledWith('etree-2613', 'Grateful Dead', 2453)
  })

  it('opens it with no band typed', async () => {
    const { search, onOpen } = setup({ shnid: 2453 })
    mock.api.etree.openSource.mockResolvedValueOnce(recording)
    await search({ name: '' })
    expect(onOpen).toHaveBeenCalledWith(recording)
    expect(mock.api.setlist.findArtists).not.toHaveBeenCalled()
  })

  it('searches by band and date when it isn’t found', async () => {
    const { search, current } = setup({ shnid: 99 })
    mock.api.etree.openSource.mockRejectedValueOnce(new Error('not there'))
    mock.api.setlist.findArtists.mockResolvedValueOnce(exact())
    mock.api.setlist.shows.mockResolvedValueOnce([show('a', '1977-05-08'), show('b', '1977-05-09')])
    await search({ query: date('1977-05') })
    expect(current().state.stage).toMatchObject({ kind: 'list' })
  })

  it('needs a band to go on when it isn’t found', async () => {
    const { search, current } = setup({ shnid: 99 })
    mock.api.etree.openSource.mockRejectedValueOnce(
      new Error('etreedb.org has no recording with shnid 99.')
    )
    await search({ name: '' })
    expect(current().state.stage).toEqual({
      kind: 'error',
      message: 'etreedb.org has no recording with shnid 99. Type a band to search by date.'
    })
    expect(mock.api.setlist.findArtists).not.toHaveBeenCalled()
  })

  it('isn’t looked for when that option is off, but a listed etree show opens with it', async () => {
    const { search } = setup({ shnid: 2453 })
    mock.api.etree.findArtists.mockResolvedValueOnce(exact(ETREE_GD))
    mock.api.etree.shows.mockResolvedValueOnce([etreeShow('etree-1009', '1977-05-08')])
    mock.api.etree.open.mockResolvedValueOnce(recording)
    await search({ choice: 'etree', exactFirst: false, query: date('1977-05-08') })
    expect(mock.api.etree.openSource).not.toHaveBeenCalled()
    expect(mock.api.etree.open).toHaveBeenCalledWith('etree-1009', 'Grateful Dead', 2453)
  })
})

describe('useShowSearch: searching the other source', () => {
  it('searches etree when setlist.fm finds no shows, and says so', async () => {
    const { search, current } = setup()
    mock.api.setlist.findArtists.mockResolvedValueOnce(exact())
    mock.api.setlist.shows.mockResolvedValueOnce([])
    mock.api.etree.findArtists.mockResolvedValueOnce(exact(ETREE_GD))
    mock.api.etree.shows.mockResolvedValueOnce([
      etreeShow('etree-1', '1977-05-08'),
      etreeShow('etree-2', '1977-05-09')
    ])
    await search({ fallback: true, query: date('1977-05') })
    expect(current().state.fallbackNote).toBe(
      'setlist.fm: No shows found for Grateful Dead in May 1977. Searched etree instead.'
    )
    expect(current().state.stage).toMatchObject({ kind: 'list' })
  })

  it('searches setlist.fm when etree fails or finds no band, and shows the last reason', async () => {
    const { search, current } = setup()
    mock.api.etree.findArtists.mockRejectedValueOnce(new Error('etree is down'))
    mock.api.setlist.findArtists.mockResolvedValueOnce({ candidates: [] })
    await search({ choice: 'etree', fallback: true, name: 'zz' })
    expect(current().state.fallbackNote).toBe('etree: etree is down Searched setlist.fm instead.')
    expect(current().state.stage).toEqual({ kind: 'error', message: 'No band called “zz” found.' })

    mock.api.etree.findArtists.mockResolvedValueOnce({ candidates: [] })
    mock.api.setlist.findArtists.mockRejectedValueOnce(new Error('setlist.fm is down'))
    await search({ choice: 'etree', fallback: true, name: 'zz' })
    expect(current().state.stage).toEqual({ kind: 'error', message: 'setlist.fm is down' })
  })

  it('doesn’t search setlist.fm without a key', async () => {
    const { search, current } = setup({ hasKey: false })
    mock.api.etree.findArtists.mockResolvedValueOnce({ candidates: [] })
    await search({ choice: 'etree', fallback: true, name: 'zz' })
    expect(mock.api.setlist.findArtists).not.toHaveBeenCalled()
    expect(current().state.stage).toEqual({ kind: 'error', message: 'No band called “zz” found.' })
  })

  it('stays on the chosen source when the option is off, or both are searched', async () => {
    const { search } = setup()
    mock.api.setlist.findArtists.mockResolvedValueOnce({ candidates: [] })
    await search({ name: 'zz' })
    expect(mock.api.etree.findArtists).not.toHaveBeenCalled()
    mock.api.etree.findArtists.mockResolvedValueOnce({ candidates: [] })
    mock.api.setlist.findArtists.mockResolvedValueOnce({ candidates: [] })
    await search({ choice: 'both', fallback: true, name: 'zz' })
    expect(mock.api.etree.findArtists).toHaveBeenCalledTimes(1)
    expect(mock.api.setlist.findArtists).toHaveBeenCalledTimes(2)
  })
})
