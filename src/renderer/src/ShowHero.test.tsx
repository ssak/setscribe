// @vitest-environment jsdom
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { ShowHero, stubDate } from './ShowHero'

describe('stubDate', () => {
  it('splits a full date into month, day and year', () => {
    expect(stubDate('1977-05-08')).toEqual({ month: 'MAY', day: '08', year: '1977' })
  })

  it('keeps what is known of a partial date', () => {
    expect(stubDate('1977-05')).toEqual({ month: 'MAY', day: undefined, year: '1977' })
    expect(stubDate('1977')).toEqual({ month: undefined, day: undefined, year: '1977' })
  })

  it('shows anything else as it is', () => {
    expect(stubDate(' Summer 77 ')).toEqual({ year: 'Summer 77' })
  })
})

const show = {
  artist: 'Grateful Dead',
  date: '1977-05-08',
  venue: 'Barton Hall',
  city: 'Ithaca',
  state: 'NY',
  country: 'United States'
}

describe('ShowHero', () => {
  it('shows the band, title, venue and track count', () => {
    render(
      <ShowHero
        show={show}
        artist="Grateful Dead"
        date="1977-05-08"
        title="1977-05-08 Barton Hall - Ithaca, NY"
        trackCount="12 songs"
        onChangeShow={vi.fn()}
      />
    )
    const hero = screen.getByRole('region', { name: 'Open show' })
    expect(
      screen.getByRole('heading', { name: '1977-05-08 Barton Hall - Ithaca, NY' })
    ).toBeVisible()
    expect(hero).toHaveTextContent('Grateful Dead')
    expect(hero).toHaveTextContent('Barton Hall · Ithaca, NY')
    expect(hero).toHaveTextContent('12 songs')
  })

  it('says when there is no title yet', () => {
    render(
      <ShowHero show={show} artist="" date="" title=" " trackCount="" onChangeShow={vi.fn()} />
    )
    expect(screen.getByRole('heading', { name: 'No album title yet' })).toBeInTheDocument()
  })

  it('names the folder, and offers Find the show, when editing files without a show', async () => {
    const onChangeShow = vi.fn()
    render(
      <ShowHero
        show={{ artist: '', date: '', venue: '', city: '' }}
        fromFolder="basement"
        artist="The Band"
        date=""
        title="Basement Tapes"
        trackCount="2 songs"
        onChangeShow={onChangeShow}
      />
    )
    expect(screen.getByRole('region', { name: 'Open show' })).toHaveTextContent(
      'From the files in basement'
    )
    expect(screen.queryByRole('button', { name: 'Change show' })).toBeNull()
    await userEvent.setup().click(screen.getByRole('button', { name: 'Find the show' }))
    expect(onChangeShow).toHaveBeenCalledOnce()
  })

  it('names the text file the setlist came from, after the venue and place', () => {
    render(
      <ShowHero
        show={show}
        fromFolder="gd77-05-08"
        fromText="gd77-05-08.txt"
        artist="Grateful Dead"
        date="1977-05-08"
        title="t"
        trackCount=""
        onChangeShow={vi.fn()}
      />
    )
    expect(screen.getByRole('region', { name: 'Open show' })).toHaveTextContent(
      'Barton Hall · Ithaca, NY · from gd77-05-08.txt'
    )
    expect(screen.getByRole('button', { name: 'Find the show' })).toBeInTheDocument()
  })

  it('goes back to the search on Change show', async () => {
    const onChangeShow = vi.fn()
    render(
      <ShowHero show={show} artist="" date="" title="t" trackCount="" onChangeShow={onChangeShow} />
    )
    await userEvent.setup().click(screen.getByRole('button', { name: 'Change show' }))
    expect(onChangeShow).toHaveBeenCalledOnce()
  })
})
