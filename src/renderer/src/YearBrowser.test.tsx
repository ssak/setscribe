// @vitest-environment jsdom
import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ShowSummary } from '../../shared/setlist-types'
import { deferred, mockApi } from './test-utils/api-mock'
import { YearBrowser } from './YearBrowser'

const GD = { mbid: '6faa7ca7-0d99-4a5e-bfa6-1fd5037520c6', name: 'Grateful Dead' }
const show = (id: string, date: string): ShowSummary => ({
  id,
  date,
  artist: 'Grateful Dead',
  venue: `Venue ${id}`,
  city: 'City',
  songCount: 10
})

let mock: ReturnType<typeof mockApi>
beforeEach(() => {
  mock = mockApi()
})

const COUNTS: Record<number, number> = { 1993: 81, 1994: 0, 1995: 47 }

function setup(onOpen = vi.fn()): ReturnType<typeof vi.fn> {
  mock.api.setlist.yearRange.mockResolvedValue({ first: 1993, last: 1995 })
  mock.api.setlist.countYear.mockImplementation(async (_m: string, y: number) => COUNTS[y])
  render(<YearBrowser artist={GD} onOpen={onOpen} />)
  return onOpen
}

const yearButton = (year: number): HTMLElement =>
  screen.getByRole('button', { name: new RegExp(`^▸?▾? ?${year}`) })

