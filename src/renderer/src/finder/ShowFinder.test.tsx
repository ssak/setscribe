// @vitest-environment jsdom
import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ArtistSearch, LookupResult, ShowSummary } from '../../../shared/types'
import { ShowFinder } from './ShowFinder'
import { deferred, mockApi } from '../test-utils/api-mock'

const GD = { mbid: '6faa7ca7-0d99-4a5e-bfa6-1fd5037520c6', name: 'Grateful Dead' }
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

let mock: ReturnType<typeof mockApi>
beforeEach(() => {
  mock = mockApi()
  mock.api.setlist.yearRange.mockResolvedValue(null)
  // These tests search setlist.fm; etree and "both" have their own below.
  localStorage.clear()
  localStorage.setItem('setscribe.search', JSON.stringify('setlistfm'))
  // Searching the other source when nothing is found has its own tests below.
  localStorage.setItem('setscribe.search.fallback', 'false')
})

function setup(): {
  onOpen: ReturnType<typeof vi.fn>
  onSearch: ReturnType<typeof vi.fn>
  user: ReturnType<typeof userEvent.setup>
} {
  const onOpen = vi.fn()
  const onSearch = vi.fn()
  render(<ShowFinder onOpen={onOpen} onSearch={onSearch} />)
  return { onOpen, onSearch, user: userEvent.setup() }
}

async function find(
  user: ReturnType<typeof userEvent.setup>,
  { band, date }: { band?: string; date?: string }
): Promise<void> {
  // The band box starts empty; most tests search for the Grateful Dead.
  const box = screen.getByLabelText('Band')
  const name = band ?? ((box as HTMLInputElement).value || 'Grateful Dead')
  await user.clear(box)
  if (name) await user.type(box, name)
  if (date !== undefined) {
    await user.clear(screen.getByLabelText('Date (optional)'))
    if (date) await user.type(screen.getByLabelText('Date (optional)'), date)
  }
  await user.click(screen.getByRole('button', { name: 'Find shows' }))
}

const exact = (artist = GD): ArtistSearch => ({ exact: artist, candidates: [] })

describe('ShowFinder: the date box', () => {
  it('uses yyyy-mm-dd and explains the partial forms', () => {
    setup()
    expect(screen.getByLabelText('Date (optional)')).toHaveAttribute('placeholder', 'yyyy-mm-dd')
    expect(
      screen.getByText(/give a year \(1977\), a month \(1977-05\) or a date \(1977-05-08\)/)
    ).toBeInTheDocument()
  })

  it.each(['77', '1977-13', '1977-02-30', '05/08/1977'])(
    'refuses %j and says what it expects',
    async (text) => {
      const { user } = setup()
      await user.type(screen.getByLabelText('Date (optional)'), text)
      expect(screen.getByLabelText('Date (optional)')).toHaveAttribute('aria-invalid', 'true')
      expect(
        screen.getByText('Use yyyy, yyyy-mm or yyyy-mm-dd, e.g. 1977, 1977-05 or 1977-05-08.')
      ).toHaveClass('error')
      expect(screen.getByRole('button', { name: 'Find shows' })).toBeDisabled()
    }
  )
})

describe('ShowFinder: choosing the band', () => {
  it('starts with no band, and can’t search until one is typed', async () => {
    const { user } = setup()
    expect(screen.getByLabelText('Band')).toHaveValue('')
    expect(screen.getByRole('button', { name: 'Find shows' })).toBeDisabled()
    await user.type(screen.getByLabelText('Band'), '   ')
    expect(screen.getByRole('button', { name: 'Find shows' })).toBeDisabled()
    // Enter in the box doesn't search either.
    await user.type(screen.getByLabelText('Band'), '{Enter}')
    expect(mock.api.setlist.findArtists).not.toHaveBeenCalled()

    mock.api.setlist.findArtists.mockResolvedValueOnce(exact())
    await find(user, { band: 'Grateful Dead' })
    expect(mock.api.setlist.findArtists).toHaveBeenCalledWith('Grateful Dead')
  })

  it('asks which band was meant, with each band’s description, and continues with the choice', async () => {
    const { user } = setup()
    mock.api.setlist.findArtists.mockResolvedValueOnce({ candidates: [GENESIS, GENESIS_US] })
    await find(user, { band: 'genesis', date: '1977' })
    const picker = screen.getByRole('heading', { name: 'Which band did you mean?' }).parentElement!
    expect(
      within(picker)
        .getAllByRole('listitem')
        .map((li) => li.textContent)
    ).toEqual(['Genesis English rock band', 'Genesis obscure American progressive rock band'])
    mock.api.setlist.shows.mockResolvedValueOnce([show('g1', '1977-01-01', { artist: 'Genesis' })])
    await user.click(within(picker).getAllByRole('button', { name: 'Genesis' })[1])
    expect(mock.api.setlist.shows).toHaveBeenCalledWith(GENESIS_US.mbid, { year: 1977 })
    expect(await screen.findByText('1 show by Genesis in 1977')).toBeInTheDocument()
  })

  it('loads more bands on request, without repeats', async () => {
    const { user } = setup()
    mock.api.setlist.findArtists.mockResolvedValueOnce({ candidates: [GENESIS], nextPage: 3 })
    await find(user, { band: 'genesis' })
    mock.api.setlist.findArtists.mockResolvedValueOnce({ candidates: [GENESIS, GENESIS_US] })
    await user.click(screen.getByRole('button', { name: 'More bands…' }))
    expect(mock.api.setlist.findArtists).toHaveBeenLastCalledWith('genesis', 3)
    expect(screen.getAllByRole('button', { name: 'Genesis' })).toHaveLength(2)
    expect(screen.queryByRole('button', { name: 'More bands…' })).not.toBeInTheDocument()
  })

  it('shows an error from loading more bands', async () => {
    const { user } = setup()
    mock.api.setlist.findArtists.mockResolvedValueOnce({ candidates: [GENESIS], nextPage: 2 })
    await find(user, { band: 'genesis' })
    mock.api.setlist.findArtists.mockRejectedValueOnce(new Error('offline'))
    await user.click(screen.getByRole('button', { name: 'More bands…' }))
    expect(screen.getByRole('alert')).toHaveTextContent('offline')
  })

  it('shows an error when no band matches', async () => {
    const { user } = setup()
    mock.api.setlist.findArtists.mockRejectedValueOnce(
      new Error('No band found on setlist.fm matching "zz".')
    )
    await find(user, { band: 'zz' })
    expect(screen.getByRole('alert')).toHaveTextContent(
      'No band found on setlist.fm matching "zz".'
    )
  })

  it('disables the search while it runs', async () => {
    const { user } = setup()
    const pending = deferred<ArtistSearch>()
    mock.api.setlist.findArtists.mockReturnValueOnce(pending.promise)
    await find(user, {})
    expect(screen.getByRole('button', { name: 'Searching…' })).toBeDisabled()
    await act(async () => pending.resolve(exact()))
  })
})

