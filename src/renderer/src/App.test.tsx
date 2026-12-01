// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import type { LookupResult } from '../../shared/types'
import App from './App'
import { deferred, mockApi } from './test-utils/api-mock'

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

/** Search for the show's date; the one show found opens by itself. */
async function search(
  user: ReturnType<typeof userEvent.setup>,
  result: LookupResult
): Promise<void> {
  nextShow(result)
  // With a show open, the search is behind "Change show".
  const change = screen.queryByRole('button', { name: 'Change show' })
  if (change) await user.click(change)
  // The band box starts empty (a folder may fill it in).
  const band = screen.getByLabelText('Band')
  if (!(band as HTMLInputElement).value) await user.type(band, result.show.artist)
  const date = screen.getByLabelText('Date (optional)')
  await user.clear(date)
  await user.type(date, result.show.date)
  await user.click(screen.getByRole('button', { name: 'Find shows' }))
  expect(await screen.findByRole('region', { name: 'Open show' })).toHaveTextContent(
    `${result.tracks.length} songs`
  )
}

/** Clicks Find shows: choosing a folder fills in the search but doesn't run it. */
async function findShows(user: ReturnType<typeof userEvent.setup>): Promise<void> {
  await user.click(screen.getByRole('button', { name: 'Find shows' }))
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
  it('puts the search away once a show is open, and brings it back on Change show', async () => {
    const user = await lookUp(fits)
    expect(screen.queryByRole('button', { name: 'Find shows' })).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Change show' }))
    expect(screen.getByRole('button', { name: 'Find shows' })).toBeVisible()
    expect(screen.queryByRole('region', { name: 'Open show' })).toBeNull()

    // The show stays open behind the search.
    await user.click(screen.getByRole('button', { name: `← Back to ${fits.suggestedTitle}` }))
    expect(screen.getByRole('region', { name: 'Open show' })).toBeVisible()
    expect(screen.getByLabelText('Title of track 1')).toHaveValue('Minglewood')
  })
})

describe('App: new searches', () => {
  it('closes the open show when a new search starts, and opens nothing when several match', async () => {
    // Open a show, then search a month with two shows.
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
      },
      {
        id: 'jun2',
        date: '1977-06-10',
        artist: 'Grateful Dead',
        venue: 'Winterland',
        city: 'San Francisco',
        songCount: 21
      }
    ])
    await user.click(screen.getByRole('button', { name: 'Change show' }))
    const date = screen.getByLabelText('Date (optional)')
    await user.clear(date)
    await user.type(date, '1977-06')
    await user.click(screen.getByRole('button', { name: 'Find shows' }))

    expect(
      await screen.findByRole('heading', { name: '2 shows by Grateful Dead in June 1977' })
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
    await user.click(screen.getByRole('button', { name: 'Change show' }))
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
    expect(screen.getByRole('region', { name: 'Open show' })).toHaveTextContent('2 songs')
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
    // The folder can still be chosen; only writing waits for a title.
    expect(screen.getByRole('button', { name: 'Choose folder…' })).toBeEnabled()

    await user.type(screen.getByLabelText('Album title'), 'My title')
    expect(screen.getByRole('heading', { name: 'My title' })).toBeInTheDocument()
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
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
    expect(screen.getByText(/^Choose the show’s folder in the Folder panel/)).toBeInTheDocument()

    await user.click(screen.getByText('Text file for Mp3tag'))
    expect(screen.getByRole('button', { name: 'Save as .txt…' })).toBeInTheDocument()
    expect(
      screen.queryByText(/^Choose the show’s folder in the Folder panel/)
    ).not.toBeInTheDocument()
    // The folder is chosen at the top either way.
    expect(screen.getByRole('button', { name: 'Choose folder…' })).toBeInTheDocument()

    await user.click(screen.getByText('Write to audio files'))
    expect(screen.getByText(/^Choose the show’s folder in the Folder panel/)).toBeInTheDocument()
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
    const user = userEvent.setup()
    render(<App />)
    mock.api.audio.pickFolder.mockResolvedValueOnce({
      folder: '/music/show',
      files: [{ name: '01.flac', trackNumber: 1 }]
    })
    await user.click(screen.getByRole('button', { name: 'Choose folder…' }))
    await screen.findByText('/music/show')
    await search(user, fits)

    await user.clear(screen.getByLabelText('Title of track 1'))
    expect(screen.getByRole('status')).toHaveTextContent('Track 1 has no title.')
    expect(screen.getByRole('button', { name: /^Write \d+ fields to 1 file$/ })).toBeDisabled()

    await user.type(screen.getByLabelText('Title of track 1'), 'Minglewood')
    expect(screen.getByText('/music/show')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^Write \d+ fields to 1 file$/ })).toBeEnabled()
  })

  it('keeps the chosen folder, with the panel started fresh, when another show is opened', async () => {
    const user = userEvent.setup()
    render(<App />)
    mock.api.audio.pickFolder.mockResolvedValueOnce({
      folder: '/music/show',
      files: [{ name: '01.flac', trackNumber: 1, tags: {} }]
    })
    await user.click(screen.getByRole('button', { name: 'Choose folder…' }))
    await screen.findByText('/music/show')
    await search(user, fits)
    await user.click(screen.getByRole('checkbox', { name: 'Select all' }))
    expect(screen.getByRole('button', { name: 'Write 0 fields to 0 files' })).toBeDisabled()

    nextShow(fits)
    await user.click(screen.getByRole('button', { name: 'Change show' }))
    await user.click(screen.getByRole('button', { name: 'Find shows' }))
    await waitFor(() => expect(mock.api.setlist.open).toHaveBeenCalledTimes(2))
    await screen.findByRole('table', { name: 'Compare tags' })
    expect(screen.getByText('/music/show')).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: 'Select all' })).toBeChecked()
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
    expect(screen.getByRole('region', { name: 'Open show' })).toHaveTextContent('3 songs')
    await user.click(screen.getByRole('button', { name: 'Delete track 1' }))
    await user.click(screen.getByRole('button', { name: 'Delete track 1' }))
    await user.click(screen.getByRole('button', { name: 'Delete track 1' }))
    expect(screen.getByRole('region', { name: 'Open show' })).toHaveTextContent('0 songs')
    expect(screen.getByRole('status')).toHaveTextContent('Add at least one track.')
  })
})

