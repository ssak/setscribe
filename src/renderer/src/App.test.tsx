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

/** A show's folder, with the band in its tags and the date in its name. */
const gdFolder = {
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

let mock: ReturnType<typeof mockApi>
beforeEach(() => {
  mock = mockApi()
  localStorage.clear()
  // These tests search setlist.fm (etree's search is tested in ShowFinder.test).
  localStorage.setItem('setscribe.search', JSON.stringify('setlistfm'))
})

const GD = { mbid: '6faa7ca7-0d99-4a5e-bfa6-1fd5037520c6', name: 'Grateful Dead' }
type User = ReturnType<typeof userEvent.setup>

/**
 * Makes the finder's next exact-date search return one show that opens as `result`.
 *
 * @param result - The show.
 */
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

const sourceBar = (): HTMLElement =>
  screen.getByRole('region', { name: 'Where the new tags come from' })
const finder = (): HTMLElement => screen.getByRole('dialog', { name: 'Find the show' })

/**
 * Opens the setlist.fm search, from wherever it's offered.
 *
 * @param user - The user-event instance.
 */
async function openSearch(user: User): Promise<void> {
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
async function search(user: User, result: LookupResult): Promise<void> {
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
async function choose(
  user: User,
  folder: { folder: string; files: unknown[]; setlists?: unknown[]; convertible?: unknown }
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
function start(): User {
  render(<App />)
  return userEvent.setup()
}

// ---------------------------------------------------------------------------

describe('App: before a folder is opened', () => {
  it('points to Choose folder, the only way to start', () => {
    start()
    const panel = screen.getByRole('region', { name: 'Start' })
    expect(panel).toHaveTextContent('Use Choose folder… at the top.')
    // The header's button is the only one that chooses a folder.
    expect(screen.getAllByRole('button', { name: /folder…$/ })).toHaveLength(1)
    // Searching needs a folder to tag.
    expect(screen.queryByRole('button', { name: /Find the show/ })).toBeNull()
    expect(screen.queryByRole('table', { name: 'Tracks' })).toBeNull()
  })
})

describe('App: opening a folder', () => {
  it('shows its files’ own tags straight away, ready to type over', async () => {
    const user = start()
    await choose(user, gdFolder)
    expect(sourceBar()).toHaveTextContent('Tag Source')
    expect(sourceBar()).toHaveTextContent('Grateful Dead · 1977-05-08, from the folder.')
    expect(screen.getByLabelText('Title of track 1')).toHaveValue('tuning')
    expect(screen.getByLabelText('Title of track 2')).toHaveValue('Minglewood')
    expect(screen.getByLabelText('Shared artist')).toHaveValue('Grateful Dead')
    expect(screen.getByLabelText('Shared genre')).toHaveValue('Rock')
    expect(screen.getByRole('heading', { name: '2 files' })).toBeInTheDocument()
    // The search is filled in but not run.
    expect(mock.api.setlist.findArtists).not.toHaveBeenCalled()
  })

  it('starts over from the next folder, closing what was open', async () => {
    const user = start()
    await choose(user, gdFolder)
    await user.type(screen.getByLabelText('Title of track 1'), '!')
    await choose(user, {
      folder: '/music/misc',
      files: [{ name: 'a.flac', title: 'A song', tags: {} }]
    })
    expect(screen.getByLabelText('Title of track 1')).toHaveValue('A song')
    expect(screen.getAllByLabelText(/^Title of track/)).toHaveLength(1)
  })

  it('does nothing when the picker is cancelled, and shows its errors', async () => {
    const user = start()
    mock.api.audio.pickFolder.mockResolvedValueOnce(null)
    await user.click(screen.getByRole('button', { name: 'Choose folder…' }))
    expect(screen.queryByRole('table', { name: 'Tracks' })).toBeNull()
    mock.api.audio.pickFolder.mockRejectedValueOnce(new Error('EACCES'))
    await user.click(screen.getByRole('button', { name: 'Choose folder…' }))
    expect(await screen.findByText('EACCES')).toBeInTheDocument()
  })

  it('says when the folder has no audio files', async () => {
    const user = start()
    await choose(user, { folder: '/empty', files: [] })
    expect(
      screen.getByText('There are no audio files (FLAC, MP3, AAC, M4A) in that folder.')
    ).toBeInTheDocument()
    expect(screen.queryByRole('table', { name: 'Tracks' })).toBeNull()
  })

  it('stops playback when another folder is chosen', async () => {
    const user = start()
    await choose(user, gdFolder)
    await user.click(screen.getByRole('button', { name: 'Play d1t01.flac' }))
    await choose(user, { folder: '/music/b', files: [{ name: 'b.flac', tags: {} }] })
    expect(document.querySelector('audio')!.hasAttribute('src')).toBe(false)
  })

  it('reloads the files, keeping the edits, and shows why it couldn’t', async () => {
    const user = start()
    await choose(user, gdFolder)
    await user.type(screen.getByLabelText('Title of track 2'), ' Blues')
    mock.api.audio.rescan.mockResolvedValueOnce({
      ...gdFolder,
      files: [...gdFolder.files, { name: 'd1t03.flac', tags: {} }]
    })
    await user.click(screen.getByRole('button', { name: /Reload/ }))
    expect(await screen.findByText('d1t03.flac')).toBeInTheDocument()
    expect(screen.getByLabelText('Title of track 2')).toHaveValue('Minglewood Blues')

    mock.api.audio.rescan.mockRejectedValueOnce(new Error('ENOENT: the folder is gone'))
    await user.click(screen.getByRole('button', { name: /Reload/ }))
    expect(await screen.findByText('ENOENT: the folder is gone')).toBeInTheDocument()
  })

  it('locks the folder buttons while tags are being written', async () => {
    const user = start()
    // An album title is needed before writing.
    await choose(user, {
      ...gdFolder,
      files: gdFolder.files.map((f) => ({ ...f, tags: { ...f.tags, ALBUM: ['Barton Hall'] } }))
    })
    const pending = deferred<unknown>()
    mock.api.audio.write.mockReturnValueOnce(pending.promise)
    await user.click(screen.getByRole('button', { name: 'Review & write' }))
    await user.click(screen.getByRole('button', { name: /^Write \d+ fields? to/ }))
    expect(screen.getByRole('button', { name: 'Choose folder…', hidden: true })).toBeDisabled()
    await act(async () => pending.resolve([]))
    expect(screen.getByRole('button', { name: 'Choose folder…', hidden: true })).toBeEnabled()
  })
})

describe('App: searching setlist.fm', () => {
  it('fills the search in from the folder, and opens the show found beside the files', async () => {
    const user = start()
    await choose(user, gdFolder)
    await openSearch(user)
    expect(within(finder()).getByLabelText('Band')).toHaveValue('Grateful Dead')
    expect(within(finder()).getByLabelText('Date (optional)')).toHaveValue('1977-05-08')
    expect(finder()).toHaveTextContent('Filled in from your folder')
    nextShow(fits)
    await user.click(within(finder()).getByRole('button', { name: 'Find shows' }))
    await waitFor(() => expect(sourceBar()).toHaveTextContent('setlist.fm'))
    expect(mock.api.setlist.shows).toHaveBeenCalledWith(GD.mbid, { date: '1977-05-08' })
    expect(screen.getByLabelText('Title of track 1')).toHaveValue('Minglewood')
    expect(
      within(screen.getByLabelText('Title of track 1').closest('tr')!).getByText('d1t01.flac')
    ).toBeInTheDocument()
    expect(screen.getByLabelText('Shared album')).toHaveValue(fits.suggestedTitle)
    // setlist.fm knows no genre, so the files' is kept.
    expect(screen.getByLabelText('Shared genre')).toHaveValue('Rock')
  })

  it('keeps the search while closed, and closes with Close or Escape', async () => {
    const user = start()
    await choose(user, gdFolder)
    await openSearch(user)
    await user.clear(within(finder()).getByLabelText('Band'))
    await user.type(within(finder()).getByLabelText('Band'), 'Phish')
    await user.click(within(finder()).getByRole('button', { name: 'Close' }))
    expect(screen.queryByRole('dialog', { name: 'Find the show' })).toBeNull()
    await openSearch(user)
    expect(within(finder()).getByLabelText('Band')).toHaveValue('Phish')
    fireEvent(finder(), new Event('cancel', { cancelable: true }))
    expect(screen.queryByRole('dialog', { name: 'Find the show' })).toBeNull()
  })

  it('opens nothing until a show is chosen when several match', async () => {
    const user = start()
    await choose(user, gdFolder)
    mock.api.setlist.findArtists.mockResolvedValueOnce({ exact: GD, candidates: [] })
    mock.api.setlist.shows.mockResolvedValueOnce([
      {
        id: 'a',
        date: '1977-05-08',
        artist: 'GD',
        venue: 'Barton Hall',
        city: 'Ithaca',
        songCount: 2
      },
      {
        id: 'b',
        date: '1977-05-08',
        artist: 'GD',
        venue: 'Elsewhere',
        city: 'Nowhere',
        songCount: 2
      }
    ])
    await openSearch(user)
    // The folder fills in the band and date.
    await user.click(within(finder()).getByRole('button', { name: 'Find shows' }))
    const open = await within(finder()).findAllByRole('button', { name: /^Open / })
    // Still the files' own tags until a show is opened.
    expect(mock.api.setlist.open).not.toHaveBeenCalled()
    expect(screen.getByLabelText('Title of track 1')).toHaveValue('tuning')
    mock.api.setlist.open.mockResolvedValueOnce(fits)
    await user.click(open[0])
    await waitFor(() => expect(sourceBar()).toHaveTextContent('Barton Hall'))
  })

  it('asks for the album title when the suggested one doesn’t fit, and uses the one confirmed', async () => {
    const user = start()
    await choose(user, gdFolder)
    await search(user, london)
    const prompt = screen.getByRole('dialog', { name: 'Album title' })
    const input = within(prompt).getByRole('textbox')
    expect(input).toHaveValue(london.suggestedTitle)
    await user.clear(input)
    await user.type(input, '1972-04-07 Wembley Empire Pool - London, UK{Enter}')
    expect(screen.getByLabelText('Shared album')).toHaveValue(
      '1972-04-07 Wembley Empire Pool - London, UK'
    )
  })

  it('leaves the title empty, and says so, when the prompt is cancelled', async () => {
    const user = start()
    await choose(user, gdFolder)
    await search(user, london)
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.getByLabelText('Shared album')).toHaveValue('')
    expect(screen.getByText('Set an album title to export this show.')).toBeInTheDocument()
  })
})

describe('App: setlist text files', () => {
  const taped = {
    ...gdFolder,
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

  it('opens the best file straight away, and fills the tags in from it', async () => {
    const user = start()
    await choose(user, taped)
    expect(sourceBar()).toHaveTextContent('Opens gd77-05-08.txt, which lists 2 tracks.')
    await user.click(screen.getByRole('button', { name: /^Open text file/ }))
    expect(mock.api.audio.pickSetlist).not.toHaveBeenCalled()
    await waitFor(() => expect(sourceBar()).toHaveTextContent('from gd77-05-08.txt'))
    expect(screen.getByLabelText('Shared album')).toHaveValue('1977-05-08 Barton Hall - Ithaca, NY')
    expect(screen.getByLabelText('Title of track 1')).toHaveValue('New Minglewood Blues')
    expect(screen.getByLabelText('Shared genre')).toHaveValue('Rock')
  })

  it('lets another file be chosen, with the best one selected', async () => {
    const user = start()
    await choose(user, taped)
    await user.click(screen.getByRole('button', { name: /^Open text file/ }))
    await waitFor(() => expect(sourceBar()).toHaveTextContent('from gd77-05-08.txt'))
    const other = {
      name: 'other.txt',
      setlist: { ...taped.setlists[1].setlist, tracks: [{ title: 'Bertha' }, { title: 'Deal' }] }
    }
    mock.api.audio.pickSetlist.mockResolvedValueOnce(other)
    await user.click(within(sourceBar()).getByText('Change source'))
    await user.click(within(sourceBar()).getByRole('button', { name: 'Choose text file…' }))
    expect(mock.api.audio.pickSetlist).toHaveBeenCalledWith('gd77-05-08.txt')
    await waitFor(() => expect(sourceBar()).toHaveTextContent('from other.txt'))
    expect(screen.getByLabelText('Title of track 1')).toHaveValue('Bertha')
  })

  it('selects nothing without a setlist file, and warns if the chosen one lists none', async () => {
    const user = start()
    await choose(user, gdFolder)
    mock.api.audio.pickSetlist.mockResolvedValueOnce({ name: 'notes.txt', setlist: { tracks: [] } })
    await user.click(screen.getByRole('button', { name: /^Open text file/ }))
    expect(mock.api.audio.pickSetlist).toHaveBeenCalledWith(null)
    expect(await screen.findByText('notes.txt doesn’t list a setlist.')).toBeInTheDocument()
    expect(screen.getByLabelText('Title of track 1')).toHaveValue('tuning')
  })

  it('does nothing when cancelled, and shows why a file couldn’t be read', async () => {
    const user = start()
    await choose(user, gdFolder)
    await user.click(screen.getByRole('button', { name: /^Open text file/ }))
    await waitFor(() => expect(mock.api.audio.pickSetlist).toHaveBeenCalledOnce())
    expect(screen.getByLabelText('Title of track 1')).toHaveValue('tuning')
    mock.api.audio.pickSetlist.mockRejectedValueOnce(new Error('EACCES: permission denied'))
    await user.click(screen.getByRole('button', { name: /^Open text file/ }))
    expect(await screen.findByText(/EACCES/)).toBeInTheDocument()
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

  it('reopens a recent folder without the picker, showing its tags', async () => {
    const user = userEvent.setup()
    mock.api.audio.recentFolders.mockResolvedValue(['/music/gd77-05-08'])
    mock.api.audio.openRecent.mockResolvedValueOnce({
      folder: '/music/gd77-05-08',
      files: [{ name: '01.flac', title: 'Bertha', tags: {} }]
    })
    render(<App />)
    await user.selectOptions(
      await screen.findByRole('combobox', { name: 'Recent folders' }),
      '/music/gd77-05-08'
    )
    expect(await screen.findByLabelText('Title of track 1')).toHaveValue('Bertha')
    expect(mock.api.audio.openRecent).toHaveBeenCalledWith('/music/gd77-05-08')
    expect(mock.api.audio.pickFolder).not.toHaveBeenCalled()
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
    await user.click(menu)
    expect(menu).toHaveFocus()
    expect(menu).toHaveAttribute('data-pointer')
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
  const keyDialog = (): HTMLElement | null =>
    screen.queryByRole('dialog', { name: 'setlist.fm API key' })

  it('doesn’t ask when a key is set', async () => {
    render(<App />)
    await waitFor(() => expect(mock.api.key.status).toHaveBeenCalled())
    expect(keyDialog()).toBeNull()
  })

  it('doesn’t ask at startup without a key, only when a setlist.fm search needs one, and saves it', async () => {
    mock.api.key.status.mockResolvedValueOnce({ source: null, encrypted: false })
    mock.api.key.save.mockResolvedValueOnce({ source: 'saved', encrypted: true })
    const user = userEvent.setup()
    render(<App />)
    await waitFor(() => expect(mock.api.key.status).toHaveBeenCalled())
    await act(async () => {})
    expect(keyDialog()).toBeNull()
    // A setlist.fm search without a key: the main process asks for one.
    act(() => mock.emitKeyNeeded('missing'))
    expect(await screen.findByRole('dialog', { name: 'setlist.fm API key' })).toBeInTheDocument()
    await user.type(screen.getByLabelText('API key'), 'abc-123{Enter}')
    await waitFor(() => expect(keyDialog()).toBeNull())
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
  const helpDialog = (): HTMLElement | null => screen.queryByRole('dialog', { name: 'Help' })

  it('opens from the ? button at the top, and closes', async () => {
    const user = userEvent.setup()
    render(<App />)
    await user.click(screen.getByRole('button', { name: 'Help' }))
    expect(helpDialog()).toBeInTheDocument()
    await user.click(within(helpDialog()!).getByRole('button', { name: 'Close' }))
    expect(helpDialog()).toBeNull()
  })

  it('opens with F1, but other keys don’t', () => {
    render(<App />)
    fireEvent.keyDown(window, { key: 'F2' })
    expect(helpDialog()).toBeNull()
    fireEvent.keyDown(window, { key: 'F1' })
    expect(helpDialog()).toBeInTheDocument()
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

describe('App: converting SHN and other formats', () => {
  const shnFolder = {
    folder: '/music/gd84-12-29',
    files: [],
    convertible: {
      files: [
        { name: 'd1t01.shn', format: 'shn' },
        { name: 'd1t02.shn', format: 'shn' }
      ],
      about: { sampleRate: 44100, channels: 2, bits: 16 }
    }
  }
  const converted = {
    folder: '/music/gd84-12-29',
    files: [
      { name: 'd1t01.flac', title: 'Bertha', tags: {} },
      { name: 'd1t02.flac', title: 'Deal', tags: {} }
    ]
  }

  it('offers to convert a folder of only SHN files, then opens the new files to tag', async () => {
    const user = start()
    await choose(user, shnFolder)
    const panel = screen.getByRole('region', { name: 'Convert files' })
    expect(panel).toHaveTextContent('2 SHN files')
    expect(screen.queryByText(/There are no audio files/)).toBeNull()

    const reply = deferred<unknown[]>()
    mock.api.audio.convert.mockReturnValue(reply.promise)
    await user.click(within(panel).getByRole('button', { name: 'Convert 2 files' }))
    // The folder can't be changed meanwhile.
    expect(screen.getByRole('button', { name: 'Choose folder…' })).toBeDisabled()
    await act(async () =>
      reply.resolve([
        { file: 'd1t01.shn', ok: true, output: 'd1t01.flac', checksum: 'none', moved: true },
        { file: 'd1t02.shn', ok: true, output: 'd1t02.flac', checksum: 'none', moved: true }
      ])
    )
    expect(screen.getByRole('button', { name: 'Choose folder…' })).toBeEnabled()

    mock.api.audio.rescan.mockResolvedValueOnce(converted)
    await user.click(within(panel).getByRole('button', { name: 'Show the converted files' }))
    expect(await screen.findByLabelText('Title of track 1')).toHaveValue('Bertha')
    expect(screen.queryByRole('region', { name: 'Convert files' })).toBeNull()
    // Without a text file listing the tracks, the search opens, filled in from the folder's name.
    await waitFor(() => expect(finder()).toBeInTheDocument())
    expect(within(finder()).getByLabelText('Band')).toHaveValue('Grateful Dead')
    expect(within(finder()).getByLabelText('Date (optional)')).toHaveValue('1984-12-29')
    expect(mock.api.setlist.findArtists).not.toHaveBeenCalled()
  })

  it('fills the tags in from a text file listing the tracks, once converted', async () => {
    const user = start()
    await choose(user, shnFolder)
    mock.api.audio.convert.mockResolvedValue([
      { file: 'd1t01.shn', ok: true, output: 'd1t01.flac', checksum: 'ok', moved: true },
      { file: 'd1t02.shn', ok: true, output: 'd1t02.flac', checksum: 'ok', moved: true }
    ])
    await user.click(screen.getByRole('button', { name: 'Convert 2 files' }))
    mock.api.audio.rescan.mockResolvedValueOnce({
      ...converted,
      setlists: [
        {
          name: 'gd84-12-29.txt',
          setlist: {
            artist: 'Grateful Dead',
            date: '1984-12-29',
            venue: 'Civic Center',
            city: 'San Francisco',
            state: 'CA',
            tracks: [
              { title: 'Shakedown Street', disc: 1, track: 1 },
              { title: 'Mama Tried', disc: 1, track: 2 }
            ]
          }
        }
      ]
    })
    await user.click(screen.getByRole('button', { name: 'Show the converted files' }))
    await waitFor(() => expect(sourceBar()).toHaveTextContent('from gd84-12-29.txt'))
    // No file chooser: the text file was opened straight away, and the search stays closed.
    expect(mock.api.audio.pickSetlist).not.toHaveBeenCalled()
    expect(screen.queryByRole('dialog', { name: 'Find the show' })).toBeNull()
    expect(screen.getByLabelText('Title of track 1')).toHaveValue('Shakedown Street')
    expect(screen.getByLabelText('Title of track 2')).toHaveValue('Mama Tried')
    expect(screen.getByLabelText('Shared album')).toHaveValue(
      '1984-12-29 Civic Center - San Francisco, CA'
    )
  })

  it('still says there’s no audio when nothing can be converted either', async () => {
    const user = start()
    await choose(user, { folder: '/music/empty', files: [] })
    expect(screen.getByText(/There are no audio files/)).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Convert files' })).toBeNull()
  })

  it('stays put if the folder can’t be read again', async () => {
    const user = start()
    await choose(user, shnFolder)
    mock.api.audio.convert.mockResolvedValue([{ file: 'd1t01.shn', ok: false, error: 'Bad.' }])
    await user.click(screen.getByRole('button', { name: 'Convert 2 files' }))
    mock.api.audio.rescan.mockRejectedValueOnce(new Error('gone'))
    await user.click(screen.getByRole('button', { name: 'Close' }))
    expect(screen.queryByRole('table', { name: 'Tracks' })).toBeNull()
  })

  it('doesn’t open the search when nothing converted', async () => {
    const user = start()
    await choose(user, shnFolder)
    mock.api.audio.convert.mockResolvedValue([{ file: 'd1t01.shn', ok: false, error: 'Bad.' }])
    await user.click(screen.getByRole('button', { name: 'Convert 2 files' }))
    mock.api.audio.rescan.mockResolvedValueOnce(converted)
    await user.click(screen.getByRole('button', { name: 'Close' }))
    expect(await screen.findByLabelText('Title of track 1')).toHaveValue('Bertha')
    expect(screen.queryByRole('dialog', { name: 'Find the show' })).toBeNull()
  })

  it('notes SHN files beside other audio, and converts them in a dialog', async () => {
    const user = start()
    await choose(user, {
      folder: '/music/gd84',
      files: [{ name: 'd1t01.flac', title: 'Bertha', tags: {} }],
      convertible: {
        files: [
          { name: 'd1t01.shn', format: 'shn' },
          { name: 'd1t02.shn', format: 'shn' }
        ]
      }
    })
    // d1t01.shn already has its FLAC, so only one file is left to convert.
    const note = screen.getByText(/1 SHN file here can’t be played or tagged/)
    await user.click(within(note).getByRole('button', { name: 'Convert…' }))
    const dialog = screen.getByRole('dialog', { name: 'Convert to FLAC or MP3' })
    await user.click(within(dialog).getByRole('button', { name: 'Not now' }))
    expect(screen.queryByRole('dialog', { name: 'Convert to FLAC or MP3' })).toBeNull()

    await user.click(within(note).getByRole('button', { name: 'Convert…' }))
    const reply = deferred<unknown[]>()
    mock.api.audio.convert.mockReturnValue(reply.promise)
    await user.click(screen.getByRole('button', { name: 'Convert 1 file' }))
    // Escape doesn't close it while converting.
    fireEvent(screen.getByRole('dialog'), new Event('cancel', { cancelable: true }))
    expect(screen.getByRole('dialog', { name: 'Convert to FLAC or MP3' })).toBeInTheDocument()
    await act(async () =>
      reply.resolve([{ file: 'd1t02.shn', ok: true, output: 'd1t02.flac', checksum: 'none' }])
    )
    mock.api.audio.rescan.mockResolvedValueOnce(converted)
    await user.click(screen.getByRole('button', { name: 'Show the converted files' }))
    expect(await screen.findByLabelText('Title of track 2')).toHaveValue('Deal')
    expect(screen.queryByRole('dialog', { name: 'Convert to FLAC or MP3' })).toBeNull()
  })

  it('closes the dialog with Escape when not converting', async () => {
    const user = start()
    await choose(user, {
      folder: '/music/gd84',
      files: [{ name: 'a.flac', title: 'A', tags: {} }],
      convertible: { files: [{ name: 'b.shn', format: 'shn' }] }
    })
    await user.click(screen.getByRole('button', { name: 'Convert…' }))
    fireEvent(screen.getByRole('dialog'), new Event('cancel', { cancelable: true }))
    expect(screen.queryByRole('dialog', { name: 'Convert to FLAC or MP3' })).toBeNull()
  })
})