describe('ShowFinder: dates', () => {
  it('with no date, browses the band’s years', async () => {
    const { user } = setup()
    mock.api.setlist.findArtists.mockResolvedValueOnce(exact())
    mock.api.setlist.yearRange.mockResolvedValueOnce({ first: 1977, last: 1977 })
    mock.api.setlist.countYear.mockResolvedValueOnce(60)
    await find(user, {})
    expect(await screen.findByRole('button', { name: /1977.*60 shows/ })).toBeInTheDocument()
    expect(mock.api.setlist.yearRange).toHaveBeenCalledWith(GD.mbid)
  })

  it('with a year, lists that year’s shows', async () => {
    const { user } = setup()
    mock.api.setlist.findArtists.mockResolvedValueOnce(exact())
    mock.api.setlist.shows.mockResolvedValueOnce([show('a', '1977-02-26'), show('b', '1977-12-31')])
    await find(user, { date: '1977' })
    expect(mock.api.setlist.shows).toHaveBeenCalledWith(GD.mbid, { year: 1977 })
    expect(
      screen.getByRole('heading', { name: '2 shows by Grateful Dead in 1977' })
    ).toBeInTheDocument()
  })

  it('with a year and month, lists that month’s shows', async () => {
    const { user } = setup()
    mock.api.setlist.findArtists.mockResolvedValueOnce(exact())
    mock.api.setlist.shows.mockResolvedValueOnce([show('a', '1977-05-08'), show('b', '1977-05-09')])
    await find(user, { date: '1977-5' })
    expect(mock.api.setlist.shows).toHaveBeenCalledWith(GD.mbid, { year: 1977, month: 5 })
    expect(
      screen.getByRole('heading', { name: '2 shows by Grateful Dead in May 1977' })
    ).toBeInTheDocument()
  })

  it('opens the only show found straight away, keeping the list behind "Choose another show"', async () => {
    const { user, onOpen } = setup()
    mock.api.setlist.findArtists.mockResolvedValueOnce(exact())
    mock.api.setlist.shows.mockResolvedValueOnce([show('a', '1977-05-08')])
    mock.api.setlist.open.mockResolvedValueOnce(result)
    await find(user, { date: '1977-05-08' })
    expect(mock.api.setlist.shows).toHaveBeenCalledWith(GD.mbid, { date: '1977-05-08' })
    expect(mock.api.setlist.open).toHaveBeenCalledWith('a', 'Grateful Dead')
    expect(onOpen).toHaveBeenCalledWith(result)

    await user.click(screen.getByRole('button', { name: 'Choose another show' }))
    expect(
      screen.getByRole('heading', { name: '1 show by Grateful Dead on 1977-05-08' })
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Open 1977-05-08 Venue a' })).toHaveTextContent(
      'Opened'
    )
  })

  it('shows the list with an error when the only show found can’t be opened', async () => {
    const { user, onOpen } = setup()
    mock.api.setlist.findArtists.mockResolvedValueOnce(exact())
    mock.api.setlist.shows.mockResolvedValueOnce([show('a', '1977-05-08')])
    mock.api.setlist.open.mockRejectedValueOnce(new Error('offline'))
    await find(user, { date: '1977-05-08' })
    expect(screen.getByRole('alert')).toHaveTextContent('offline')
    expect(onOpen).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Open 1977-05-08 Venue a' })).toBeVisible()
  })

  it('with a date that has two shows, lets the user choose', async () => {
    const { user, onOpen } = setup()
    mock.api.setlist.findArtists.mockResolvedValueOnce(exact())
    mock.api.setlist.shows.mockResolvedValueOnce([
      show('early', '1970-01-18'),
      show('late', '1970-01-18')
    ])
    await find(user, { date: '1970-01-18' })
    expect(
      screen.getByRole('heading', { name: '2 shows by Grateful Dead on 1970-01-18' })
    ).toBeInTheDocument()
    expect(onOpen).not.toHaveBeenCalled()
  })

  it('says when nothing matches the date', async () => {
    const { user } = setup()
    mock.api.setlist.findArtists.mockResolvedValueOnce(exact())
    mock.api.setlist.shows.mockResolvedValueOnce([])
    await find(user, { date: '1996' })
    expect(screen.getByRole('alert')).toHaveTextContent('No shows found for Grateful Dead in 1996.')
  })

  it('shows an error from listing shows', async () => {
    const { user } = setup()
    mock.api.setlist.findArtists.mockResolvedValueOnce(exact())
    mock.api.setlist.shows.mockRejectedValueOnce(new Error('setlist.fm is having problems'))
    await find(user, { date: '1977' })
    expect(screen.getByRole('alert')).toHaveTextContent('setlist.fm is having problems')
  })

  it('shows an error from listing shows after choosing a band', async () => {
    const { user } = setup()
    mock.api.setlist.findArtists.mockResolvedValueOnce({ candidates: [GENESIS] })
    await find(user, { band: 'genesis', date: '1977' })
    mock.api.setlist.shows.mockRejectedValueOnce(new Error('offline'))
    await user.click(screen.getByRole('button', { name: 'Genesis' }))
    expect(screen.getByRole('alert')).toHaveTextContent('offline')
  })
})