describe('App: choosing the folder first', () => {
  const gdFolder = {
    folder: '/music/gd85-09-03.sbd.miller',
    files: [
      {
        name: 'd1t01.flac',
        title: 'tuning',
        tags: { ARTIST: ['Grateful Dead'], TITLE: ['tuning'] }
      },
      { name: 'd1t02.flac', title: 'Minglewood', tags: { ARTIST: ['Grateful Dead'] } }
    ]
  }
  const sept: LookupResult = {
    ...fits,
    show: {
      ...fits.show,
      date: '1985-09-03',
      venue: 'Starlight Theatre',
      city: 'Kansas City',
      state: 'MO'
    },
    suggestedTitle: '1985-09-03 Starlight Theatre - Kansas City, MO'
  }

  /**
   * Chooses a folder with the folder button.
   *
   * @param user - The user-event instance.
   * @param folder - What the picker returns.
   * @returns Resolves when the folder's path is shown.
   */
  async function choose(
    user: ReturnType<typeof userEvent.setup>,
    folder: { folder: string; files: unknown[]; setlists?: unknown[] }
  ): Promise<void> {
    mock.api.audio.pickFolder.mockResolvedValueOnce(folder)
    await user.click(screen.getByRole('button', { name: 'Choose folder…' }))
    await screen.findByText(folder.folder)
  }

  it('lists the folder’s files, playable, before a show is open', async () => {
    const user = userEvent.setup()
    render(<App />)
    await choose(user, {
      folder: '/music/untitled',
      files: [{ name: 'a.flac' }, { name: 'b.flac' }]
    })
    const list = screen.getByRole('table', { name: 'Folder files' })
    expect(within(list).getAllByRole('row')).toHaveLength(3)
    await user.click(within(list).getByRole('button', { name: 'Play b.flac' }))
    expect(document.querySelector('audio')!.getAttribute('src')).toBe(
      'setscribe-audio://folder/b.flac?v=0'
    )
    expect(within(list).getByText('b.flac').closest('tr')).toHaveClass('playing')
    // Nothing in the folder says which show it is, so nothing is searched.
    expect(mock.api.setlist.findArtists).not.toHaveBeenCalled()
  })

  describe('filling in the show from a setlist text file', () => {
    const taped = {
      folder: '/music/gd77-05-08.sbd',
      files: [{ name: 'gd77-05-08d1t01.flac' }, { name: 'gd77-05-08d1t02.flac' }],
      setlists: [
        { name: 'checksums.txt', setlist: { tracks: [{ title: 'x' }] } },
        {
          name: 'gd77-05-08.txt',
          setlist: {
            artist: 'Grateful Dead',
            date: '1977-05-08',
            venue: 'Barton Hall',
            city: 'Ithaca',
            state: 'NY',
            tracks: [
              { title: 'New Minglewood Blues', disc: 1, track: 1 },
              { title: 'Loser', disc: 1, track: 2 }
            ]
          }
        }
      ]
    }

    it('warns without a folder, then asks for the file with the best one selected', async () => {
      const user = userEvent.setup()
      render(<App />)
      await user.click(screen.getByRole('button', { name: 'Use text file' }))
      expect(screen.getByRole('alert')).toHaveTextContent('Choose a folder first')
      expect(mock.api.audio.pickSetlist).not.toHaveBeenCalled()

      await choose(user, taped)
      mock.api.audio.pickSetlist.mockResolvedValueOnce(taped.setlists[1])
      await user.click(screen.getByRole('button', { name: 'Use text file' }))
      // checksums.txt lists 1 track for 2 files; gd77-05-08.txt fits.
      expect(mock.api.audio.pickSetlist).toHaveBeenCalledWith('gd77-05-08.txt')
      const hero = await screen.findByRole('region', { name: 'Open show' })
      expect(
        within(hero).getByRole('heading', { name: '1977-05-08 Barton Hall - Ithaca, NY' })
      ).toBeInTheDocument()
      expect(hero).toHaveTextContent('Barton Hall · Ithaca, NY · from gd77-05-08.txt')
      expect(screen.getByLabelText('Title of track 1')).toHaveValue('New Minglewood Blues')
      expect(screen.getByLabelText('Title of track 2')).toHaveValue('Loser')
      expect(mock.api.setlist.findArtists).not.toHaveBeenCalled()
    })

    it('selects nothing when no text file lists a setlist, and warns if the chosen one doesn’t', async () => {
      const user = userEvent.setup()
      render(<App />)
      await choose(user, { folder: '/music/plain', files: [{ name: 'a.flac' }] })
      mock.api.audio.pickSetlist.mockResolvedValueOnce({
        name: 'notes.txt',
        setlist: { tracks: [] }
      })
      await user.click(screen.getByRole('button', { name: 'Use text file' }))
      expect(mock.api.audio.pickSetlist).toHaveBeenCalledWith(null)
      expect(await screen.findByRole('alert')).toHaveTextContent(
        'notes.txt doesn’t list a setlist.'
      )
      expect(screen.queryByRole('region', { name: 'Open show' })).toBeNull()
    })

    it('does nothing when the file chooser is cancelled, and shows why a file couldn’t be read', async () => {
      const user = userEvent.setup()
      render(<App />)
      await choose(user, taped)
      await user.click(screen.getByRole('button', { name: 'Use text file' }))
      await waitFor(() => expect(mock.api.audio.pickSetlist).toHaveBeenCalledOnce())
      expect(screen.queryByRole('alert')).toBeNull()
      expect(screen.queryByRole('region', { name: 'Open show' })).toBeNull()

      mock.api.audio.pickSetlist.mockRejectedValueOnce(new Error('EACCES: permission denied'))
      await user.click(screen.getByRole('button', { name: 'Use text file' }))
      expect(await screen.findByRole('alert')).toHaveTextContent('EACCES')
    })

    it('says when the folder has no audio files', async () => {
      const user = userEvent.setup()
      render(<App />)
      await choose(user, { folder: '/music/empty', files: [], setlists: taped.setlists })
      await user.click(screen.getByRole('button', { name: 'Use text file' }))
      expect(screen.getByRole('alert')).toHaveTextContent('no audio files in this folder to tag')
    })
  })

  describe('editing the files’ own tags, without a show', () => {
    const untagged = {
      folder: '/music/basement',
      files: [
        { name: '01 Loser.flac', tags: { ALBUM: ['Basement Tapes'] } },
        { name: '02.flac', title: 'Deal', tags: { ALBUM: ['Basement Tapes'], TITLE: ['Deal'] } }
      ]
    }

    it('warns that a folder is needed, then opens the editor from its tags', async () => {
      const user = userEvent.setup()
      render(<App />)
      await user.click(screen.getByRole('button', { name: 'Edit tags' }))
      expect(screen.getByRole('alert')).toHaveTextContent('Choose a folder first')
      expect(screen.queryByRole('region', { name: 'Open show' })).toBeNull()
      await choose(user, untagged)
      expect(screen.queryByText(/Choose a folder first/)).toBeNull()
      await user.click(screen.getByRole('button', { name: 'Edit tags' }))

      const hero = screen.getByRole('region', { name: 'Open show' })
      expect(within(hero).getByRole('heading', { name: 'Basement Tapes' })).toBeInTheDocument()
      expect(hero).toHaveTextContent('From the files in basement')
      expect(screen.getByLabelText('Title of track 1')).toHaveValue('Loser')
      expect(screen.getByLabelText('Title of track 2')).toHaveValue('Deal')
      // The files now sit beside the tracks, so the sidebar list and button go.
      expect(screen.queryByRole('table', { name: 'Folder files' })).toBeNull()
      expect(screen.queryByRole('button', { name: 'Edit tags' })).toBeNull()
    })

    it('warns when the folder has no audio files to edit', async () => {
      const user = userEvent.setup()
      render(<App />)
      await choose(user, { folder: '/music/empty', files: [] })
      await user.click(screen.getByRole('button', { name: 'Edit tags' }))
      expect(
        screen.getByText('There are no audio files in this folder to edit.')
      ).toBeInTheDocument()
      expect(screen.queryByRole('region', { name: 'Open show' })).toBeNull()
    })

    it('writes the edited tags to the files', async () => {
      const user = userEvent.setup()
      render(<App />)
      await choose(user, untagged)
      await user.click(screen.getByRole('button', { name: 'Edit tags' }))
      const title = screen.getByLabelText('Title of track 1')
      await user.clear(title)
      await user.type(title, 'Loser (take 2)')
      await user.type(screen.getByRole('textbox', { name: 'Artist' }), 'The Band')
      mock.api.audio.write.mockResolvedValueOnce([
        { file: '01 Loser.flac', ok: true },
        { file: '02.flac', ok: true }
      ])
      await user.click(screen.getByRole('button', { name: /^Write \d+ fields to 2 files$/ }))
      const [request] = mock.api.audio.write.mock.calls[0]
      expect(request.folder).toBe('/music/basement')
      expect(request.files[0]).toMatchObject({
        file: '01 Loser.flac',
        tags: { TITLE: 'Loser (take 2)', ARTIST: 'The Band' }
      })
    })

    it('goes back to the search on Find the show, keeping the edits', async () => {
      const user = userEvent.setup()
      render(<App />)
      await choose(user, untagged)
      await user.click(screen.getByRole('button', { name: 'Edit tags' }))
      await user.click(screen.getByRole('button', { name: 'Find the show' }))
      expect(screen.getByRole('button', { name: 'Find shows' })).toBeVisible()
      await user.click(screen.getByRole('button', { name: '← Back to Basement Tapes' }))
      expect(screen.getByLabelText('Title of track 1')).toHaveValue('Loser')
    })

    it('starts over when another folder is chosen', async () => {
      const user = userEvent.setup()
      render(<App />)
      await choose(user, untagged)
      await user.click(screen.getByRole('button', { name: 'Edit tags' }))
      await choose(user, { folder: '/music/other', files: [{ name: 'x.flac' }] })
      expect(screen.queryByRole('region', { name: 'Open show' })).toBeNull()
      expect(screen.getByRole('button', { name: 'Edit tags' })).toBeInTheDocument()
    })
  })

  it('fills in the search from the folder, and searches only when Find shows is clicked', async () => {
    const user = userEvent.setup()
    render(<App />)
    nextShow(sept)
    await choose(user, gdFolder)
    expect(screen.getByLabelText('Band')).toHaveValue('Grateful Dead')
    expect(screen.getByLabelText('Date (optional)')).toHaveValue('1985-09-03')
    expect(mock.api.setlist.findArtists).not.toHaveBeenCalled()
    await findShows(user)
    expect(await screen.findByRole('heading', { name: sept.suggestedTitle })).toBeInTheDocument()
    expect(mock.api.setlist.findArtists).toHaveBeenCalledWith('Grateful Dead')
    expect(mock.api.setlist.shows).toHaveBeenCalledWith(GD.mbid, { date: '1985-09-03' })
    expect(mock.api.setlist.open).toHaveBeenCalledWith('id-1985-09-03', 'Grateful Dead')
    expect(screen.getByLabelText('Band')).toHaveValue('Grateful Dead')
    expect(screen.getByLabelText('Date (optional)')).toHaveValue('1985-09-03')
    expect(
      screen.getByText(
        'Filled in from your folder: the band from its files’ tags, the date from its name.'
      )
    ).toBeInTheDocument()
  })

  it('puts the folder’s files on the left of the setlist once the show is opened', async () => {
    const user = userEvent.setup()
    render(<App />)
    nextShow(sept)
    await choose(user, gdFolder)
    await findShows(user)
    const tracks = await screen.findByRole('table', { name: 'Tracks' })
    expect(within(tracks).getAllByRole('columnheader')[0]).toHaveTextContent('Your file')
    expect(within(tracks).getAllByRole('row')[1]).toHaveTextContent(/^d1t01\.flac/)
    expect(screen.queryByRole('table', { name: 'Folder files' })).toBeNull()
  })

  it('closes the open show and starts over from the new folder', async () => {
    const user = await lookUp(fits)
    await choose(user, gdFolder)
    expect(screen.queryByRole('heading', { name: fits.suggestedTitle })).toBeNull()
    expect(screen.queryByRole('region', { name: 'Open show' })).toBeNull()
    expect(screen.getByLabelText('Band')).toHaveValue('Grateful Dead')
    expect(screen.getByLabelText('Date (optional)')).toHaveValue('1985-09-03')
    nextShow(sept)
    await findShows(user)
    expect(await screen.findByRole('heading', { name: sept.suggestedTitle })).toBeInTheDocument()
  })

  it('clears a typed search when a folder that says nothing about the show is chosen', async () => {
    const user = await lookUp(fits)
    await choose(user, { folder: '/music/misc', files: [{ name: 'a.flac' }] })
    expect(screen.queryByLabelText('Album title')).toBeNull()
    expect(screen.getByLabelText('Date (optional)')).toHaveValue('')
    expect(screen.queryByRole('button', { name: /^Open / })).toBeNull()
    expect(
      within(screen.getByRole('table', { name: 'Folder files' })).getByText('a.flac')
    ).toBeInTheDocument()
  })

  it('updates the search each time a different folder is chosen', async () => {
    const user = userEvent.setup()
    render(<App />)
    nextShow(sept)
    await choose(user, gdFolder)
    await findShows(user)
    await screen.findByRole('heading', { name: sept.suggestedTitle })
    await choose(user, { folder: '/music/ph1997-12-31', files: [{ name: 'a.flac' }] })
    expect(screen.getByLabelText('Band')).toHaveValue('Phish')
    expect(screen.getByLabelText('Date (optional)')).toHaveValue('1997-12-31')
  })

  it('clears the previous folder’s search when the new folder says nothing about the show', async () => {
    const user = userEvent.setup()
    render(<App />)
    nextShow(sept)
    await choose(user, gdFolder)
    await findShows(user)
    await screen.findByRole('heading', { name: sept.suggestedTitle })
    await choose(user, { folder: '/music/misc', files: [{ name: 'a.flac' }] })
    expect(screen.getByLabelText('Date (optional)')).toHaveValue('')
    expect(screen.queryByText(/^Filled in from your folder/)).toBeNull()
  })

  it('does nothing when the picker is cancelled', async () => {
    const user = userEvent.setup()
    render(<App />)
    mock.api.audio.pickFolder.mockResolvedValueOnce(null)
    await user.click(screen.getByRole('button', { name: 'Choose folder…' }))
    expect(screen.queryByRole('table', { name: 'Folder files' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Choose folder…' })).toBeInTheDocument()
  })

  it('shows an error from the picker', async () => {
    const user = userEvent.setup()
    render(<App />)
    mock.api.audio.pickFolder.mockRejectedValueOnce(new Error('EACCES'))
    await user.click(screen.getByRole('button', { name: 'Choose folder…' }))
    expect(await screen.findByText('EACCES')).toBeInTheDocument()
  })

  it('says when the folder has no audio files', async () => {
    const user = userEvent.setup()
    render(<App />)
    await choose(user, { folder: '/empty', files: [] })
    expect(
      screen.getByText('There are no audio files (FLAC, MP3, AAC, M4A) in that folder.')
    ).toBeInTheDocument()
  })

  it('stops playback when another folder is chosen', async () => {
    const user = userEvent.setup()
    render(<App />)
    await choose(user, { folder: '/music/a', files: [{ name: 'a.flac' }] })
    await user.click(screen.getByRole('button', { name: 'Play a.flac' }))
    await choose(user, { folder: '/music/b', files: [{ name: 'b.flac' }] })
    expect(document.querySelector('audio')!.hasAttribute('src')).toBe(false)
    expect(screen.getByLabelText('Player')).not.toBeVisible()
  })

  it('starts the steps over once every file is written, until the show is edited', async () => {
    const user = userEvent.setup()
    render(<App />)
    await choose(user, { folder: '/music/show', files: [{ name: '01.flac', tags: {} }] })
    await search(user, fits)
    const progress = screen.getByRole('list', { name: 'Progress' })
    expect(progress).toHaveTextContent('Ready to write')
    mock.api.audio.write.mockResolvedValueOnce([{ file: '01.flac', ok: true }])
    await user.click(screen.getByRole('button', { name: /^Write \d+ fields to 1 file$/ }))
    await user.click(screen.getByRole('button', { name: 'Write anyway' }))
    expect(await within(progress).findByText('Tagged! Choose the next show')).toBeInTheDocument()
    expect(progress).not.toHaveTextContent('Ready to write')
    await user.type(screen.getByLabelText('Title of track 1'), '!')
    expect(progress).toHaveTextContent('Ready to write')
  })

  it('keeps the steps when a file fails to write', async () => {
    const user = userEvent.setup()
    render(<App />)
    await choose(user, { folder: '/music/show', files: [{ name: '01.flac', tags: {} }] })
    await search(user, fits)
    mock.api.audio.write.mockResolvedValueOnce([{ file: '01.flac', ok: false, error: 'EBUSY' }])
    await user.click(screen.getByRole('button', { name: /^Write \d+ fields to 1 file$/ }))
    await user.click(screen.getByRole('button', { name: 'Write anyway' }))
    await screen.findByText(/1 failed/)
    expect(screen.getByRole('list', { name: 'Progress' })).toHaveTextContent('Ready to write')
  })

  it('locks the folder button while tags are being written', async () => {
    const user = userEvent.setup()
    render(<App />)
    await choose(user, { folder: '/music/show', files: [{ name: '01.flac', tags: {} }] })
    await search(user, fits)
    const pending = deferred<unknown>()
    mock.api.audio.write.mockReturnValueOnce(pending.promise)
    await user.click(screen.getByRole('button', { name: /^Write \d+ fields to 1 file$/ }))
    await user.click(screen.getByRole('button', { name: 'Write anyway' }))
    expect(screen.getByRole('button', { name: 'Choose folder…' })).toBeDisabled()
    await act(async () => pending.resolve([{ file: '01.flac', ok: true }]))
    expect(screen.getByRole('button', { name: 'Choose folder…' })).toBeEnabled()
  })

  it('offers Reload only once a folder is open', async () => {
    const user = userEvent.setup()
    render(<App />)
    await act(async () => {})
    expect(screen.queryByRole('button', { name: 'Reload' })).toBeNull()
    await choose(user, { folder: '/music/show', files: [{ name: 'a.flac' }] })
    expect(screen.getByRole('button', { name: 'Reload' })).toBeEnabled()
  })

  it('reloads the folder’s files and keeps the open show', async () => {
    const user = userEvent.setup()
    render(<App />)
    await choose(user, { folder: '/music/show', files: [{ name: '01.flac', tags: {} }] })
    await search(user, fits)
    mock.api.audio.rescan.mockResolvedValueOnce({
      folder: '/music/show',
      files: [
        { name: '01.flac', tags: {} },
        { name: '02.flac', tags: {} }
      ]
    })
    await user.click(screen.getByRole('button', { name: 'Reload' }))
    expect(mock.api.audio.rescan).toHaveBeenCalledOnce()
    expect((await screen.findAllByText('02.flac')).length).toBeGreaterThan(0)
    expect(screen.getByRole('heading', { name: fits.suggestedTitle })).toBeInTheDocument()
    expect(mock.api.setlist.open).toHaveBeenCalledOnce()
    // The new file's fields start ticked, like the others'.
    expect(
      screen.getByRole('button', { name: /^Write \d+ fields to 2 files$/ })
    ).toBeInTheDocument()
  })

  it('shows why the folder couldn’t be reloaded, and clears it on success', async () => {
    const user = userEvent.setup()
    render(<App />)
    await choose(user, { folder: '/music/show', files: [{ name: 'a.flac' }] })
    mock.api.audio.rescan.mockRejectedValueOnce(new Error('ENOENT: the folder is gone'))
    await user.click(screen.getByRole('button', { name: 'Reload' }))
    expect(await screen.findByText(/the folder is gone/)).toBeInTheDocument()
    mock.api.audio.rescan.mockResolvedValueOnce({
      folder: '/music/show',
      files: [{ name: 'a.flac' }]
    })
    await user.click(screen.getByRole('button', { name: 'Reload' }))
    await waitFor(() => expect(screen.queryByText(/the folder is gone/)).toBeNull())
  })
})

describe('App: recent folders', () => {
  const recentMenu = (): HTMLSelectElement =>
    screen.getByRole('combobox', { name: 'Recent folders' })

  it('offers no menu until a folder has been opened', async () => {
    render(<App />)
    await act(async () => {})
    expect(mock.api.audio.recentFolders).toHaveBeenCalledOnce()
    expect(screen.queryByRole('combobox', { name: 'Recent folders' })).toBeNull()
  })

  it('lists folders opened before, by name and location', async () => {
    // A drive's root (e.g. a whole SD card on Windows) has no location to show.
    mock.api.audio.recentFolders.mockResolvedValue([
      '/music/gd77-05-08',
      '/music/gd85-09-03',
      'M:\\'
    ])
    render(<App />)
    await screen.findByRole('combobox', { name: 'Recent folders' })
    expect(
      within(recentMenu())
        .getAllByRole('option')
        .map((o) => o.textContent)
    ).toEqual(['Recent folders…', 'gd77-05-08  —  /music', 'gd85-09-03  —  /music', 'M:'])
  })

  it('reopens a recent folder without the picker, and fills in the search for its show', async () => {
    const user = userEvent.setup()
    mock.api.audio.recentFolders.mockResolvedValue(['/music/gd77-05-08'])
    mock.api.audio.openRecent.mockResolvedValueOnce({
      folder: '/music/gd77-05-08',
      files: [{ name: '01.flac' }]
    })
    nextShow(fits)
    render(<App />)
    await user.selectOptions(
      await screen.findByRole('combobox', { name: 'Recent folders' }),
      '/music/gd77-05-08'
    )
    await waitFor(() => expect(screen.getByLabelText('Date (optional)')).toHaveValue('1977-05-08'))
    expect(mock.api.setlist.findArtists).not.toHaveBeenCalled()
    await findShows(user)
    await screen.findByRole('heading', { name: fits.suggestedTitle })
    expect(mock.api.audio.openRecent).toHaveBeenCalledWith('/music/gd77-05-08')
    expect(mock.api.audio.pickFolder).not.toHaveBeenCalled()
    expect(mock.api.setlist.shows).toHaveBeenCalledWith(GD.mbid, { date: '1977-05-08' })
    // The open folder isn't offered again.
    expect(screen.queryByRole('combobox', { name: 'Recent folders' })).toBeNull()
  })

  it('lets go of focus once a recent folder is picked, so the menu isn’t left highlighted', async () => {
    const user = userEvent.setup()
    mock.api.audio.recentFolders.mockResolvedValue(['/music/gd77-05-08', '/music/gd85-09-03'])
    mock.api.audio.openRecent.mockResolvedValueOnce({
      folder: '/music/gd77-05-08',
      files: [{ name: '01.flac' }]
    })
    render(<App />)
    const menu = await screen.findByRole('combobox', { name: 'Recent folders' })
    await user.click(menu)
    expect(menu).toHaveFocus()
    await user.selectOptions(menu, '/music/gd77-05-08')
    await screen.findByText('/music/gd77-05-08')
    // Still offered (the other folder), but no longer focused.
    expect(screen.getByRole('combobox', { name: 'Recent folders' })).toBe(menu)
    expect(menu).not.toHaveFocus()
  })

  it('does nothing when the menu’s placeholder is chosen', async () => {
    mock.api.audio.recentFolders.mockResolvedValue(['/music/a'])
    render(<App />)
    fireEvent.change(await screen.findByRole('combobox', { name: 'Recent folders' }), {
      target: { value: '' }
    })
    expect(mock.api.audio.openRecent).not.toHaveBeenCalled()
  })

  it('hides the menu’s focus highlight after a click, but not for the keyboard', async () => {
    const user = userEvent.setup()
    mock.api.audio.recentFolders.mockResolvedValue(['/music/a'])
    render(<App />)
    const menu = await screen.findByRole('combobox', { name: 'Recent folders' })
    // Opened with the mouse and closed on "Recent folders…" (which, already
    // selected, fires no change): still focused, but marked so index.css
    // shows no highlight.
    await user.click(menu)
    expect(menu).toHaveFocus()
    expect(menu).toHaveAttribute('data-pointer')
    // A key brings the highlight back; so does tabbing in afresh.
    await user.keyboard('{ArrowUp}')
    expect(menu).not.toHaveAttribute('data-pointer')
    await user.click(menu)
    await user.tab()
    await user.tab({ shift: true })
    expect(menu).toHaveFocus()
    expect(menu).not.toHaveAttribute('data-pointer')
  })

  it('refreshes the menu after a folder is chosen', async () => {
    const user = userEvent.setup()
    mock.api.audio.recentFolders
      .mockResolvedValueOnce([])
      .mockResolvedValue(['/music/new', '/music/older'])
    render(<App />)
    mock.api.audio.pickFolder.mockResolvedValueOnce({ folder: '/music/new', files: [] })
    await user.click(screen.getByRole('button', { name: 'Choose folder…' }))
    await screen.findByRole('combobox', { name: 'Recent folders' })
    expect(within(recentMenu()).getAllByRole('option')).toHaveLength(2)
  })

  it('shows why a recent folder couldn’t be opened', async () => {
    const user = userEvent.setup()
    mock.api.audio.recentFolders.mockResolvedValue(['/music/gone'])
    mock.api.audio.openRecent.mockRejectedValueOnce(
      new Error('The folder “/music/gone” can’t be found any more.')
    )
    render(<App />)
    await user.selectOptions(
      await screen.findByRole('combobox', { name: 'Recent folders' }),
      '/music/gone'
    )
    expect(
      await screen.findByText('The folder “/music/gone” can’t be found any more.')
    ).toBeInTheDocument()
  })

  it('carries on without the menu if the list can’t be read', async () => {
    mock.api.audio.recentFolders.mockRejectedValue(new Error('nope'))
    render(<App />)
    await act(async () => {})
    expect(screen.getByRole('button', { name: 'Choose folder…' })).toBeEnabled()
    expect(screen.queryByText('nope')).toBeNull()
  })
})

describe('setlist.fm API key', () => {
  const keyDialog = () => screen.queryByRole('dialog', { name: 'setlist.fm API key' })

  it('doesn’t ask when a key is set', async () => {
    render(<App />)
    await waitFor(() => expect(mock.api.key.status).toHaveBeenCalled())
    expect(keyDialog()).toBeNull()
  })

  it('asks at startup when there is no key, and saves one', async () => {
    mock.api.key.status.mockResolvedValueOnce({ source: null, encrypted: false })
    mock.api.key.save.mockResolvedValueOnce({ source: 'saved', encrypted: true })
    const user = userEvent.setup()
    render(<App />)
    expect(await screen.findByRole('dialog', { name: 'setlist.fm API key' })).toBeInTheDocument()

    await user.type(screen.getByLabelText('API key'), 'abc-123{Enter}')
    await waitFor(() => expect(keyDialog()).toBeNull())

    // The key button now describes the saved key.
    await user.click(screen.getByRole('button', { name: 'setlist.fm API key' }))
    expect(screen.getByText(/encrypted with your system’s protection/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Remove saved key' })).toBeInTheDocument()
  })

  it('asks when the main process needs a key, without replacing an open dialog', async () => {
    render(<App />)
    await waitFor(() => expect(mock.keyListeners()).toBe(1))
    act(() => mock.emitKeyNeeded('rejected'))
    expect(screen.getByText(/rejected the saved API key/)).toBeInTheDocument()
    act(() => mock.emitKeyNeeded('missing'))
    expect(screen.getByText(/rejected the saved API key/)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Not now' }))
    expect(keyDialog()).toBeNull()
  })

  it('opens from the key button, and stops listening when closed', async () => {
    const user = userEvent.setup()
    const { unmount } = render(<App />)
    await user.click(screen.getByRole('button', { name: 'setlist.fm API key' }))
    expect(screen.getByText(/environment variable/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(keyDialog()).toBeNull()

    unmount()
    expect(mock.keyListeners()).toBe(0)
  })

  it('ignores the startup status if it arrives after closing', async () => {
    const status = deferred<{ source: null; encrypted: boolean }>()
    mock.api.key.status.mockReturnValueOnce(status.promise)
    const { unmount } = render(<App />)
    unmount()
    status.resolve({ source: null, encrypted: false })
    await status.promise
    expect(keyDialog()).toBeNull()
  })
})

describe('help', () => {
  const helpDialog = () => screen.queryByRole('dialog', { name: 'Help' })

  it('opens from the ? button at the top, and closes', async () => {
    const user = userEvent.setup()
    render(<App />)
    await user.click(screen.getByRole('button', { name: 'Help' }))
    expect(helpDialog()).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Close' }))
    expect(helpDialog()).toBeNull()
  })

  it('opens with F1, but other keys don’t', () => {
    render(<App />)
    fireEvent.keyDown(window, { key: 'F2' })
    expect(helpDialog()).toBeNull()
    fireEvent.keyDown(window, { key: 'F1' })
    expect(helpDialog()).toBeInTheDocument()
    // A second F1 keeps it open where it is.
    fireEvent.keyDown(window, { key: 'F1' })
    expect(screen.getAllByRole('dialog', { name: 'Help' })).toHaveLength(1)
  })

  it('opens at a section from a tip', async () => {
    const user = userEvent.setup()
    render(<App />)
    await user.click(screen.getByRole('button', { name: 'Help: Getting started' }))
    expect(screen.getByRole('region', { name: 'Getting started' })).toHaveClass('current')
  })
})
