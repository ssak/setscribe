// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { AudioFileInfo, AudioFolder, LookupResult } from '../../../shared/types'
import type { EditableAlbum } from '../album'
import { nextPlayable } from './pairing'
import { PlayerBar } from '../player/PlayerBar'
import { useTrackPlayer } from '../player/useTrackPlayer'
import { TagEditor } from './TagEditor'
import { deferred, mockApi } from '../test-utils/api-mock'

const ALBUM = '1977-05-08 Barton Hall - Ithaca, NY'
const album: EditableAlbum = {
  albumTitle: ALBUM,
  artist: 'Grateful Dead',
  albumArtist: 'Grateful Dead',
  date: '1977-05-08',
  genre: 'Rock',
  tracks: [
    { id: 1, title: 'Minglewood', track: 1, disc: 1 },
    { id: 2, title: 'Loser', track: 2, disc: 1 },
    { id: 3, title: 'Scarlet Begonias', track: 3, disc: 2 }
  ]
}

const files: AudioFileInfo[] = [
  {
    name: '01.flac',
    title: 'Wrong title',
    trackNumber: 1,
    numberSource: 'tag',
    tags: {
      TITLE: ['Wrong title'],
      TRACKNUMBER: ['1'],
      ALBUM: ['Old album'],
      ARTIST: ['Grateful Dead'],
      GENRE: ['Rock'],
      COMMENT: ['SBD']
    }
  },
  { name: 'gd77d1t02.flac', trackNumber: 2, discNumber: 1, numberSource: 'filename', tags: {} },
  { name: 'bad.flac', trackNumber: 3, numberSource: 'filename', error: 'Not a FLAC file' },
  { name: 'extra.flac', title: 'Crowd', tags: { TITLE: ['Crowd'] } }
]
const folder: AudioFolder = { folder: '/music/gd77-05-08', files }

const setlistShow: LookupResult = {
  show: {
    artist: 'Grateful Dead',
    date: '1977-05-08',
    venue: 'Barton Hall',
    city: 'Ithaca',
    state: 'NY'
  },
  tracks: album.tracks,
  suggestedTitle: ALBUM,
  titleIssues: []
}

let mock: ReturnType<typeof mockApi>
beforeEach(() => {
  mock = mockApi()
  // Columns and renaming are remembered; each test starts with the defaults.
  localStorage.clear()
  sources.onText.mockReset().mockResolvedValue(undefined)
})

const sources = { onSearch: vi.fn(), onText: vi.fn() }

interface HarnessProps {
  album?: EditableAlbum
  folder?: AudioFolder
  result?: LookupResult
  searchHint?: string
  textHint?: string
}

/**
 * Renders the editor the way App does: the album in state, a real player
 * (and its bar), and the folder as last read.
 *
 * @param props - The component's props.
 * @param props.album - The album to start with.
 * @param props.folder - The open folder.
 * @param props.result - The show as opened.
 * @param props.searchHint - What a search would start with.
 * @param props.textHint - The text file that would be selected first.
 * @returns The editor.
 */
function Harness({
  album: initial = album,
  folder: f = folder,
  result = setlistShow,
  searchHint,
  textHint
}: HarnessProps): React.JSX.Element {
  const [edited, setEdited] = useState(initial)
  const [current, setCurrent] = useState(f)
  const list = current.files
  const player = useTrackPlayer((name) => nextPlayable(list, name))
  return (
    <>
      <PlayerBar player={player} />
      <TagEditor
        result={result}
        album={edited}
        onChange={setEdited}
        folder={current}
        playback={{ file: player.file, playing: player.playing, onToggle: player.toggle }}
        player={player}
        onRescan={async () => {
          const updated = await window.api.audio.rescan()
          if (updated) setCurrent(updated)
        }}
        onWritingChange={onWriting}
        onSearch={sources.onSearch}
        onText={sources.onText}
        searchHint={searchHint}
        textHint={textHint}
      />
    </>
  )
}

/** Told when writing starts and ends. */
const onWriting = vi.fn()

/**
 * Renders the editor.
 *
 * @param props - What to render it with.
 * @returns A user-event instance.
 */
function open(props: HarnessProps = {}): ReturnType<typeof userEvent.setup> {
  render(<Harness {...props} />)
  return userEvent.setup()
}

/** The track list row for track N. */
const trackRow = (n: number): HTMLElement =>
  screen.getByLabelText(`Title of track ${n}`).closest('tr')!
const tracks = (): HTMLElement => screen.getByRole('table', { name: 'Tracks' })
const headers = (): string[] =>
  within(tracks())
    .getAllByRole('columnheader')
    .map((h) => h.textContent!)