describe('ShowFinder: opening a show', () => {
  async function listed(): Promise<{
    user: ReturnType<typeof userEvent.setup>
    onOpen: ReturnType<typeof vi.fn>
  }> {
    const s = setup()
    mock.api.setlist.findArtists.mockResolvedValueOnce(exact())
    mock.api.setlist.shows.mockResolvedValueOnce([
      show('a', '1977-05-08', { artist: '' }),
      show('b', '1977-05-09')
    ])
    await find(s.user, { date: '1977-05' })
    return s
  }

  it('opens the chosen show and hides the list until asked for again', async () => {
    const { user, onOpen } = await listed()
    mock.api.setlist.open.mockResolvedValueOnce(result)
    await user.click(screen.getByRole('button', { name: 'Open 1977-05-08 Venue a' }))
    expect(mock.api.setlist.open).toHaveBeenCalledWith('a', 'Grateful Dead')
    expect(onOpen).toHaveBeenCalledWith(result)
    expect(
      screen.getByText('2 shows by Grateful Dead in May 1977').closest('[hidden]')
    ).not.toBeNull()

    await user.click(screen.getByRole('button', { name: 'Choose another show' }))
    expect(screen.getByText('2 shows by Grateful Dead in May 1977').closest('[hidden]')).toBeNull()
    expect(screen.getByRole('button', { name: 'Open 1977-05-08 Venue a' })).toHaveTextContent(
      'Opened'
    )
  })

  it('shows an error when a show can’t be opened, keeping the list', async () => {
    const { user, onOpen } = await listed()
    mock.api.setlist.open.mockRejectedValueOnce(
      new Error('setlist.fm has this show but no songs listed for it yet.')
    )
    await user.click(screen.getByRole('button', { name: 'Open 1977-05-09 Venue b' }))
    expect(screen.getByRole('alert')).toHaveTextContent('no songs listed')
    expect(onOpen).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Open 1977-05-09 Venue b' })).toBeEnabled()
  })

  it('opens a show from the year browser', async () => {
    const { user, onOpen } = setup()
    mock.api.setlist.findArtists.mockResolvedValueOnce(exact())
    mock.api.setlist.yearRange.mockResolvedValueOnce({ first: 1977, last: 1977 })
    mock.api.setlist.countYear.mockResolvedValueOnce(1)
    await find(user, {})
    mock.api.setlist.shows.mockResolvedValueOnce([show('a', '1977-05-08')])
    await user.click(await screen.findByRole('button', { name: /1977/ }))
    mock.api.setlist.open.mockResolvedValueOnce(result)
    await user.click(await screen.findByRole('button', { name: 'Open 1977-05-08 Venue a' }))
    expect(onOpen).toHaveBeenCalledWith(result)
  })

  it('tells the app a new search started, every time, before anything is found', async () => {
    const { user, onSearch } = setup()
    const pending = deferred<ArtistSearch>()
    mock.api.setlist.findArtists.mockReturnValueOnce(pending.promise)
    await find(user, { date: '1977-05' })
    expect(onSearch).toHaveBeenCalledTimes(1)
    await act(async () => pending.resolve(exact()))
    mock.api.setlist.findArtists.mockResolvedValueOnce(exact())
    mock.api.setlist.shows.mockResolvedValueOnce([show('b', '1977-06-09')])
    await find(user, { date: '1977-06' })
    expect(onSearch).toHaveBeenCalledTimes(2)
  })

  it('doesn’t carry the opened show over to a new search with several matches', async () => {
    const { user, onOpen } = await listed()
    mock.api.setlist.open.mockResolvedValueOnce(result)
    await user.click(screen.getByRole('button', { name: 'Open 1977-05-08 Venue a' }))
    expect(onOpen).toHaveBeenCalledTimes(1)

    mock.api.setlist.findArtists.mockResolvedValueOnce(exact())
    mock.api.setlist.shows.mockResolvedValueOnce([show('b', '1977-06-09'), show('c', '1977-06-10')])
    await find(user, { date: '1977-06' })
    expect(
      screen.getByRole('heading', { name: '2 shows by Grateful Dead in June 1977' })
    ).toBeInTheDocument()
    expect(mock.api.setlist.open).toHaveBeenCalledTimes(1)
    expect(onOpen).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('button', { name: 'Open 1977-06-09 Venue b' })).toHaveTextContent(
      'Open'
    )
  })

  it('ignores an older search’s results that arrive after a newer search', async () => {
    // "More bands…" is still loading when the user starts a new search.
    const { user } = setup()
    mock.api.setlist.findArtists.mockResolvedValueOnce({ candidates: [GENESIS], nextPage: 2 })
    await find(user, { band: 'genesis' })
    const slow = deferred<ArtistSearch>()
    mock.api.setlist.findArtists.mockReturnValueOnce(slow.promise)
    await user.click(screen.getByRole('button', { name: 'More bands…' }))
    mock.api.setlist.findArtists.mockResolvedValueOnce(exact())
    mock.api.setlist.shows.mockResolvedValueOnce([show('b', '1978-01-01'), show('c', '1978-01-02')])
    await find(user, { band: 'Grateful Dead', date: '1978' })
    expect(
      await screen.findByRole('heading', { name: '2 shows by Grateful Dead in 1978' })
    ).toBeInTheDocument()
    await act(async () => slow.resolve({ candidates: [GENESIS_US] }))
    expect(
      screen.getByRole('heading', { name: '2 shows by Grateful Dead in 1978' })
    ).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Genesis' })).not.toBeInTheDocument()
  })

  it('doesn’t open a show that finishes loading after a new search started', async () => {
    const { user, onOpen } = setup()
    mock.api.setlist.findArtists.mockResolvedValue(exact())
    mock.api.setlist.shows.mockResolvedValueOnce([show('a', '1977-05-08'), show('x', '1977-05-09')])
    await find(user, { date: '1977-05' })
    const slow = deferred<LookupResult>()
    mock.api.setlist.open.mockReturnValueOnce(slow.promise)
    await user.click(screen.getByRole('button', { name: 'Open 1977-05-08 Venue a' }))
    mock.api.setlist.shows.mockResolvedValueOnce([show('b', '1977-06-09'), show('y', '1977-06-10')])
    await find(user, { date: '1977-06' })
    await act(async () => slow.resolve(result))
    expect(onOpen).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Open 1977-06-09 Venue b' })).toHaveTextContent(
      'Open'
    )
  })

  it('starts over on a new search', async () => {
    const { user } = await listed()
    mock.api.setlist.open.mockResolvedValueOnce(result)
    await user.click(screen.getByRole('button', { name: 'Open 1977-05-08 Venue a' }))
    mock.api.setlist.findArtists.mockResolvedValueOnce(exact())
    mock.api.setlist.shows.mockResolvedValueOnce([show('c', '1978-01-01'), show('d', '1978-01-02')])
    await find(user, { date: '1978' })
    expect(screen.queryByRole('button', { name: 'Choose another show' })).not.toBeInTheDocument()
    expect(
      screen.getByRole('heading', { name: '2 shows by Grateful Dead in 1978' }).closest('[hidden]')
    ).toBeNull()
  })
})