describe('YearBrowser', () => {
  it('says it’s finding years while it waits', () => {
    mock.api.setlist.yearRange.mockReturnValue(new Promise(() => {}))
    render(<YearBrowser artist={GD} onOpen={() => {}} />)
    expect(screen.getByText('Finding the years Grateful Dead played…')).toBeInTheDocument()
  })

  it('lists the years oldest first, counts them, and drops years with no shows', async () => {
    setup()
    expect(await screen.findByText(/^Grateful Dead on setlist.fm, 1993–1995\./)).toBeInTheDocument()
    await screen.findByText(/2 years with shows\./)
    expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual([
      '▸ 1993 · 81 shows',
      '▸ 1995 · 47 shows'
    ])
    expect(mock.api.setlist.countYear.mock.calls).toEqual([
      [GD.mbid, 1993],
      [GD.mbid, 1994],
      [GD.mbid, 1995]
    ])
  })

  it('shows progress while counting', async () => {
    mock.api.setlist.yearRange.mockResolvedValue({ first: 1993, last: 1995 })
    const pending = deferred<number>()
    mock.api.setlist.countYear.mockResolvedValueOnce(81).mockReturnValueOnce(pending.promise)
    render(<YearBrowser artist={GD} onOpen={() => {}} />)
    expect(await screen.findByText(/Counting shows… \(1 of 3 years\)/)).toBeInTheDocument()
  })

  it('expands a year to its shows in date order, and collapses it again', async () => {
    const onOpen = setup()
    await screen.findByText(/2 years with shows/)
    const list = [show('a', '1995-02-19'), show('b', '1995-07-09')]
    mock.api.setlist.shows.mockResolvedValueOnce(list)
    const user = userEvent.setup()

    await user.click(yearButton(1995))
    expect(mock.api.setlist.shows).toHaveBeenCalledWith(GD.mbid, { year: 1995 })
    expect(yearButton(1995)).toHaveAttribute('aria-expanded', 'true')
    await user.click(await screen.findByRole('button', { name: 'Open 1995-07-09 Venue b' }))
    expect(onOpen).toHaveBeenCalledWith(list[1])

    await user.click(yearButton(1995))
    expect(screen.queryByText('1995-07-09')).not.toBeInTheDocument()
  })

  it('updates a year’s count from its full list', async () => {
    setup()
    await screen.findByText(/2 years with shows/)
    mock.api.setlist.shows.mockResolvedValueOnce([show('a', '1993-01-01')])
    await userEvent.setup().click(yearButton(1993))
    await waitFor(() => expect(yearButton(1993)).toHaveTextContent('1993 · 1 show'))
  })

  it('says when an expanded year has no shows after all', async () => {
    setup()
    await screen.findByText(/2 years with shows/)
    mock.api.setlist.shows.mockResolvedValueOnce([])
    await userEvent.setup().click(yearButton(1995))
    expect(await screen.findByText('No shows listed for 1995.')).toBeInTheDocument()
  })

  it('shows loading and errors for a year', async () => {
    setup()
    await screen.findByText(/2 years with shows/)
    const pending = deferred<ShowSummary[]>()
    mock.api.setlist.shows.mockReturnValueOnce(pending.promise)
    await userEvent.setup().click(yearButton(1993))
    expect(screen.getByText('Loading 1993…')).toBeInTheDocument()
    await act(async () =>
      pending.reject(new Error("Error invoking remote method 'x': Error: offline"))
    )
    expect(screen.getByText('offline')).toBeInTheDocument()
  })

  it('ignores a year’s result if it was collapsed meanwhile', async () => {
    setup()
    await screen.findByText(/2 years with shows/)
    const pending = deferred<ShowSummary[]>()
    mock.api.setlist.shows.mockReturnValueOnce(pending.promise)
    const user = userEvent.setup()
    await user.click(yearButton(1993))
    await user.click(yearButton(1993))
    await act(async () => pending.resolve([show('a', '1993-01-01')]))
    expect(screen.queryByText('1993-01-01')).not.toBeInTheDocument()
  })

  it('keeps a year listed, without a count, when counting it fails', async () => {
    mock.api.setlist.yearRange.mockResolvedValue({ first: 1993, last: 1995 })
    mock.api.setlist.countYear
      .mockResolvedValueOnce(81)
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(47)
    render(<YearBrowser artist={GD} onOpen={() => {}} />)
    await screen.findByText(/3 years with shows\./)
    expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual([
      '▸ 1993 · 81 shows',
      '▸ 1994',
      '▸ 1995 · 47 shows'
    ])
    expect(screen.queryByText('offline')).not.toBeInTheDocument()
  })

  it('says when the band has no shows', async () => {
    mock.api.setlist.yearRange.mockResolvedValue(null)
    render(<YearBrowser artist={GD} onOpen={() => {}} />)
    expect(
      await screen.findByText('setlist.fm has no shows for Grateful Dead.')
    ).toBeInTheDocument()
  })

  it('shows an error if the years can’t be found', async () => {
    mock.api.setlist.yearRange.mockRejectedValue(new Error('Couldn’t reach setlist.fm.'))
    render(<YearBrowser artist={GD} onOpen={() => {}} />)
    expect(await screen.findByText('Couldn’t reach setlist.fm.')).toBeInTheDocument()
  })

  it('stops counting when it is closed', async () => {
    mock.api.setlist.yearRange.mockResolvedValue({ first: 1993, last: 1995 })
    const pending = deferred<number>()
    mock.api.setlist.countYear.mockReturnValueOnce(pending.promise)
    const { unmount } = render(<YearBrowser artist={GD} onOpen={() => {}} />)
    await waitFor(() => expect(mock.api.setlist.countYear).toHaveBeenCalledTimes(1))
    unmount()
    await act(async () => pending.resolve(81))
    expect(mock.api.setlist.countYear).toHaveBeenCalledTimes(1)
  })

  it('ignores a year range that arrives after it is closed', async () => {
    const pending = deferred<{ first: number; last: number } | null>()
    mock.api.setlist.yearRange.mockReturnValueOnce(pending.promise)
    const { unmount } = render(<YearBrowser artist={GD} onOpen={() => {}} />)
    unmount()
    await act(async () => pending.resolve({ first: 1993, last: 1995 }))
    expect(mock.api.setlist.countYear).not.toHaveBeenCalled()
  })

  it('ignores an error that arrives after it is closed', async () => {
    const pending = deferred<{ first: number; last: number } | null>()
    mock.api.setlist.yearRange.mockReturnValueOnce(pending.promise)
    const { unmount } = render(<YearBrowser artist={GD} onOpen={() => {}} />)
    unmount()
    await act(async () => pending.reject(new Error('late')))
    expect(screen.queryByText('late')).not.toBeInTheDocument()
  })
})
