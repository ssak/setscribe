// @vitest-environment jsdom
// TagEditor: sources, the table, columns, shared values, problems and lining up. Setup: test-utils/editor-harness.tsx.
import { act, fireEvent, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import type { AudioFolder } from '../../../shared/types'
import {
  ALBUM,
  album,
  files,
  mock,
  sources,
  open,
  trackRow,
  tracks,
  headers,
  review,
  writeButton,
  setlistShow
} from '../test-utils/editor-harness'

describe('TagEditor: where the new tags come from', () => {
  it('offers setlist.fm, a text file or tagging by hand while the tags are the files’ own', async () => {
    const user = open({
      result: { ...setlistShow, fromFolder: 'gd77-05-08' },
      searchHint: 'Grateful Dead · 1977-05-08, from the folder.',
      textHint: 'Opens gd77.txt, which lists 3 tracks.'
    })
    const bar = screen.getByRole('region', { name: 'Where the new tags come from' })
    expect(bar).toHaveTextContent('Grateful Dead · 1977-05-08, from the folder.')
    expect(bar).toHaveTextContent('Opens gd77.txt, which lists 3 tracks.')
    expect(bar).toHaveTextContent('Or just type over the files’ own tags below.')
    expect(within(bar).queryByRole('button', { name: /Tag manually/ })).toBeNull()
    await user.click(within(bar).getByRole('button', { name: /^Find the show/ }))
    expect(sources.onSearch).toHaveBeenCalledOnce()
    // The card opens the likely text file itself, without a file chooser.
    await user.click(within(bar).getByRole('button', { name: /^Open text file/ }))
    expect(sources.onText).toHaveBeenCalledWith(false)
  })

  it('says which show is in use, with a menu to change the source', async () => {
    const user = open()
    const bar = screen.getByRole('region', { name: 'Where the new tags come from' })
    expect(bar).toHaveTextContent('setlist.fm')
    expect(bar).toHaveTextContent('Grateful Dead · 1977-05-08')
    expect(bar).toHaveTextContent('Barton Hall · Ithaca, NY · 3 songs')
    await user.click(within(bar).getByText('Change source'))
    await user.click(within(bar).getByRole('button', { name: 'Choose text file…' }))
    expect(sources.onText).toHaveBeenCalledWith(true)
  })

  it('names the text file the show came from, and shows why a chosen file couldn’t be used', async () => {
    sources.onText
      .mockResolvedValueOnce('notes.txt doesn’t list a setlist.')
      .mockResolvedValueOnce(undefined)
    const user = open({ result: { ...setlistShow, fromFolder: 'f', fromText: 'gd77.txt' } })
    const bar = screen.getByRole('region', { name: 'Where the new tags come from' })
    expect(bar).toHaveTextContent('Text file')
    expect(bar).toHaveTextContent('from gd77.txt')
    await user.click(within(bar).getByText('Change source'))
    await user.click(within(bar).getByRole('button', { name: 'Choose text file…' }))
    expect(await screen.findByText('notes.txt doesn’t list a setlist.')).toHaveAttribute(
      'role',
      'alert'
    )
    await user.click(within(bar).getByRole('button', { name: 'Choose text file…' }))
    await act(async () => {})
    expect(screen.queryByText('notes.txt doesn’t list a setlist.')).toBeNull()
  })

  it('says when the show came from etree', () => {
    open({ result: { ...setlistShow, fromEtree: 2613 } })
    const bar = screen.getByRole('region', { name: 'Where the new tags come from' })
    expect(bar).toHaveTextContent('etree')
    expect(bar).not.toHaveTextContent('setlist.fm')
  })

  it('names an unknown show for lack of an artist or date', () => {
    open({ album: { ...album, artist: '', date: ' ' } })
    expect(screen.getByRole('region', { name: 'Where the new tags come from' })).toHaveTextContent(
      'Unknown show'
    )
  })
})

describe('TagEditor: the table', () => {
  it('puts each file on the left of the track written to it', () => {
    open()
    expect(headers().slice(0, 4)).toEqual([
      'Your files · folder order',
      'Tags to write',
      'File',
      'Reorder'
    ])
    expect(within(trackRow(1)).getByText('01.flac')).toBeInTheDocument()
    expect(within(trackRow(2)).getByText('gd77d1t02.flac')).toBeInTheDocument()
    expect(within(trackRow(3)).getByText('Can’t read: Not a FLAC file')).toBeInTheDocument()
    const extra = screen.getByText('No track for this file, so it won’t be tagged').closest('tr')!
    expect(within(extra).getByText('extra.flac')).toBeInTheDocument()
  })

  it('shows the default columns beside the files', () => {
    open()
    expect(headers()).toEqual([
      'Your files · folder order',
      'Tags to write',
      'File',
      'Reorder',
      'Title',
      'Track',
      'Track total',
      'Disc',
      'Disc total',
      'Album',
      'Artist',
      'Album artist',
      'Date',
      'Actions'
    ])
  })

  it('shows each file’s format, and a note when its name says otherwise', () => {
    open({
      folder: {
        folder: '/f',
        files: [
          { name: '01.m4a', format: 'mp4', codec: 'ALAC (M4A)', tags: {} },
          {
            name: '02.mp3',
            format: 'flac',
            codec: 'FLAC',
            note: 'Named .mp3 but contains FLAC audio.',
            tags: {}
          }
        ]
      }
    })
    expect(within(trackRow(1)).getByText('ALAC (M4A)')).toHaveClass('codec')
    expect(within(trackRow(2)).getByText('Named .mp3 but contains FLAC audio.')).toBeInTheDocument()
  })

  it('says when a track has no file in its position', () => {
    open({ folder: { folder: '/f', files: [{ name: '1.flac', tags: {} }] } })
    expect(within(trackRow(2)).getByText('No file in this position')).toBeInTheDocument()
  })

  it('highlights a new value that differs from the file’s, with the old one struck through', () => {
    open()
    const title = screen.getByLabelText('Title of track 1').closest('td')!
    expect(title).toHaveClass('changed')
    expect(within(title).getByText('Wrong title')).toHaveClass('was')
    const artist = screen.getByLabelText('Artist of track 1').closest('td')!
    expect(artist).not.toHaveClass('changed')
    const date = screen.getByLabelText('Date of track 2').closest('td')!
    expect(within(date).getByText('empty')).toBeInTheDocument()
    // An unreadable file has nothing to compare with.
    expect(screen.getByLabelText('Title of track 3').closest('td')).not.toHaveClass('changed')
  })

  it('edits a title, a disc and a row’s own artist', async () => {
    const user = open()
    await user.clear(screen.getByLabelText('Title of track 2'))
    await user.type(screen.getByLabelText('Title of track 2'), 'Loser (take 2)')
    fireEvent.change(screen.getByLabelText('Disc of track 2'), { target: { value: '2' } })
    await user.clear(screen.getByLabelText('Artist of track 2'))
    await user.type(screen.getByLabelText('Artist of track 2'), 'Jerry Garcia')
    expect(screen.getByLabelText('Title of track 2')).toHaveValue('Loser (take 2)')
    expect(screen.getByLabelText('Disc of track 2')).toHaveValue(2)
    expect(screen.getByLabelText('Artist of track 2')).toHaveValue('Jerry Garcia')
    expect(screen.getByLabelText('Artist of track 1')).toHaveValue('Grateful Dead')
    // The shared artist now differs between rows.
    expect(screen.getByLabelText('Shared artist')).toHaveAttribute(
      'placeholder',
      'Mixed: the rows differ'
    )
    // Typing the album's value again makes the row follow the album.
    await user.clear(screen.getByLabelText('Artist of track 2'))
    await user.type(screen.getByLabelText('Artist of track 2'), 'Grateful Dead')
    expect(screen.getByLabelText('Shared artist')).toHaveValue('Grateful Dead')
  })

  it('keeps a disc of at least 1', async () => {
    const user = open()
    await user.clear(screen.getByLabelText('Disc of track 1'))
    expect(screen.getByLabelText('Disc of track 1')).toHaveValue(1)
  })

  it('moves a track beside another file, and inserts, duplicates, deletes and adds tracks', async () => {
    const user = open()
    screen.getByRole('button', { name: 'Reorder track 2' }).focus()
    await user.keyboard('{ArrowUp}')
    expect(screen.getByLabelText('Title of track 1')).toHaveValue('Loser')
    expect(within(trackRow(1)).getByText('01.flac')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Insert a track above track 1' }))
    expect(screen.getByLabelText('Title of track 1')).toHaveValue('')
    expect(screen.getByLabelText('Title of track 1')).toHaveFocus()
    await user.click(screen.getByRole('button', { name: 'Duplicate track 2' }))
    expect(screen.getByLabelText('Title of track 3')).toHaveValue('Loser')
    await user.click(screen.getByRole('button', { name: 'Delete track 1' }))
    expect(screen.getAllByLabelText(/^Title of track/)).toHaveLength(4)
    await user.click(screen.getByRole('button', { name: 'Add track' }))
    expect(screen.getByLabelText('Title of track 5')).toHaveFocus()
  })

  it('moves between titles with Enter and Shift+Enter', async () => {
    const user = open()
    await user.click(screen.getByLabelText('Title of track 1'))
    await user.keyboard('{Enter}')
    expect(screen.getByLabelText('Title of track 2')).toHaveFocus()
    await user.keyboard('{Shift>}{Enter}{/Shift}')
    expect(screen.getByLabelText('Title of track 1')).toHaveFocus()
    await user.click(screen.getByLabelText('Title of track 3'))
    await user.keyboard('{Enter}')
    expect(screen.getByLabelText('Title of track 3')).toHaveFocus()
    // Other keys and modified Enter type as usual.
    await user.keyboard('{Control>}{Enter}{/Control}x')
    expect(screen.getByLabelText('Title of track 3')).toHaveValue('Scarlet Begoniasx')
  })

  it('plays a file from its row, highlights the row, and goes on to the next readable file', async () => {
    const user = open()
    await user.click(screen.getByRole('button', { name: 'Play gd77d1t02.flac' }))
    expect(trackRow(2)).toHaveClass('playing')
    act(() => {
      document.querySelector('audio')!.dispatchEvent(new Event('ended'))
    })
    expect(document.querySelector('audio')!.getAttribute('src')).toBe(
      'setscribe-audio://folder/extra.flac?v=0'
    )
    expect(within(tracks()).getByText('extra.flac').closest('tr')).toHaveClass('playing')
  })
})

describe('TagEditor: columns', () => {
  const menu = async (user: ReturnType<typeof userEvent.setup>): Promise<HTMLElement> => {
    await user.click(screen.getByText(/^Columns · /))
    return screen.getByRole('group', { name: 'Columns' })
  }

  it('hides, shows and moves columns, and remembers the choice', async () => {
    const user = open()
    const panel = await menu(user)
    await user.click(within(panel).getByRole('checkbox', { name: 'Track total' }))
    await user.click(within(panel).getByRole('checkbox', { name: 'Genre' }))
    await user.click(within(panel).getByRole('button', { name: 'Move Genre left' }))
    expect(headers()).toContain('Genre')
    expect(headers()).not.toContain('Track total')
    expect(headers().slice(-3)).toEqual(['Genre', 'Date', 'Actions'])
    expect(screen.getByText('Columns · 8')).toBeInTheDocument()
    expect(JSON.parse(localStorage.getItem('setscribe.columns')!)).toBe(
      'TRACKNUMBER,DISCNUMBER,DISCTOTAL,ALBUM,ARTIST,ALBUMARTIST,GENRE,DATE'
    )
    expect(screen.getByLabelText('Genre of track 1')).toHaveValue('Rock')
  })

  it('can’t move the first column left or the last right, and resets to the defaults', async () => {
    const user = open()
    const panel = await menu(user)
    expect(within(panel).getByRole('button', { name: 'Move Track left' })).toBeDisabled()
    expect(within(panel).getByRole('button', { name: 'Move Date right' })).toBeDisabled()
    await user.click(within(panel).getByRole('button', { name: 'Move Track right' }))
    expect(headers().slice(4, 6)).toEqual(['Title', 'Track total'])
    await user.click(within(panel).getByRole('button', { name: 'Reset to defaults' }))
    expect(headers().slice(4, 6)).toEqual(['Title', 'Track'])
  })

  it('shows only the title when every other column is hidden', async () => {
    localStorage.setItem('setscribe.columns', JSON.stringify(''))
    open()
    expect(headers()).toEqual([
      'Your files · folder order',
      'Tags to write',
      'File',
      'Reorder',
      'Title',
      'Actions'
    ])
  })
})

describe('TagEditor: shared values', () => {
  it('shows what every row shares, and Mixed where rows differ', () => {
    open({
      album: {
        ...album,
        tracks: [album.tracks[0], { ...album.tracks[1], fields: { DATE: '1977' } }]
      }
    })
    expect(screen.getByLabelText('Shared album')).toHaveValue(ALBUM)
    expect(screen.getByLabelText('Shared genre')).toHaveValue('Rock')
    expect(screen.getByLabelText('Shared date')).toHaveValue('')
    expect(screen.getByLabelText('Shared date')).toHaveAttribute(
      'placeholder',
      'Mixed: the rows differ'
    )
    expect(screen.getByRole('button', { name: 'Apply to all rows' })).toBeDisabled()
  })

  it('waits for Apply, then gives every row the value, replacing a row’s own', async () => {
    const user = open({
      album: {
        ...album,
        tracks: [album.tracks[0], { ...album.tracks[1], fields: { ARTIST: 'Jerry Garcia' } }]
      }
    })
    await user.type(screen.getByLabelText('Shared artist'), 'The Dead')
    await user.clear(screen.getByLabelText('Shared genre'))
    await user.type(screen.getByLabelText('Shared genre'), 'Jam')
    expect(screen.getByRole('status')).toHaveTextContent('Artist, Genre aren’t applied yet')
    expect(screen.getByLabelText('Artist of track 2')).toHaveValue('Jerry Garcia')
    await user.click(screen.getByRole('button', { name: 'Apply to all rows' }))
    expect(screen.getByLabelText('Artist of track 1')).toHaveValue('The Dead')
    expect(screen.getByLabelText('Artist of track 2')).toHaveValue('The Dead')
    expect(screen.getByLabelText('Shared artist')).toHaveValue('The Dead')
    expect(screen.queryByText(/applied yet/)).toBeNull()
  })

  it('applies with Enter, and forgets an edit typed back to the shared value', async () => {
    const user = open()
    // Enter with nothing typed does nothing.
    await user.type(screen.getByLabelText('Shared date'), '{Enter}')
    expect(screen.getByLabelText('Shared date')).toHaveValue('1977-05-08')
    await user.type(screen.getByLabelText('Shared date'), 'x')
    expect(screen.getByRole('status')).toHaveTextContent('Date isn’t applied yet')
    await user.type(screen.getByLabelText('Shared date'), '{Backspace}')
    expect(screen.queryByText(/applied yet/)).toBeNull()
    await user.keyboard('{Enter}')
    await user.clear(screen.getByLabelText('Shared album'))
    await user.type(screen.getByLabelText('Shared album'), 'New title{Enter}')
    expect(screen.getByLabelText('Album of track 3')).toHaveValue('New title')
  })

  it('shows the album’s own values when there are no tracks', () => {
    open({ album: { ...album, tracks: [] } })
    expect(screen.getByLabelText('Shared album')).toHaveValue(ALBUM)
  })
})

describe('TagEditor: problems and the track count', () => {
  it('lists problems and blocks writing, but keeps editing open', async () => {
    const user = open({ album: { ...album, albumTitle: '' } })
    expect(screen.getAllByText('Set an album title to export this show.')).not.toHaveLength(0)
    const dialog = await review(user)
    expect(within(dialog).getByText('Set an album title to export this show.')).toBeInTheDocument()
    expect(writeButton()).toBeDisabled()
    expect(screen.getByLabelText('Title of track 1')).toBeEnabled()
  })

  it('says when the files and tracks don’t match, and asks before writing', async () => {
    const user = open()
    expect(screen.getByRole('alert', { name: 'Track count mismatch' })).toHaveTextContent(
      'the setlist has 3 tracks but the folder has 4 audio files (1 can’t be read).'
    )
    await review(user)
    await user.click(writeButton())
    await user.click(screen.getByRole('button', { name: 'Go back' }))
    expect(mock.api.audio.write).not.toHaveBeenCalled()
  })

  it('says which tracks are left out when the folder has fewer files', async () => {
    const user = open({ folder: { folder: '/f', files: files.slice(0, 2) } })
    await review(user)
    await user.click(writeButton())
    expect(screen.getByRole('dialog', { name: 'Track count doesn’t match' })).toHaveTextContent(
      'The last 1 track won’t be written'
    )
  })

  it('writes straight away when the counts match', async () => {
    const user = open({
      folder: {
        folder: '/f',
        files: album.tracks.map((t) => ({ name: `${t.track}.flac`, tags: {} }))
      }
    })
    mock.api.audio.write.mockResolvedValueOnce([])
    await review(user)
    await user.click(writeButton())
    expect(mock.api.audio.write).toHaveBeenCalledOnce()
    expect(screen.queryByRole('alert', { name: 'Track count mismatch' })).toBeNull()
  })
})

describe('TagEditor: lining up by titles', () => {
  const titled: AudioFolder = {
    folder: '/f',
    files: [
      { name: '01.flac', title: 'tuning', tags: { TITLE: ['tuning'] } },
      { name: '02.flac', title: 'Minglewood Blues', tags: { TITLE: ['Minglewood Blues'] } },
      { name: '03.flac', title: 'Loser', tags: { TITLE: ['Loser'] } },
      { name: '04.flac', title: 'Scarlet Begonias', tags: { TITLE: ['Scarlet Begonias'] } }
    ]
  }

  it('lines the tracks up with the files and can undo it', async () => {
    const user = open({ folder: titled })
    expect(screen.getByText(/The files’ titles match 3 songs on the setlist/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Line up by titles' }))
    expect(screen.getByLabelText('Title of track 1')).toHaveValue('tuning')
    expect(screen.getByLabelText('Title of track 2')).toHaveValue('Minglewood')
    await user.click(screen.getByRole('button', { name: 'Undo line-up' }))
    expect(screen.getByLabelText('Title of track 1')).toHaveValue('Minglewood')
  })
})