describe('ShowFinder: starting values', () => {
  it('starts with the given band and date, and a note on where they came from', () => {
    render(
      <ShowFinder
        onOpen={vi.fn()}
        onSearch={vi.fn()}
        initial={{ band: 'Phish', date: '1997-11' }}
        note="Filled in from your folder: the date from its name."
      />
    )
    expect(screen.getByLabelText('Band')).toHaveValue('Phish')
    expect(screen.getByLabelText('Date (optional)')).toHaveValue('1997-11')
    expect(
      screen.getByText('Filled in from your folder: the date from its name.')
    ).toBeInTheDocument()
    expect(mock.api.setlist.findArtists).not.toHaveBeenCalled()
  })

  it('leaves the band empty when only a date is given', () => {
    render(<ShowFinder onOpen={vi.fn()} onSearch={vi.fn()} initial={{ date: '1985' }} />)
    expect(screen.getByLabelText('Band')).toHaveValue('')
    expect(screen.getByLabelText('Date (optional)')).toHaveValue('1985')
  })

  it('doesn’t search until Find shows is clicked, even with values filled in', async () => {
    const user = userEvent.setup()
    mock.api.setlist.findArtists.mockResolvedValueOnce({ exact: GD, candidates: [] })
    mock.api.setlist.shows.mockResolvedValueOnce([show('a', '1985-09-03'), show('b', '1985-09-03')])
    const onSearch = vi.fn()
    render(
      <ShowFinder
        onOpen={vi.fn()}
        onSearch={onSearch}
        initial={{ band: 'Grateful Dead', date: '1985-09-03' }}
      />
    )
    await act(async () => {})
    expect(mock.api.setlist.findArtists).not.toHaveBeenCalled()
    expect(onSearch).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'Find shows' }))
    expect(await screen.findAllByRole('button', { name: /^Open / })).toHaveLength(2)
    expect(mock.api.setlist.shows).toHaveBeenCalledWith(GD.mbid, { date: '1985-09-03' })
  })
})