const review = async (user: ReturnType<typeof userEvent.setup>): Promise<HTMLElement> => {
  await user.click(screen.getByRole('button', { name: 'Review & write' }))
  return screen.getByRole('dialog', { name: 'Review & write' })
}
const writeButton = (): HTMLElement => screen.getByRole('button', { name: /^Write \d+ fields? to/ })

// ---------------------------------------------------------------------------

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

describe('TagEditor: review and write', () => {
  it('counts what would change, and opens the review', async () => {
    const user = open()
    expect(screen.getByRole('region', { name: 'Write' })).toHaveTextContent('16 changes in 2 files')
    const dialog = await review(user)
    expect(dialog).toHaveTextContent('16 ticked values will change in 2 files.')
    const fields = within(dialog).getByRole('region', { name: 'Fields to write' })
    expect(within(fields).getByText('Title').closest('li')).toHaveTextContent('2 files')
    expect(within(fields).getByText('Artist').closest('li')).toHaveTextContent('1 file')
    // An album already set is left unticked; an unreadable file isn't listed.
    expect(
      within(dialog).getByRole('checkbox', { name: 'Write Album to 01.flac' })
    ).not.toBeChecked()
    expect(within(dialog).queryByText('bad.flac')).toBeNull()
    expect(writeButton()).toHaveTextContent('Write 18 fields to 2 files')
  })

  it('says when there are no changes yet', () => {
    open({
      folder: { folder: '/f', files: [{ name: 'a.flac', tags: {} }] },
      album: { ...album, tracks: [] }
    })
    expect(screen.getByRole('region', { name: 'Write' })).toHaveTextContent('No changes yet')
  })

  it('ticks and unticks fields, files and single values', async () => {
    const user = open()
    const dialog = await review(user)
    await user.click(within(dialog).getByRole('checkbox', { name: 'Write Title' }))
    expect(writeButton()).toHaveTextContent('Write 16 fields to 2 files')
    // A partly ticked file is ticked in full first, then cleared.
    const file = within(dialog).getByRole('checkbox', { name: 'Write gd77d1t02.flac' })
    await user.click(file)
    expect(writeButton()).toHaveTextContent('Write 17 fields to 2 files')
    await user.click(file)
    expect(writeButton()).toHaveTextContent('Write 7 fields to 1 file')
    await user.click(within(dialog).getByRole('checkbox', { name: 'Write Date to 01.flac' }))
    expect(writeButton()).toHaveTextContent('Write 6 fields to 1 file')
    await user.click(within(dialog).getByRole('button', { name: 'Tick all' }))
    expect(writeButton()).toHaveTextContent('Write 20 fields to 2 files')
    await user.click(within(dialog).getByRole('button', { name: 'Only changed' }))
    expect(writeButton()).toHaveTextContent('Write 17 fields to 2 files')
  })

  it('lists only files with changes, unless asked', async () => {
    const user = open({
      folder: {
        folder: '/f',
        files: [
          files[0],
          {
            name: 'same.flac',
            tags: {
              TITLE: ['Loser'],
              TRACKNUMBER: ['2'],
              TRACKTOTAL: ['3'],
              DISCNUMBER: ['1'],
              DISCTOTAL: ['2'],
              ALBUM: [ALBUM],
              ARTIST: ['Grateful Dead'],
              ALBUMARTIST: ['Grateful Dead'],
              DATE: ['1977-05-08'],
              GENRE: ['Rock']
            }
          }
        ]
      }
    })
    const dialog = await review(user)
    expect(within(dialog).queryByText('same.flac')).toBeNull()
    await user.click(within(dialog).getByRole('checkbox', { name: 'Only files with changes' }))
    expect(within(dialog).getByText('same.flac')).toBeInTheDocument()
  })

  it('says when nothing would change', async () => {
    const user = open({ folder: { folder: '/f', files: [{ ...files[1], error: 'x' }] } })
    const dialog = await review(user)
    expect(within(dialog).getByText('Nothing would change.')).toBeInTheDocument()
    expect(within(dialog).getByRole('checkbox', { name: 'Write Title' })).toBeDisabled()
  })

  it('writes the ticked fields, showing progress, each file’s result and refreshed values', async () => {
    const user = open()
    const dialog = await review(user)
    await user.click(within(dialog).getByRole('button', { name: 'Only changed' }))
    const pending = deferred<unknown>()
    mock.api.audio.write.mockReturnValueOnce(pending.promise)
    mock.api.audio.rescan.mockResolvedValueOnce({
      ...folder,
      files: [{ ...files[0], tags: { ...files[0].tags, TITLE: ['Minglewood'] } }, ...files.slice(1)]
    })
    await user.click(writeButton())
    await user.click(screen.getByRole('button', { name: 'Write anyway' }))
    const sent = mock.api.audio.write.mock.calls[0][0]
    expect(sent.folder).toBe('/music/gd77-05-08')
    expect(sent.files[0]).toEqual({
      file: '01.flac',
      tags: {
        TITLE: 'Minglewood',
        TRACKTOTAL: '3',
        DISCNUMBER: '1',
        DISCTOTAL: '2',
        ALBUM,
        ALBUMARTIST: 'Grateful Dead',
        DATE: '1977-05-08'
      }
    })
    expect(Object.keys(sent.files[1].tags)).toHaveLength(10)
    expect(onWriting).toHaveBeenLastCalledWith(true)
    expect(screen.getByRole('button', { name: 'Writing 0 of 2…' })).toBeDisabled()
    expect(within(dialog).getByRole('button', { name: 'Back to editing' })).toBeDisabled()
    act(() => mock.emitProgress({ done: 1, total: 2 }))
    expect(screen.getByRole('button', { name: 'Writing 1 of 2…' })).toBeInTheDocument()

    await act(async () =>
      pending.resolve([
        { file: '01.flac', ok: true },
        { file: 'gd77d1t02.flac', ok: false, error: 'EBUSY' }
      ])
    )
    expect(within(dialog).getByText('1 tagged, 1 failed (see below).')).toBeInTheDocument()
    expect(within(dialog).getByText('EBUSY')).toBeInTheDocument()
    expect(onWriting).toHaveBeenLastCalledWith(false)
    expect(mock.api.audio.rescan).toHaveBeenCalledOnce()
    // Read again, 01.flac's title now matches.
    expect(screen.getByLabelText('Title of track 1').closest('td')).not.toHaveClass('changed')
  })

  it('shows an error when the write is refused, and ignores stray progress', async () => {
    const user = open()
    act(() => mock.emitProgress({ done: 5, total: 9 }))
    await review(user)
    expect(writeButton()).toHaveTextContent('Write 18 fields to 2 files')
    mock.api.audio.write.mockRejectedValueOnce(
      new Error('Choose the folder again before writing tags.')
    )
    await user.click(writeButton())
    await user.click(screen.getByRole('button', { name: 'Write anyway' }))
    expect(
      await screen.findByText('Choose the folder again before writing tags.')
    ).toBeInTheDocument()
  })

  it('stops playback before writing, and fetches files afresh afterwards', async () => {
    const user = open()
    await user.click(screen.getByRole('button', { name: 'Play 01.flac' }))
    mock.api.audio.write.mockResolvedValueOnce([{ file: '01.flac', ok: true }])
    await review(user)
    await user.click(writeButton())
    await user.click(screen.getByRole('button', { name: 'Write anyway' }))
    const audio = document.querySelector('audio')!
    expect(audio.hasAttribute('src')).toBe(false)
    await screen.findByText(/Tagged/)
    await user.click(screen.getByRole('button', { name: 'Back to editing' }))
    await user.click(screen.getByRole('button', { name: 'Play 01.flac' }))
    expect(audio.getAttribute('src')).toBe('setscribe-audio://folder/01.flac?v=1')
  })

  it('closes on Back to editing and on Escape', async () => {
    const user = open()
    await review(user)
    await user.click(screen.getByRole('button', { name: 'Back to editing' }))
    expect(screen.queryByRole('dialog', { name: 'Review & write' })).toBeNull()
    const dialog = await review(user)
    dialog.dispatchEvent(new Event('cancel', { cancelable: true }))
    await act(async () => {})
    expect(screen.queryByRole('dialog', { name: 'Review & write' })).toBeNull()
  })

  it('offers the Mp3tag text file instead, blocked while there are problems', async () => {
    const user = open({ album: { ...album, tracks: [{ ...album.tracks[0], title: ' ' }] } })
    const dialog = await review(user)
    await user.click(within(dialog).getByText('Or save a text file for Mp3tag instead'))
    expect(within(dialog).getByRole('button', { name: 'Save as .txt…' })).toBeDisabled()
  })

  it('stops listening for progress when it unmounts', () => {
    const { unmount } = render(<Harness />)
    expect(mock.progressListeners()).toBe(1)
    unmount()
    expect(mock.progressListeners()).toBe(0)
  })
})

