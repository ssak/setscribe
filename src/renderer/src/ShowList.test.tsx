// @vitest-environment jsdom
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { ShowSummary } from '../../shared/setlist-types'
import { ShowList } from './ShowList'

const shows: ShowSummary[] = [
  {
    id: 'a',
    date: '1977-05-08',
    artist: 'Grateful Dead',
    venue: 'Barton Hall',
    city: 'Ithaca',
    state: 'NY',
    country: 'United States',
    tour: 'Spring 1977',
    songCount: 19
  },
  {
    id: 'b',
    date: '1972-04-07',
    artist: 'Grateful Dead',
    venue: 'Wembley Empire Pool',
    city: 'London',
    country: 'United Kingdom',
    songCount: 1
  },
  { id: 'c', date: '1965-12-04', artist: 'Grateful Dead', venue: '', city: '', songCount: 0 }
]

const row = (date: string): HTMLElement => screen.getByText(date).closest('li')!

describe('ShowList', () => {
  it('shows the date, venue, place, tour and song count of each show', () => {
    render(<ShowList shows={shows} onOpen={() => {}} />)
    expect(row('1977-05-08')).toHaveTextContent(
      '1977-05-08Barton Hall · Ithaca, NY · Spring 197719 songsOpen'
    )
    expect(row('1972-04-07')).toHaveTextContent(
      'Wembley Empire Pool · London, United Kingdom1 song'
    )
  })

  it('can’t open a show with no songs', () => {
    render(<ShowList shows={shows} onOpen={() => {}} />)
    expect(row('1965-12-04')).toHaveTextContent('Unknown venueno songs listed')
    expect(within(row('1965-12-04')).getByRole('button')).toBeDisabled()
  })

  it('opens the chosen show', async () => {
    const onOpen = vi.fn()
    render(<ShowList shows={shows} onOpen={onOpen} />)
    await userEvent
      .setup()
      .click(screen.getByRole('button', { name: 'Open 1977-05-08 Barton Hall' }))
    expect(onOpen).toHaveBeenCalledWith(shows[0])
  })

  it('marks the open show and disables every button while one is opening', () => {
    const { rerender } = render(<ShowList shows={shows} openedId="a" onOpen={() => {}} />)
    expect(row('1977-05-08')).toHaveClass('opened')
    expect(within(row('1977-05-08')).getByRole('button')).toHaveTextContent('Opened')

    rerender(<ShowList shows={shows} openingId="b" onOpen={() => {}} />)
    expect(within(row('1972-04-07')).getByRole('button')).toHaveTextContent('Opening…')
    for (const b of screen.getAllByRole('button')) expect(b).toBeDisabled()
  })
})
