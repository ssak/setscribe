// @vitest-environment jsdom
// App: finding the show and setlist text files. Setup: test-utils/app-harness.tsx.
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import {
  fits,
  london,
  gdFolder,
  mock,
  GD,
  nextShow,
  sourceBar,
  finder,
  openSearch,
  search,
  choose,
  start
} from './test-utils/app-harness'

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

  it('takes the shnid from a text file’s name, opens that recording, and names it once open', async () => {
    const user = start()
    await choose(user, {
      ...gdFolder,
      setlists: [{ name: 'gd77-05-08.2453.txt', setlist: { tracks: [] } }]
    })
    expect(sourceBar()).toHaveTextContent(
      'Grateful Dead · 1977-05-08 · shnid 2453, from the folder.'
    )
    await openSearch(user)
    expect(within(finder()).getByRole('group', { name: 'Exact recording' })).toHaveTextContent(
      'shnid 2453'
    )
    expect(finder()).toHaveTextContent('the shnid from a text file’s name')
    mock.api.etree.openSource.mockResolvedValueOnce({ ...fits, fromEtree: 1009, fromShnid: 2453 })
    await user.click(within(finder()).getByRole('button', { name: 'Look up shnid' }))
    expect(mock.api.etree.openSource).toHaveBeenCalledWith(2453, 'Grateful Dead')
    await waitFor(() => expect(sourceBar()).toHaveTextContent('etree · shnid 2453'))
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