describe('ShowFinder: where to search', () => {
  const ETREE_GD = { mbid: '2', name: 'Grateful Dead', source: 'etree' as const }
  const etreeShow = (date: string): ShowSummary => ({
    ...show(`etree-${date}`, date),
    source: 'etree'
  })

  /**
   * Renders the finder with no remembered choice.
   *
   * @param hasKey - Whether there's a setlist.fm key.
   * @returns The callbacks and a user.
   */
  function fresh(hasKey: boolean): {
    onOpen: ReturnType<typeof vi.fn>
    user: ReturnType<typeof userEvent.setup>
  } {
    localStorage.clear()
    const onOpen = vi.fn()
    render(<ShowFinder onOpen={onOpen} hasKey={hasKey} />)
    return { onOpen, user: userEvent.setup() }
  }

  it('searches etree without a setlist.fm key, opening the only show found', async () => {
    const { onOpen, user } = fresh(false)
    expect(screen.getByRole('radio', { name: 'etree' })).toBeChecked()
    mock.api.etree.findArtists.mockResolvedValueOnce({ exact: ETREE_GD, candidates: [] })
    mock.api.etree.shows.mockResolvedValueOnce([etreeShow('1977-05-08')])
    mock.api.etree.open.mockResolvedValueOnce(result)
    await find(user, { date: '1977-05-08' })
    expect(mock.api.etree.shows).toHaveBeenCalledWith('2', { date: '1977-05-08' })
    expect(mock.api.etree.open).toHaveBeenCalledWith('etree-1977-05-08', 'Grateful Dead')
    expect(onOpen).toHaveBeenCalledWith(result)
    expect(mock.api.setlist.findArtists).not.toHaveBeenCalled()
  })

  it('searches both with a key, listing the shows together, each saying where it’s from', async () => {
    const { user } = fresh(true)
    expect(screen.getByRole('radio', { name: 'Both' })).toBeChecked()
    mock.api.etree.findArtists.mockResolvedValueOnce({ exact: ETREE_GD, candidates: [] })
    mock.api.setlist.findArtists.mockResolvedValueOnce(exact())
    mock.api.etree.shows.mockResolvedValueOnce([etreeShow('1977-05-09')])
    mock.api.setlist.shows.mockResolvedValueOnce([show('a', '1977-05-08')])
    await find(user, { date: '1977-05' })
    expect(
      screen.getByRole('heading', { name: '2 shows by Grateful Dead in May 1977' })
    ).toBeInTheDocument()
    const rows = screen.getAllByRole('listitem')
    expect(rows[0]).toHaveTextContent('1977-05-08')
    expect(rows[0]).toHaveTextContent('setlist.fm')
    expect(rows[1]).toHaveTextContent('etree')
    mock.api.etree.open.mockResolvedValueOnce(result)
    await user.click(within(rows[1]).getByRole('button', { name: /^Open/ }))
    expect(mock.api.etree.open).toHaveBeenCalledWith('etree-1977-05-09', 'Grateful Dead')
  })

  it('searches etree alone for "both" without a key, and says so', async () => {
    const { user } = fresh(false)
    await user.click(screen.getByRole('radio', { name: 'Both' }))
    expect(
      screen.getByText('Without a setlist.fm API key, only etree is searched.')
    ).toBeInTheDocument()
    expect(localStorage.getItem('setscribe.search')).toBe('"both"')
    mock.api.etree.findArtists.mockResolvedValueOnce({ exact: ETREE_GD, candidates: [] })
    mock.api.etree.shows.mockResolvedValueOnce([])
    await find(user, { date: '1977' })
    expect(mock.api.setlist.findArtists).not.toHaveBeenCalled()
    expect(screen.getByRole('alert')).toHaveTextContent('No shows found for Grateful Dead in 1977.')
  })

  it('warns that setlist.fm alone needs a key', async () => {
    const { user } = fresh(false)
    await user.click(screen.getByRole('radio', { name: 'setlist.fm' }))
    expect(screen.getByText(/setlist.fm needs an API key/)).toBeInTheDocument()
  })

  it('carries on with the source that answered when the other fails', async () => {
    const { user } = fresh(true)
    mock.api.etree.findArtists.mockRejectedValueOnce(new Error('etree is down'))
    mock.api.setlist.findArtists.mockResolvedValueOnce(exact())
    mock.api.setlist.shows.mockResolvedValueOnce([show('a', '1977-05-08'), show('b', '1977-05-09')])
    await find(user, { date: '1977-05' })
    expect(screen.getAllByRole('listitem')).toHaveLength(2)
    // One source only: no labels.
    expect(screen.getAllByRole('listitem')[0]).not.toHaveTextContent('setlist.fm')

    mock.api.etree.findArtists.mockResolvedValueOnce({ exact: ETREE_GD, candidates: [] })
    mock.api.setlist.findArtists.mockResolvedValueOnce(exact())
    mock.api.etree.shows.mockRejectedValueOnce(new Error('etree is down'))
    mock.api.setlist.shows.mockResolvedValueOnce([show('c', '1977-05-10'), show('d', '1977-05-11')])
    await find(user, { date: '1977-05' })
    expect(screen.getAllByRole('listitem')).toHaveLength(2)
  })

  it('shows the first error when every source fails', async () => {
    const { user } = fresh(true)
    mock.api.etree.findArtists.mockRejectedValueOnce(new Error('etree is down'))
    mock.api.setlist.findArtists.mockRejectedValueOnce(new Error('setlist.fm is down'))
    await find(user, {})
    expect(screen.getByRole('alert')).toHaveTextContent('etree is down')

    mock.api.etree.findArtists.mockResolvedValueOnce({ exact: ETREE_GD, candidates: [] })
    mock.api.setlist.findArtists.mockResolvedValueOnce(exact())
    mock.api.etree.shows.mockRejectedValueOnce(new Error('etree shows failed'))
    mock.api.setlist.shows.mockRejectedValueOnce(new Error('setlist.fm shows failed'))
    await find(user, { date: '1977' })
    expect(screen.getByRole('alert')).toHaveTextContent('etree shows failed')
  })

  it('lists bands from both sources, each saying where it’s from', async () => {
    const { user } = fresh(true)
    mock.api.etree.findArtists.mockResolvedValueOnce({
      candidates: [{ mbid: '7', name: 'Genesis', source: 'etree' }]
    })
    mock.api.setlist.findArtists.mockResolvedValueOnce({ candidates: [GENESIS], nextPage: 2 })
    await find(user, { band: 'Genesis' })
    const items = within(screen.getByRole('list')).getAllByRole('listitem')
    expect(items[0]).toHaveTextContent('Genesis · etree')
    expect(items[1]).toHaveTextContent('Genesis English rock band · setlist.fm')
    // More bands come from setlist.fm alone, so not when searching both.
    expect(screen.queryByRole('button', { name: 'More bands…' })).toBeNull()
  })

  it('browses an etree band’s years, naming etree', async () => {
    const { user } = fresh(false)
    mock.api.etree.findArtists.mockResolvedValueOnce({ exact: ETREE_GD, candidates: [] })
    mock.api.etree.yearRange.mockResolvedValueOnce({ first: 1977, last: 1977 })
    mock.api.etree.countYear.mockResolvedValueOnce(3)
    await find(user, {})
    expect(await screen.findByText(/Grateful Dead on etree, 1977–1977/)).toBeInTheDocument()
    expect(mock.api.etree.countYear).toHaveBeenCalledWith('2', 1977)
  })

  it('says when etree has no shows for a band', async () => {
    const { user } = fresh(false)
    mock.api.etree.findArtists.mockResolvedValueOnce({ exact: ETREE_GD, candidates: [] })
    mock.api.etree.yearRange.mockResolvedValueOnce(null)
    await find(user, {})
    expect(await screen.findByText('etree has no shows for Grateful Dead.')).toBeInTheDocument()
  })
})

