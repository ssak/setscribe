// Shared setup for the App tests (src/renderer/src/App*.test.tsx).

import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect } from 'vitest'
import type { LookupResult } from '../../../shared/types'
import App from '../App'
import { mockApi } from './api-mock'

export const fits: LookupResult = {
  show: {
    artist: 'Grateful Dead',
    date: '1977-05-08',
    venue: 'Barton Hall',
    city: 'Ithaca',
    state: 'NY'
  },
  tracks: [
    { title: 'Minglewood', track: 1, disc: 1 },
    { title: 'Scarlet Begonias', track: 2, disc: 2 }
  ],
  suggestedTitle: '1977-05-08 Barton Hall - Ithaca, NY',
  titleIssues: []
}

export const london: LookupResult = {
  ...fits,
  show: { ...fits.show, date: '1972-04-07', venue: 'Wembley', city: 'London', state: undefined },
  suggestedTitle: '1972-04-07 Wembley - London, United Kingdom',
  titleIssues: ['There’s no state for this venue (country: United Kingdom).']
}

/** A show's folder, with the band in its tags and the date in its name. */
export const gdFolder = {
  folder: '/music/gd77-05-08.sbd.miller',
  files: [
    {
      name: 'd1t01.flac',
      title: 'tuning',
      tags: { ARTIST: ['Grateful Dead'], TITLE: ['tuning'], GENRE: ['Rock'] }
    },
    {
      name: 'd1t02.flac',
      title: 'Minglewood',
      tags: { ARTIST: ['Grateful Dead'], GENRE: ['Rock'] }
    }
  ]
}

export let mock: ReturnType<typeof mockApi>
beforeEach(() => {
  mock = mockApi()
  localStorage.clear()
  // These tests search setlist.fm (etree's search is tested in ShowFinder.test).
  localStorage.setItem('setscribe.search', JSON.stringify('setlistfm'))
  // Nor do they fall back to etree when setlist.fm finds nothing.
  localStorage.setItem('setscribe.search.fallback', 'false')
})

export const GD = { mbid: '6faa7ca7-0d99-4a5e-bfa6-1fd5037520c6', name: 'Grateful Dead' }
export type User = ReturnType<typeof userEvent.setup>

/**
 * Makes the finder's next exact-date search return one show that opens as `result`.
 *
 * @param result - The show.
 */
export function nextShow(result: LookupResult): void {
  mock.api.setlist.findArtists.mockResolvedValueOnce({ exact: GD, candidates: [] })
  mock.api.setlist.shows.mockResolvedValueOnce([
    {
      id: `id-${result.show.date}`,
      date: result.show.date,
      artist: result.show.artist,
      venue: result.show.venue,
      city: result.show.city,
      songCount: result.tracks.length
    }
  ])
  mock.api.setlist.open.mockResolvedValueOnce(result)
}

export const sourceBar = (): HTMLElement =>
  screen.getByRole('region', { name: 'Where the new tags come from' })
export const finder = (): HTMLElement => screen.getByRole('dialog', { name: 'Find the show' })

/**
 * Opens the setlist.fm search, from wherever it's offered.
 *
 * @param user - The user-event instance.
 */
export async function openSearch(user: User): Promise<void> {
  const change = screen.queryByText('Change source')
  if (change) await user.click(change)
  await user.click(screen.getByRole('button', { name: /^Find the show/ }))
}

/**
 * Searches for the show's date; the one show found opens by itself.
 *
 * @param user - The user-event instance.
 * @param result - The show.
 */
export async function search(user: User, result: LookupResult): Promise<void> {
  nextShow(result)
  await openSearch(user)
  const band = within(finder()).getByLabelText('Band')
  if (!(band as HTMLInputElement).value) await user.type(band, result.show.artist)
  const date = within(finder()).getByLabelText('Date (optional)')
  await user.clear(date)
  await user.type(date, result.show.date)
  await user.click(within(finder()).getByRole('button', { name: 'Find shows' }))
  await waitFor(() => expect(sourceBar()).toHaveTextContent(result.show.date))
}

/**
 * Chooses a folder with the folder button.
 *
 * @param user - The user-event instance.
 * @param folder - What the picker returns.
 */
export async function choose(
  user: User,
  folder: {
    folder: string
    files: unknown[]
    setlists?: unknown[]
    convertible?: unknown
    audioCd?: boolean
  }
): Promise<void> {
  mock.api.audio.pickFolder.mockResolvedValueOnce(folder)
  await user.click(screen.getByRole('button', { name: 'Choose folder…' }))
  await screen.findByText(folder.folder)
}

/**
 * Renders the app.
 *
 * @returns The user-event instance.
 */
export function start(): User {
  render(<App />)
  return userEvent.setup()
}

// ---------------------------------------------------------------------------
