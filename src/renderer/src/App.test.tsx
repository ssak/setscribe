// @vitest-environment jsdom
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import type { LookupResult } from '../../shared/types'
import App from './App'
import { mockApi } from './test-utils/api-mock'

const fits: LookupResult = {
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

const london: LookupResult = {
  ...fits,
  show: { ...fits.show, date: '1972-04-07', venue: 'Wembley', city: 'London', state: undefined },
  suggestedTitle: '1972-04-07 Wembley - London, United Kingdom',
  titleIssues: ['There’s no state for this venue (country: United Kingdom).']
}

let mock: ReturnType<typeof mockApi>
beforeEach(() => {
  mock = mockApi()
})

const GD = { mbid: '6faa7ca7-0d99-4a5e-bfa6-1fd5037520c6', name: 'Grateful Dead' }

/** Make the finder's next exact-date search return one show that opens as `result`. */
function nextShow(result: LookupResult): void {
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

/** Search for the show's date, then open it (shows only ever open when the user clicks Open). */
async function search(
  user: ReturnType<typeof userEvent.setup>,
  result: LookupResult
): Promise<void> {
  nextShow(result)
  const date = screen.getByLabelText('Date (optional)')
  await user.clear(date)
  await user.type(date, result.show.date)
  await user.click(screen.getByRole('button', { name: 'Find shows' }))
  await user.click(await screen.findByRole('button', { name: /^Open / }))
  await screen.findByText(`${result.show.artist} · ${result.tracks.length} songs`)
}

async function lookUp(result: LookupResult): Promise<ReturnType<typeof userEvent.setup>> {
  const user = userEvent.setup()
  render(<App />)
  await search(user, result)
  return user
}

describe('App: opening a show', () => {
  it('opens the show the finder chose', async () => {
    await lookUp(fits)
    expect(mock.api.setlist.open).toHaveBeenCalledWith('id-1977-05-08', 'Grateful Dead')
    expect(screen.getByLabelText('Title of track 1')).toHaveValue('Minglewood')
  })

  it('shows nothing below the finder until a show is open', () => {
    render(<App />)
    expect(screen.queryByLabelText('Album title')).not.toBeInTheDocument()
  })
})

describe('App: new searches', () => {
  it('closes the open show when a new search starts, and opens nothing by itself', async () => {
    // Search a month, open a show, then search a different month.
    const user = await lookUp(fits)
    expect(screen.getByLabelText('Album title')).toHaveValue(fits.suggestedTitle)

    mock.api.setlist.findArtists.mockResolvedValueOnce({ exact: GD, candidates: [] })
    mock.api.setlist.shows.mockResolvedValueOnce([
      {
        id: 'jun',
        date: '1977-06-09',
        artist: 'Grateful Dead',
        venue: 'Winterland',
        city: 'San Francisco',
        songCount: 20
      }
    ])
    const date = screen.getByLabelText('Date (optional)')
    await user.clear(date)
    await user.type(date, '1977-06')
    await user.click(screen.getByRole('button', { name: 'Find shows' }))

    expect(
      await screen.findByRole('heading', { name: '1 show by Grateful Dead in June 1977' })
    ).toBeInTheDocument()
    expect(screen.queryByLabelText('Album title')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Choose another show' })).not.toBeInTheDocument()
    expect(mock.api.setlist.open).toHaveBeenCalledTimes(1)
  })

  it('closes a pending title prompt when a new search starts', async () => {
    const user = await lookUp(london)
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    mock.api.setlist.findArtists.mockResolvedValueOnce({ exact: GD, candidates: [] })
    mock.api.setlist.shows.mockResolvedValueOnce([])
    await user.click(screen.getByRole('button', { name: 'Find shows' }))
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Album title')).not.toBeInTheDocument()
  })
})

describe('App: album title', () => {
  it('uses the title straight away when it fits the format', async () => {
    await lookUp(fits)
    expect(screen.getByRole('heading', { name: fits.suggestedTitle })).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByText('Grateful Dead · 2 songs')).toBeInTheDocument()
  })

  it('asks for the title when it doesn’t fit, prefilled with the suggestion', async () => {
    await lookUp(london)
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByText(london.titleIssues[0])).toBeInTheDocument()
    expect(within(dialog).getByLabelText('Album title')).toHaveValue(london.suggestedTitle)
    expect(screen.getByText('Set an album title to export this show.')).toBeInTheDocument()
  })

  it('uses the title the user confirms', async () => {
    const user = await lookUp(london)
    const input = within(screen.getByRole('dialog')).getByLabelText('Album title')
    await user.clear(input)
    await user.type(input, '1972-04-07 Empire Pool - Wembley, England')
    await user.click(screen.getByRole('button', { name: 'Use this title' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(
      screen.getByRole('heading', { name: '1972-04-07 Empire Pool - Wembley, England' })
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Choose folder…' })).toBeInTheDocument()
  })

  it('keeps exports disabled after cancelling until a title is typed in the editor', async () => {
    const user = await lookUp(london)
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.getByRole('heading', { name: 'No album title yet' })).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('Set an album title to export this show.')
    expect(screen.getByRole('button', { name: 'Choose folder…' })).toBeDisabled()

    await user.type(screen.getByLabelText('Album title'), 'My title')
    expect(screen.getByRole('heading', { name: 'My title' })).toBeInTheDocument()
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Choose folder…' })).toBeEnabled()
  })

  it('lets the user edit a title that already fits, in the editor', async () => {
    const user = await lookUp(fits)
    await user.type(screen.getByLabelText('Album title'), ' (SBD)')
    expect(
      screen.getByRole('heading', { name: `${fits.suggestedTitle} (SBD)` })
    ).toBeInTheDocument()
  })

  it('clears the old title when a new show is looked up', async () => {
    const user = await lookUp(fits)
    await search(user, london)
    expect(await screen.findByRole('dialog')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: fits.suggestedTitle })).not.toBeInTheDocument()
  })
})

describe('App: export choice', () => {
  it('puts writing audio files first, on the left', async () => {
    await lookUp(fits)
    const tabs = within(screen.getByRole('radiogroup', { name: 'Export as' }))
    expect(tabs.getAllByRole('radio').map((r) => r.closest('label')!.textContent)).toEqual([
      'Write to audio files',
      'Text file for Mp3tag'
    ])
  })

  it('defaults to writing audio files and can switch to the text export', async () => {
    const user = await lookUp(fits)
    expect(screen.getByRole('radio', { name: 'Write to audio files' })).toBeChecked()
    expect(screen.getByRole('button', { name: 'Choose folder…' })).toBeInTheDocument()

    await user.click(screen.getByText('Text file for Mp3tag'))
    expect(screen.getByRole('button', { name: 'Save as .txt…' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Choose folder…' })).not.toBeInTheDocument()

    await user.click(screen.getByText('Write to audio files'))
    expect(screen.getByRole('button', { name: 'Choose folder…' })).toBeInTheDocument()
  })

  it('passes the edited album to the export', async () => {
    const user = await lookUp(fits)
    await user.clear(screen.getByLabelText('Title of track 2'))
    await user.type(screen.getByLabelText('Title of track 2'), 'Scarlet')
    await user.click(screen.getByRole('button', { name: 'Delete track 1' }))
    mock.api.setlist.saveText.mockResolvedValueOnce(null)
    await user.click(screen.getByText('Text file for Mp3tag'))
    await user.click(screen.getByRole('button', { name: 'Save as .txt…' }))
    expect(mock.api.setlist.saveText).toHaveBeenCalledWith({
      albumTitle: fits.suggestedTitle,
      artist: 'Grateful Dead',
      albumArtist: 'Grateful Dead',
      date: '1977-05-08',
      tracks: [{ id: 2, title: 'Scarlet', track: 1, disc: 2 }]
    })
  })

  it('disables exports while a track has no title, without losing the chosen folder', async () => {
    const user = await lookUp(fits)
    await user.click(screen.getByText('Write to audio files'))
    mock.api.audio.pickFolder.mockResolvedValueOnce({
      folder: '/music/show',
      files: [{ name: '01.flac', trackNumber: 1 }]
    })
    await user.click(screen.getByRole('button', { name: 'Choose folder…' }))
    await screen.findByText('/music/show')

    await user.clear(screen.getByLabelText('Title of track 1'))
    expect(screen.getByRole('status')).toHaveTextContent('Track 1 has no title.')
    expect(screen.getByRole('button', { name: 'Choose a different folder…' })).toBeDisabled()

    await user.type(screen.getByLabelText('Title of track 1'), 'Minglewood')
    expect(screen.getByText('/music/show')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^Write \d+ fields to 1 file$/ })).toBeEnabled()
  })

  it('starts the audio panel fresh for each show opened', async () => {
    const user = await lookUp(fits)
    await user.click(screen.getByText('Write to audio files'))
    mock.api.audio.pickFolder.mockResolvedValueOnce({ folder: '/music/show', files: [] })
    await user.click(screen.getByRole('button', { name: 'Choose folder…' }))
    await screen.findByText('/music/show')

    nextShow(fits)
    await user.click(screen.getByRole('button', { name: 'Find shows' }))
    await user.click(await screen.findByRole('button', { name: /^Open / }))
    await screen.findByRole('button', { name: 'Choose folder…' })
    expect(screen.queryByText('/music/show')).not.toBeInTheDocument()
  })
})

describe('App: editing the downloaded show', () => {
  it('shows the editor with the downloaded details', async () => {
    await lookUp(fits)
    expect(screen.getByLabelText('Artist')).toHaveValue('Grateful Dead')
    expect(screen.getByLabelText('Date')).toHaveValue('1977-05-08')
    expect(screen.getByLabelText('Title of track 1')).toHaveValue('Minglewood')
  })

  it('updates the song count as tracks are added and deleted', async () => {
    const user = await lookUp(fits)
    await user.click(screen.getByRole('button', { name: 'Add track' }))
    expect(screen.getByText('Grateful Dead · 3 songs')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Delete track 1' }))
    await user.click(screen.getByRole('button', { name: 'Delete track 1' }))
    await user.click(screen.getByRole('button', { name: 'Delete track 1' }))
    expect(screen.getByText('Grateful Dead · 0 songs')).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('Add at least one track.')
  })
})