describe('ShowFinder: the exact recording', () => {
  const recording: LookupResult = { ...result, fromEtree: 2613, fromShnid: 2453 }

  /**
   * Renders the finder with what a folder suggested.
   *
   * @param props - The starting values.
   * @param props.band - The band.
   * @param props.shnid - The shnid.
   * @returns The callbacks and a user.
   */
  function withFolder({ band = 'Grateful Dead', shnid }: { band?: string; shnid?: number } = {}): {
    onOpen: ReturnType<typeof vi.fn>
    onSearch: ReturnType<typeof vi.fn>
    user: ReturnType<typeof userEvent.setup>
  } {
    const onOpen = vi.fn()
    const onSearch = vi.fn()
    render(<ShowFinder onOpen={onOpen} onSearch={onSearch} initial={{ band, shnid }} />)
    return { onOpen, onSearch, user: userEvent.setup() }
  }

  it('shows the folder’s shnid, not to be typed over, and looks it up only when asked', async () => {
    const { onOpen, onSearch, user } = withFolder({ shnid: 2453 })
    const row = screen.getByRole('group', { name: 'Exact recording' })
    expect(row).toHaveTextContent('Exact recording: shnid 2453, from the folder')
    expect(within(row).queryByRole('textbox')).toBeNull()
    await act(async () => {})
    expect(mock.api.etree.openSource).not.toHaveBeenCalled()
    const pending = deferred<LookupResult>()
    mock.api.etree.openSource.mockReturnValueOnce(pending.promise)
    await user.click(screen.getByRole('button', { name: 'Look up shnid' }))
    expect(screen.getByRole('status')).toHaveTextContent('Opening shnid 2453 on etree…')
    expect(screen.getByRole('button', { name: 'Look up shnid' })).toBeDisabled()
    await act(async () => pending.resolve(recording))
    expect(mock.api.etree.openSource).toHaveBeenCalledWith(2453, 'Grateful Dead')
    expect(onSearch).toHaveBeenCalled()
    expect(onOpen).toHaveBeenCalledWith(recording)
    expect(
      screen.getByText('Opened shnid 2453 from etree: Grateful Dead · 1977-05-08.')
    ).toBeInTheDocument()
  })

  it('has no exact-recording row when the folder gives no shnid', () => {
    withFolder()
    expect(screen.queryByRole('group', { name: 'Exact recording' })).toBeNull()
  })

  it('says why the recording couldn’t be opened', async () => {
    const { onOpen, user } = withFolder({ shnid: 77 })
    mock.api.etree.openSource.mockRejectedValueOnce(
      new Error('etreedb.org has no recording with shnid 77.')
    )
    await user.click(screen.getByRole('button', { name: 'Look up shnid' }))
    expect(screen.getByRole('alert')).toHaveTextContent(
      'etreedb.org has no recording with shnid 77.'
    )
    expect(onOpen).not.toHaveBeenCalled()
  })

  it('opens the recording first when searching', async () => {
    const { onOpen, user } = withFolder({ shnid: 2453 })
    mock.api.etree.openSource.mockResolvedValueOnce(recording)
    mock.api.setlist.findArtists.mockResolvedValueOnce({ candidates: [GENESIS] })
    await user.click(screen.getByRole('button', { name: 'Find shows' }))
    expect(mock.api.etree.openSource).toHaveBeenCalledWith(2453, 'Grateful Dead')
    expect(onOpen).toHaveBeenCalledWith(recording)
    // A band list found alongside isn't kept: there's no show list to go back to.
    expect(screen.queryByText('Which band did you mean?')).toBeNull()
  })

  it('lists the band’s shows too, with the recording’s show first and marked', async () => {
    localStorage.setItem('setscribe.search', JSON.stringify('etree'))
    const { onOpen, user } = withFolder({ shnid: 2453 })
    const etreeGd = { mbid: '2', name: 'Grateful Dead', source: 'etree' as const }
    mock.api.etree.openSource.mockResolvedValueOnce(recording)
    mock.api.etree.findArtists.mockResolvedValueOnce({ exact: etreeGd, candidates: [] })
    mock.api.etree.shows.mockResolvedValueOnce([
      { ...show('etree-1', '1990-06-04'), source: 'etree' },
      { ...show('etree-2613', '1990-06-05'), source: 'etree' }
    ])
    await find(user, { date: '1990-06' })
    // The recording opened; no show from the list did.
    expect(onOpen).toHaveBeenCalledTimes(1)
    expect(mock.api.etree.open).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'Choose another show' }))
    const rows = screen.getAllByRole('listitem')
    expect(rows[0]).toHaveTextContent('1990-06-05')
    expect(rows[0]).toHaveTextContent('Your recording · shnid 2453')
    expect(within(rows[0]).getByRole('button')).toHaveTextContent('Opened')
    expect(rows[1]).not.toHaveTextContent('Your recording')
    // Opening the recording’s show again opens that recording.
    mock.api.etree.open.mockResolvedValueOnce(recording)
    await user.click(within(rows[0]).getByRole('button'))
    expect(mock.api.etree.open).toHaveBeenCalledWith('etree-2613', 'Grateful Dead', 2453)
  })

  it('puts the recording’s show first in the band’s years too', async () => {
    localStorage.setItem('setscribe.search', JSON.stringify('etree'))
    const { user } = withFolder({ shnid: 2453 })
    const etreeGd = { mbid: '2', name: 'Grateful Dead', source: 'etree' as const }
    mock.api.etree.openSource.mockResolvedValueOnce(recording)
    mock.api.etree.findArtists.mockResolvedValueOnce({ exact: etreeGd, candidates: [] })
    mock.api.etree.yearRange.mockResolvedValueOnce({ first: 1990, last: 1990 })
    mock.api.etree.countYear.mockResolvedValueOnce(2)
    await find(user, { date: '' })
    await user.click(screen.getByRole('button', { name: 'Choose another show' }))
    mock.api.etree.shows.mockResolvedValueOnce([
      { ...show('etree-1', '1990-06-04'), source: 'etree' },
      { ...show('etree-2613', '1990-06-05'), source: 'etree' }
    ])
    await user.click(await screen.findByRole('button', { name: /1990/ }))
    const rows = await screen.findAllByRole('listitem')
    const shows = rows.filter((r) => r.textContent?.includes('Venue'))
    expect(shows[0]).toHaveTextContent('Your recording · shnid 2453')
  })

  it('searches by band and date when the exact recording isn’t found', async () => {
    const { user } = withFolder({ shnid: 99 })
    mock.api.etree.openSource.mockRejectedValueOnce(new Error('not there'))
    mock.api.setlist.findArtists.mockResolvedValueOnce(exact())
    mock.api.setlist.shows.mockResolvedValueOnce([show('a', '1977-05-08'), show('b', '1977-05-09')])
    await find(user, { date: '1977-05' })
    expect(screen.getAllByRole('listitem')).toHaveLength(2)
  })

  it('needs a band to go on when the exact recording isn’t found', async () => {
    const { user } = withFolder({ band: '', shnid: 99 })
    // With a shnid, the search can start without a band.
    expect(screen.getByRole('button', { name: 'Find shows' })).toBeEnabled()
    mock.api.etree.openSource.mockRejectedValueOnce(
      new Error('etreedb.org has no recording with shnid 99.')
    )
    await user.click(screen.getByRole('button', { name: 'Find shows' }))
    expect(screen.getByRole('alert')).toHaveTextContent(
      'etreedb.org has no recording with shnid 99. Type a band to search by date.'
    )
    expect(mock.api.setlist.findArtists).not.toHaveBeenCalled()
  })

  it('skips the exact recording when that option is off, and remembers it', async () => {
    const { user } = withFolder({ shnid: 2453 })
    await user.click(screen.getByText('Search options'))
    await user.click(screen.getByRole('checkbox', { name: /exact recording on etree first/ }))
    expect(localStorage.getItem('setscribe.search.exact-first')).toBe('false')
    mock.api.setlist.findArtists.mockResolvedValueOnce(exact())
    mock.api.setlist.shows.mockResolvedValueOnce([show('a', '1977-05-08'), show('b', '1977-05-09')])
    await find(user, { date: '1977-05' })
    expect(mock.api.etree.openSource).not.toHaveBeenCalled()
  })

  it('opens a listed etree show with the folder’s shnid', async () => {
    localStorage.setItem('setscribe.search', JSON.stringify('etree'))
    localStorage.setItem('setscribe.search.exact-first', 'false')
    const { user } = withFolder({ shnid: 2453 })
    const etreeGd = { mbid: '2', name: 'Grateful Dead', source: 'etree' as const }
    mock.api.etree.findArtists.mockResolvedValueOnce({ exact: etreeGd, candidates: [] })
    mock.api.etree.shows.mockResolvedValueOnce([
      { ...show('etree-1009', '1977-05-08'), source: 'etree' }
    ])
    mock.api.etree.open.mockResolvedValueOnce(recording)
    await find(user, { date: '1977-05-08' })
    expect(mock.api.etree.open).toHaveBeenCalledWith('etree-1009', 'Grateful Dead', 2453)
  })
})