describe('TagEditor: renaming files', () => {
  const renameBox = (): HTMLElement =>
    screen.getByRole('checkbox', { name: 'Rename files when writing' })

  it('previews the new names, renames after writing, and reads the folder again', async () => {
    const user = open()
    await review(user)
    expect(renameBox()).not.toBeChecked()
    await user.click(renameBox())
    expect(
      within(screen.getByRole('table', { name: 'New file names' })).getByText(
        '01 Grateful Dead Minglewood.flac'
      )
    ).toBeInTheDocument()
    mock.api.audio.write.mockResolvedValueOnce([
      { file: '01.flac', ok: true },
      { file: 'gd77d1t02.flac', ok: true }
    ])
    mock.api.audio.rename.mockResolvedValueOnce([
      { from: '01.flac', to: '01 Grateful Dead Minglewood.flac', ok: true },
      { from: 'gd77d1t02.flac', to: '02 Grateful Dead Loser.flac', ok: true }
    ])
    await user.click(screen.getByRole('button', { name: /rename 2 files$/ }))
    await user.click(screen.getByRole('button', { name: 'Write anyway' }))
    expect(await screen.findByText('Tagged 2 files. Renamed 2 files.')).toBeInTheDocument()
    expect(mock.api.audio.rescan).toHaveBeenCalled()
  })

  it('blocks writing while the pattern can’t be used', async () => {
    const user = open()
    await review(user)
    await user.click(renameBox())
    const pattern = screen.getByRole('textbox', { name: 'Name pattern' })
    await user.clear(pattern)
    await user.type(pattern, '<artist>')
    expect(screen.getByText(/Two files would be named “Grateful Dead.flac”/)).toBeInTheDocument()
    expect(writeButton()).toBeDisabled()
  })

  it('renames nothing when the names already fit, and lists files that kept their names', async () => {
    const user = open({
      folder: {
        folder: '/f',
        files: [{ ...files[0], name: '01 Grateful Dead Minglewood.flac' }, files[1]]
      }
    })
    await review(user)
    await user.click(renameBox())
    const names = screen.getByRole('table', { name: 'New file names' })
    // Its old and new names are the same, so it's shown dimmed.
    const same = within(names).getAllByText('01 Grateful Dead Minglewood.flac')
    expect(same).toHaveLength(2)
    expect(same[0].closest('tr')).toHaveClass('muted')
    mock.api.audio.write.mockResolvedValueOnce([])
    mock.api.audio.rename.mockResolvedValueOnce([
      { from: 'gd77d1t02.flac', to: '02 Grateful Dead Loser.flac', ok: false, error: 'EEXIST' }
    ])
    await user.click(screen.getByRole('button', { name: /rename 1 file$/ }))
    await user.click(screen.getByRole('button', { name: 'Write anyway' }))
    expect(await screen.findByText('0 renamed, 1 kept their names.')).toBeInTheDocument()
    expect(screen.getByText('gd77d1t02.flac: EEXIST')).toBeInTheDocument()
  })

  it('doesn’t rename a file whose tags failed', async () => {
    const user = open()
    await review(user)
    await user.click(renameBox())
    mock.api.audio.write.mockResolvedValueOnce([
      { file: '01.flac', ok: false, error: 'EBUSY' },
      { file: 'gd77d1t02.flac', ok: true }
    ])
    mock.api.audio.rename.mockResolvedValueOnce([
      { from: 'gd77d1t02.flac', to: '02 Grateful Dead Loser.flac', ok: true }
    ])
    await user.click(screen.getByRole('button', { name: /rename 2 files$/ }))
    await user.click(screen.getByRole('button', { name: 'Write anyway' }))
    await screen.findByText(/Renamed 1 file/)
    expect(mock.api.audio.rename.mock.calls[0][0].files).toEqual([
      { from: 'gd77d1t02.flac', to: '02 Grateful Dead Loser.flac' }
    ])
  })

  it('can rename without writing any fields', async () => {
    const user = open()
    const dialog = await review(user)
    await user.click(renameBox())
    for (const name of ['01.flac', 'gd77d1t02.flac']) {
      const box = within(dialog).getByRole('checkbox', { name: `Write ${name}` })
      await user.click(box)
      if ((box as HTMLInputElement).checked) await user.click(box)
    }
    mock.api.audio.rename.mockResolvedValueOnce([
      { from: '01.flac', to: '01 Grateful Dead Minglewood.flac', ok: true }
    ])
    await user.click(screen.getByRole('button', { name: 'Rename 2 files' }))
    await user.click(screen.getByRole('button', { name: 'Write anyway' }))
    expect(await screen.findByText('Renamed 1 file.')).toBeInTheDocument()
    expect(mock.api.audio.write).not.toHaveBeenCalled()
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