describe('ShowFinder: searching the other source', () => {
  const ETREE_GD = { mbid: '2', name: 'Grateful Dead', source: 'etree' as const }

  /**
   * Renders the finder searching one source, with the fallback on.
   *
   * @param source - The source chosen.
   * @param hasKey - Whether there's a setlist.fm key.
   * @returns A user.
   */
  function searchingOn(
    source: 'etree' | 'setlistfm',
    hasKey = true
  ): ReturnType<typeof userEvent.setup> {
    localStorage.setItem('setscribe.search', JSON.stringify(source))
    localStorage.removeItem('setscribe.search.fallback')
    render(<ShowFinder onOpen={vi.fn()} hasKey={hasKey} />)
    return userEvent.setup()
  }

  it('searches etree when setlist.fm finds no shows, and says so', async () => {
    const user = searchingOn('setlistfm')
    mock.api.setlist.findArtists.mockResolvedValueOnce(exact())
    mock.api.setlist.shows.mockResolvedValueOnce([])
    mock.api.etree.findArtists.mockResolvedValueOnce({ exact: ETREE_GD, candidates: [] })
    mock.api.etree.shows.mockResolvedValueOnce([
      { ...show('etree-1', '1977-05-08'), source: 'etree' },
      { ...show('etree-2', '1977-05-09'), source: 'etree' }
    ])
    await find(user, { date: '1977-05' })
    expect(
      screen.getByText(
        'setlist.fm: No shows found for Grateful Dead in May 1977. Searched etree instead.'
      )
    ).toBeInTheDocument()
    expect(screen.getAllByRole('listitem')).toHaveLength(2)
  })

  it('searches setlist.fm when etree fails or finds no band, and shows the last reason', async () => {
    const user = searchingOn('etree')
    mock.api.etree.findArtists.mockRejectedValueOnce(new Error('etree is down'))
    mock.api.setlist.findArtists.mockResolvedValueOnce({ candidates: [] })
    await find(user, { band: 'zz' })
    expect(
      screen.getByText('etree: etree is down Searched setlist.fm instead.')
    ).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent('No band called “zz” found.')

    mock.api.etree.findArtists.mockResolvedValueOnce({ candidates: [] })
    mock.api.setlist.findArtists.mockRejectedValueOnce(new Error('setlist.fm is down'))
    await find(user, { band: 'zz' })
    expect(screen.getByRole('alert')).toHaveTextContent('setlist.fm is down')
  })

  it('doesn’t search setlist.fm without a key, and says why', async () => {
    const user = searchingOn('etree', false)
    await user.click(screen.getByText('Search options'))
    expect(screen.getByText('(setlist.fm needs an API key)')).toBeInTheDocument()
    mock.api.etree.findArtists.mockResolvedValueOnce({ candidates: [] })
    await find(user, { band: 'zz' })
    expect(mock.api.setlist.findArtists).not.toHaveBeenCalled()
    expect(screen.getByRole('alert')).toHaveTextContent('No band called “zz” found.')
  })

  it('stays on the chosen source when the option is off, and remembers it', async () => {
    const user = searchingOn('setlistfm')
    await user.click(screen.getByText('Search options'))
    await user.click(screen.getByRole('checkbox', { name: /search the other source/ }))
    expect(localStorage.getItem('setscribe.search.fallback')).toBe('false')
    mock.api.setlist.findArtists.mockResolvedValueOnce({ candidates: [] })
    await find(user, { band: 'zz' })
    expect(mock.api.etree.findArtists).not.toHaveBeenCalled()
  })

  it('says when a chosen band has no shows on the date', async () => {
    const user = searchingOn('setlistfm')
    mock.api.setlist.findArtists.mockResolvedValueOnce({ candidates: [GENESIS] })
    await find(user, { band: 'Genesis', date: '1977' })
    mock.api.setlist.shows.mockResolvedValueOnce([])
    await user.click(screen.getByRole('button', { name: 'Genesis' }))
    expect(screen.getByRole('alert')).toHaveTextContent('No shows found for Genesis in 1977.')
  })
})
