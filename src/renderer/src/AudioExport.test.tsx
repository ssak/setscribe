// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { AudioFileInfo } from '../../shared/types'
import type { AudioFolder } from '../../shared/types'
import type { EditableAlbum } from './album'
import { AudioExport } from './AudioExport'
import { FolderBar } from './audio-export/FolderBar'
import { deferred, mockApi } from './test-utils/api-mock'

const ALBUM = '1977-05-08 Barton Hall - Ithaca, NY'
const album: EditableAlbum = {
  albumTitle: ALBUM,
  artist: 'Grateful Dead',
  albumArtist: 'Grateful Dead',
  date: '1977-05-08',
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
      COMMENT: ['SBD', 'Betty board']
    }
  },
  { name: 'gd77d1t02.flac', trackNumber: 2, discNumber: 1, numberSource: 'filename', tags: {} },
  { name: 'bad.flac', trackNumber: 3, numberSource: 'filename', error: 'Not a FLAC file' },
  { name: 'extra.flac', title: 'Crowd', tags: { TITLE: ['Crowd'] } }
]
const folder: AudioFolder = { folder: '/music/gd77-05-08', files }

let mock: ReturnType<typeof mockApi>
beforeEach(() => {
  mock = mockApi()
})

/**
 * Renders the panel with a fixed album (rerender to change it).
 *
 * @param a - The album.
 * @param problems - Problems blocking the export.
 * @returns The render result.
 */
function view(a: EditableAlbum = album, problems: string[] = []): ReturnType<typeof render> {
  return render(<AudioExport album={a} onChange={vi.fn()} problems={problems} />)
}

/**
 * Renders the panel with the album in real state, so editor changes apply.
 *
 * @returns Nothing.
 */
function Harness(): React.JSX.Element {
  const [a, setA] = useState(album)
  return <AudioExport album={a} onChange={setA} problems={[]} />
}

async function openFolder(
  f: AudioFolder = folder,
  a: EditableAlbum = album
): Promise<ReturnType<typeof userEvent.setup> & { rerender: (a: EditableAlbum) => void }> {
  const user = userEvent.setup()
  mock.api.audio.pickFolder.mockResolvedValueOnce(f)
  const { rerender } = view(a)
  await user.click(screen.getByRole('button', { name: 'Choose folder…' }))
  await screen.findByRole('table', { name: 'Compare tags' })
  return Object.assign(user, {
    rerender: (next: EditableAlbum) =>
      rerender(<AudioExport album={next} onChange={vi.fn()} problems={[]} />)
  })
}

const grid = (): HTMLElement => screen.getByRole('table', { name: 'Compare tags' })
/** The track list row for track N. */
const trackRow = (n: number): HTMLElement =>
  screen.getByLabelText(`Title of track ${n}`).closest('tr')!
const box = (field: string, file: string): HTMLInputElement =>
  screen.getByRole('checkbox', { name: `Write ${field} for ${file}` })
const cell = (field: string, file: string): HTMLElement => box(field, file).closest('td')!
const columnBox = (field: string): HTMLInputElement =>
  screen.getByRole('checkbox', { name: `Select all ${field}` })
const selectAll = (): HTMLInputElement => screen.getByRole('checkbox', { name: 'Select all' })
const writeButton = (): HTMLElement => screen.getByRole('button', { name: /^Write \d+ fields? to/ })
/** The compare grid row for a file. */
const row = (file: string): HTMLElement => within(grid()).getByText(file).closest('tr')!

// ---------------------------------------------------------------------------

describe('AudioExport: choosing a folder', () => {
  it('starts with just the folder button', () => {
    view()
    expect(screen.getByRole('button', { name: 'Choose folder…' })).toBeInTheDocument()
    expect(screen.queryByRole('table', { name: 'Compare tags' })).not.toBeInTheDocument()
    expect(screen.queryByText('File it’s written to')).not.toBeInTheDocument()
  })

  it('does nothing when the picker is cancelled', async () => {
    const user = userEvent.setup()
    mock.api.audio.pickFolder.mockResolvedValueOnce(null)
    view()
    await user.click(screen.getByRole('button', { name: 'Choose folder…' }))
    expect(screen.queryByRole('table', { name: 'Compare tags' })).not.toBeInTheDocument()
  })

  it('shows an error from the picker', async () => {
    const user = userEvent.setup()
    mock.api.audio.pickFolder.mockRejectedValueOnce(new Error('EACCES'))
    view()
    await user.click(screen.getByRole('button', { name: 'Choose folder…' }))
    expect(await screen.findByText('EACCES')).toBeInTheDocument()
  })

  it('says when the folder has no audio files', async () => {
    const user = userEvent.setup()
    mock.api.audio.pickFolder.mockResolvedValueOnce({ folder: '/empty', files: [] })
    view()
    await user.click(screen.getByRole('button', { name: 'Choose folder…' }))
    expect(
      await screen.findByText('There are no audio files (FLAC, MP3, AAC, M4A) in that folder.')
    ).toBeInTheDocument()
    expect(screen.getByText('/empty')).toBeInTheDocument()
  })
})

describe('AudioExport: recent folders', () => {
  const recentMenu = (): HTMLSelectElement =>
    screen.getByRole('combobox', { name: 'Recent folders' })

  it('offers no menu until a folder has been opened', async () => {
    view()
    await act(async () => {})
    expect(mock.api.audio.recentFolders).toHaveBeenCalledOnce()
    expect(screen.queryByRole('combobox', { name: 'Recent folders' })).toBeNull()
  })

  it('lists folders opened before, by name and location', async () => {
    mock.api.audio.recentFolders.mockResolvedValue(['/music/gd77-05-08', '/music/gd85-09-03'])
    view()
    await screen.findByRole('combobox', { name: 'Recent folders' })
    expect(
      within(recentMenu())
        .getAllByRole('option')
        .map((o) => o.textContent)
    ).toEqual(['Recent folders…', 'gd77-05-08  —  /music', 'gd85-09-03  —  /music'])
  })

  it('reopens a recent folder without the picker', async () => {
    const user = userEvent.setup()
    mock.api.audio.recentFolders.mockResolvedValue(['/music/gd77-05-08'])
    mock.api.audio.openRecent.mockResolvedValueOnce(folder)
    view()
    await user.selectOptions(
      await screen.findByRole('combobox', { name: 'Recent folders' }),
      '/music/gd77-05-08'
    )
    await screen.findByRole('table', { name: 'Compare tags' })
    expect(mock.api.audio.openRecent).toHaveBeenCalledWith('/music/gd77-05-08')
    expect(mock.api.audio.pickFolder).not.toHaveBeenCalled()
    expect(writeButton()).toHaveTextContent('Write 18 fields to 2 files')
    // The open folder isn't offered again.
    expect(screen.queryByRole('combobox', { name: 'Recent folders' })).toBeNull()
  })

  it('does nothing when the menu’s placeholder is chosen', () => {
    const onOpenRecent = vi.fn()
    render(
      <FolderBar
        folder={null}
        recent={['/music/a']}
        disabled={false}
        onChoose={vi.fn()}
        onOpenRecent={onOpenRecent}
      />
    )
    fireEvent.change(screen.getByRole('combobox', { name: 'Recent folders' }), {
      target: { value: '' }
    })
    expect(onOpenRecent).not.toHaveBeenCalled()
  })

  it('refreshes the menu after a folder is chosen', async () => {
    mock.api.audio.recentFolders
      .mockResolvedValueOnce([])
      .mockResolvedValue(['/music/gd77-05-08', '/music/older'])
    await openFolder()
    await screen.findByRole('combobox', { name: 'Recent folders' })
    expect(within(recentMenu()).getAllByRole('option')).toHaveLength(2)
  })

  it('shows why a recent folder couldn’t be opened', async () => {
    const user = userEvent.setup()
    mock.api.audio.recentFolders.mockResolvedValue(['/music/gone'])
    mock.api.audio.openRecent.mockRejectedValueOnce(
      new Error('The folder “/music/gone” can’t be found any more.')
    )
    view()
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
    view()
    await act(async () => {})
    expect(screen.getByRole('button', { name: 'Choose folder…' })).toBeEnabled()
    expect(screen.queryByText('nope')).toBeNull()
  })
})

describe('AudioExport: track count check', () => {
  const mismatch = (): HTMLElement => screen.getByRole('alert', { name: 'Track count mismatch' })
  const sameCount: AudioFolder = {
    folder: '/f',
    files: album.tracks.map((t) => ({ name: `${t.track}.flac`, trackNumber: t.track }))
  }

  it('alerts as soon as a folder with more files than tracks is chosen', async () => {
    await openFolder()
    expect(mismatch()).toHaveTextContent(
      'Track count doesn’t match: the setlist has 3 tracks but the folder has 4 audio files (1 can’t be read).'
    )
    expect(mismatch()).toHaveTextContent('Add tracks for the extra files')
  })

  it('alerts when the folder has fewer files than tracks', async () => {
    await openFolder({ folder: '/f', files: [{ name: '1.flac', trackNumber: 1 }] })
    expect(mismatch()).toHaveTextContent(
      'the setlist has 3 tracks but the folder has 1 audio file.'
    )
    expect(mismatch()).toHaveTextContent('Delete the extra tracks')
  })

  it('does not alert when the counts match', async () => {
    await openFolder(sameCount)
    expect(screen.queryByRole('alert', { name: 'Track count mismatch' })).not.toBeInTheDocument()
  })

  it('re-checks when tracks are added or deleted', async () => {
    const user = await openFolder(sameCount)
    user.rerender({ ...album, tracks: album.tracks.slice(0, 2) })
    expect(mismatch()).toHaveTextContent(
      'the setlist has 2 tracks but the folder has 3 audio files.'
    )
    user.rerender(album)
    expect(screen.queryByRole('alert', { name: 'Track count mismatch' })).not.toBeInTheDocument()
  })

  it('does not check before a folder is chosen', () => {
    view()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})

describe('AudioExport: file formats', () => {
  it('shows each file’s codec and any extension mismatch', async () => {
    await openFolder({
      folder: '/f',
      files: [
        {
          name: '01.m4a',
          format: 'mp4',
          codec: 'ALAC (M4A)',
          trackNumber: 1,
          numberSource: 'tag',
          tags: {}
        },
        {
          name: '02.mp3',
          format: 'flac',
          codec: 'FLAC',
          note: 'Named .mp3 but contains FLAC audio.',
          trackNumber: 2,
          numberSource: 'filename',
          tags: {}
        }
      ]
    })
    expect(within(row('01.m4a')).getByText('ALAC (M4A)')).toHaveClass('codec')
    expect(within(row('02.mp3')).getByText('FLAC')).toHaveClass('codec')
    expect(
      within(row('02.mp3')).getByText('Named .mp3 but contains FLAC audio.')
    ).toBeInTheDocument()
  })
})

describe('AudioExport: tracks beside their files', () => {
  it('shows each track beside the file in the same position', async () => {
    await openFolder()
    expect(screen.getByRole('columnheader', { name: 'File it’s written to' })).toBeInTheDocument()
    expect(within(trackRow(1)).getByText('01.flac')).toBeInTheDocument()
    expect(within(trackRow(2)).getByText('gd77d1t02.flac')).toBeInTheDocument()
    expect(within(trackRow(3)).getByText('bad.flac')).toBeInTheDocument()
    expect(within(trackRow(3)).getByText('Can’t read: Not a FLAC file')).toBeInTheDocument()
    expect(screen.getByText(/^Each track is written to the file beside it/)).toBeInTheDocument()
  })

  it('shows each file’s number, codec and current title beside its track', async () => {
    await openFolder()
    expect(within(trackRow(1)).getByText('t1 (tag)')).toBeInTheDocument()
    expect(within(trackRow(2)).getByText('d1 t2 (name)')).toBeInTheDocument()
    expect(within(trackRow(1)).getByText('Wrong title')).toBeInTheDocument()
    expect(within(trackRow(2)).getAllByRole('cell').at(-1)).toHaveTextContent('—')
  })

  it('lists extra files below the tracks, untagged', async () => {
    await openFolder()
    const extra = screen.getByText('No track for this file, so it won’t be tagged').closest('tr')!
    expect(within(extra).getByText('extra.flac')).toBeInTheDocument()
    expect(within(row('extra.flac')).getByText('Not tagged (no track for it)')).toBeInTheDocument()
  })

  it('says when a track has no file in its position', async () => {
    await openFolder({ folder: '/f', files: [{ name: '1.flac', tags: {} }] })
    expect(within(trackRow(2)).getByText('No file in this position')).toBeInTheDocument()
    expect(within(trackRow(3)).getByText('No file in this position')).toBeInTheDocument()
  })

  it('flags a file whose current title names a different song', async () => {
    await openFolder()
    const titleCell = within(trackRow(1)).getByText('Wrong title').closest('td')!
    expect(titleCell).toHaveClass('mismatch')
    expect(titleCell).toHaveTextContent('⚠')
    expect(within(trackRow(2)).queryByText('⚠')).toBeNull()
    expect(screen.getByRole('status', { name: 'Title mismatches' })).toHaveTextContent(
      '1 file’s current title doesn’t match the track beside it (marked ⚠).'
    )
  })

  it('doesn’t flag files whose titles match', async () => {
    await openFolder({
      folder: '/f',
      files: album.tracks.map((t) => ({
        name: `${t.track}.flac`,
        title: t.title.toUpperCase(),
        tags: { TITLE: [t.title.toUpperCase()] }
      }))
    })
    expect(screen.queryByRole('status', { name: 'Title mismatches' })).toBeNull()
    expect(screen.queryByText('⚠')).toBeNull()
  })

  it('counts several mismatched titles', async () => {
    await openFolder({
      folder: '/f',
      files: [...album.tracks].reverse().map((t) => ({
        name: `${t.track}.flac`,
        title: t.title,
        tags: { TITLE: [t.title] }
      }))
    })
    expect(screen.getByRole('status', { name: 'Title mismatches' })).toHaveTextContent(
      '2 files’ current titles don’t match the tracks beside them'
    )
  })

  it('pairs a file with the track dragged or moved beside it', async () => {
    const user = userEvent.setup()
    mock.api.audio.pickFolder.mockResolvedValueOnce(folder)
    render(<Harness />)
    await user.click(screen.getByRole('button', { name: 'Choose folder…' }))
    await screen.findByRole('table', { name: 'Compare tags' })
    screen.getByRole('button', { name: 'Reorder track 2' }).focus()
    await user.keyboard('{ArrowUp}')
    expect(screen.getByLabelText('Title of track 1')).toHaveValue('Loser')
    expect(within(trackRow(1)).getByText('01.flac')).toBeInTheDocument()
    expect(within(cell('Title', '01.flac')).getByText('Loser')).toBeInTheDocument()
    expect(within(cell('Title', 'gd77d1t02.flac')).getByText('Minglewood')).toBeInTheDocument()
  })

  it('pairs files by position whatever their track numbers say', async () => {
    await openFolder({
      folder: '/f',
      files: [
        { name: 'b.flac', trackNumber: 2, tags: {} },
        { name: 'a.flac', trackNumber: 1, tags: {} }
      ]
    })
    expect(within(row('b.flac')).getByText('→ 1. Minglewood')).toBeInTheDocument()
    expect(within(row('a.flac')).getByText('→ 2. Loser')).toBeInTheDocument()
  })

  it('shows the track each file gets in the comparison grid', async () => {
    await openFolder()
    expect(within(row('01.flac')).getByText('→ 1. Minglewood')).toBeInTheDocument()
    expect(within(row('gd77d1t02.flac')).getByText('→ 2. Loser')).toBeInTheDocument()
    expect(within(row('bad.flac')).getByText('(not written)')).toBeInTheDocument()
    expect(row('bad.flac')).toHaveClass('unpaired')
    expect(within(row('01.flac')).getByText('t1 (tag)')).toBeInTheDocument()
    expect(screen.getByText('/music/gd77-05-08')).toBeInTheDocument()
  })

  it('no longer offers per-file song pickers or automatic matching', async () => {
    await openFolder()
    expect(screen.queryByRole('combobox')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Reset to automatic matching' })).toBeNull()
  })
})

describe('AudioExport: problems in the album', () => {
  it('lists them and disables writing, but keeps the editor usable', () => {
    view(album, ['Track 2 has no title.'])
    expect(screen.getByRole('status')).toHaveTextContent('Track 2 has no title.')
    expect(screen.getByRole('button', { name: 'Choose folder…' })).toBeDisabled()
    expect(screen.getByLabelText('Title of track 2')).toBeEnabled()
  })
})

describe('AudioExport: comparing existing and new values', () => {
  it('highlights a changed value and shows what it was', async () => {
    await openFolder()
    const c = cell('Title', '01.flac')
    expect(c).toHaveClass('changed')
    expect(within(c).getByText('Minglewood')).toBeInTheDocument()
    expect(c).toHaveTextContent('was Wrong title')
  })

  it('marks a value that is already the same', async () => {
    await openFolder()
    const c = cell('Artist', '01.flac')
    expect(c).toHaveClass('same')
    expect(c).not.toHaveTextContent('was')
  })

  it('says when the file has no value yet', async () => {
    await openFolder()
    expect(cell('Date', '01.flac')).toHaveTextContent('1977-05-08was none')
  })

  it('shows every new field for a paired file', async () => {
    await openFolder()
    const values = [
      'Title',
      'Track',
      'Track total',
      'Disc',
      'Disc total',
      'Album',
      'Artist',
      'Album artist',
      'Date'
    ].map((f) => within(cell(f, 'gd77d1t02.flac')).getByText(/./, { selector: '.new' }).textContent)
    expect(values).toEqual([
      'Loser',
      '2',
      '3',
      '1',
      '2',
      ALBUM,
      'Grateful Dead',
      'Grateful Dead',
      '1977-05-08'
    ])
  })

  it('shows existing values for files that aren’t paired, without checkboxes', async () => {
    await openFolder()
    const cells = within(row('extra.flac')).getAllByRole('cell')
    expect(cells[1]).toHaveTextContent('Crowd')
    expect(cells[2]).toHaveTextContent('—')
    expect(within(row('extra.flac')).queryAllByRole('checkbox')).toHaveLength(0)
  })

  it('lists the file’s other tags, which are kept', async () => {
    await openFolder()
    const details = within(row('01.flac')).getByText('2 other tags').closest('details')!
    expect(details).toHaveTextContent('COMMENTSBD; Betty board')
    expect(details).toHaveTextContent('GENRERock')
  })

  it('shows "(remove)" when the new value is blank', async () => {
    await openFolder(folder, { ...album, albumArtist: '' })
    expect(within(cell('Album artist', '01.flac')).getByText('(remove)')).toBeInTheDocument()
  })

  it('follows edits to the album while the folder is open', async () => {
    const user = await openFolder()
    user.rerender({ ...album, albumTitle: 'Edited title' })
    expect(within(cell('Album', '01.flac')).getByText('Edited title')).toBeInTheDocument()
  })

  it('moves the later tracks up a file when a track is deleted', async () => {
    const user = await openFolder()
    user.rerender({ ...album, tracks: [album.tracks[0], { ...album.tracks[2], track: 2 }] })
    expect(
      within(cell('Title', 'gd77d1t02.flac')).getByText('Scarlet Begonias')
    ).toBeInTheDocument()
    expect(within(row('bad.flac')).getByText('Not tagged (no track for it)')).toBeInTheDocument()
  })

  it('writes reordered tracks into the files beside them, with their new numbers', async () => {
    const user = await openFolder()
    const [a, b, c] = album.tracks
    user.rerender({
      ...album,
      tracks: [
        { ...b, track: 1 },
        { ...a, track: 2 },
        { ...c, track: 3 }
      ]
    })
    expect(within(cell('Title', '01.flac')).getByText('Loser')).toBeInTheDocument()
    expect(within(cell('Track', '01.flac')).getByText('1')).toBeInTheDocument()
    expect(within(cell('Title', 'gd77d1t02.flac')).getByText('Minglewood')).toBeInTheDocument()
  })
})

describe('AudioExport: choosing fields to write', () => {
  it('selects every field of every paired file to start with', async () => {
    await openFolder()
    expect(selectAll()).toBeChecked()
    expect(writeButton()).toHaveTextContent('Write 18 fields to 2 files')
    expect(screen.getByText('16 selected values will change.')).toBeInTheDocument()
  })

  it('unticks a single field', async () => {
    const user = await openFolder()
    await user.click(box('Title', '01.flac'))
    expect(box('Title', '01.flac')).not.toBeChecked()
    expect(writeButton()).toHaveTextContent('Write 17 fields to 2 files')
    expect(selectAll()).not.toBeChecked()
    expect(selectAll().indeterminate).toBe(true)
    expect(columnBox('Title').indeterminate).toBe(true)
  })

  it('selects or clears a whole column', async () => {
    const user = await openFolder()
    await user.click(columnBox('Date'))
    expect(box('Date', '01.flac')).not.toBeChecked()
    expect(box('Date', 'gd77d1t02.flac')).not.toBeChecked()
    expect(columnBox('Date')).not.toBeChecked()
    expect(columnBox('Date').indeterminate).toBe(false)
    expect(writeButton()).toHaveTextContent('Write 16 fields to 2 files')

    await user.click(columnBox('Date'))
    expect(box('Date', '01.flac')).toBeChecked()
  })

  it('selects or clears everything', async () => {
    const user = await openFolder()
    await user.click(selectAll())
    expect(box('Title', '01.flac')).not.toBeChecked()
    expect(selectAll().indeterminate).toBe(false)
    expect(screen.getByRole('button', { name: 'Write 0 fields to 0 files' })).toBeDisabled()

    await user.click(selectAll())
    expect(writeButton()).toHaveTextContent('Write 18 fields to 2 files')
  })

  it('can select only the values that would change', async () => {
    const user = await openFolder()
    await user.click(screen.getByRole('button', { name: 'Select changed only' }))
    expect(box('Artist', '01.flac')).not.toBeChecked()
    expect(box('Track', '01.flac')).not.toBeChecked()
    expect(box('Title', '01.flac')).toBeChecked()
    expect(writeButton()).toHaveTextContent('Write 16 fields to 2 files')
  })

  it('leaves out a file with no fields selected', async () => {
    const user = await openFolder()
    for (const f of [
      'Title',
      'Track',
      'Track total',
      'Disc',
      'Disc total',
      'Album',
      'Artist',
      'Album artist',
      'Date'
    ]) {
      await user.click(box(f, '01.flac'))
    }
    expect(writeButton()).toHaveTextContent('Write 9 fields to 1 file')
  })
})

describe('AudioExport: playing a track', () => {
  it('plays a file from its row, and pauses it again', async () => {
    const user = await openFolder()
    await user.click(screen.getByRole('button', { name: 'Play 01.flac' }))
    const audio = document.querySelector('audio')!
    expect(audio.getAttribute('src')).toBe('setlist-audio://folder/01.flac?v=0')
    expect(screen.getByLabelText('Player')).toHaveTextContent('Playing: 01.flac')
    await user.click(screen.getByRole('button', { name: 'Pause 01.flac' }))
    expect(audio.paused).toBe(true)
    expect(screen.getByRole('button', { name: 'Play 01.flac' })).toBeInTheDocument()
  })

  it('can’t play a file that couldn’t be read', async () => {
    await openFolder()
    expect(screen.getByRole('button', { name: 'Play bad.flac' })).toBeDisabled()
  })

  it('stops playback before writing, and fetches files afresh afterwards', async () => {
    const user = await openFolder()
    await user.click(screen.getByRole('button', { name: 'Play 01.flac' }))
    mock.api.audio.write.mockResolvedValueOnce([{ file: '01.flac', ok: true }])
    await user.click(writeButton())
    const audio = document.querySelector('audio')!
    expect(audio.hasAttribute('src')).toBe(false)
    await screen.findByText(/Tagged/)
    await user.click(screen.getByRole('button', { name: 'Play 01.flac' }))
    expect(audio.getAttribute('src')).toBe('setlist-audio://folder/01.flac?v=1')
  })

  it('stops playback when another folder is chosen', async () => {
    const user = await openFolder()
    await user.click(screen.getByRole('button', { name: 'Play 01.flac' }))
    mock.api.audio.pickFolder.mockResolvedValueOnce({
      folder: '/other',
      files: [{ name: 'x.flac', trackNumber: 1, tags: {} }]
    })
    await user.click(screen.getByRole('button', { name: 'Choose a different folder…' }))
    await screen.findByText('/other')
    const audio = document.querySelector('audio')!
    expect(audio.hasAttribute('src')).toBe(false)
    expect(screen.getByLabelText('Player')).not.toBeVisible()
  })
})

describe('AudioExport: writing', () => {
  it('sends only the selected fields, shows progress, results and refreshed values', async () => {
    const user = await openFolder()
    await user.click(screen.getByRole('button', { name: 'Select changed only' }))
    const pending = deferred<unknown>()
    mock.api.audio.write.mockReturnValueOnce(pending.promise)
    mock.api.audio.rescan.mockResolvedValueOnce({
      ...folder,
      files: [{ ...files[0], tags: { ...files[0].tags, TITLE: ['Minglewood'] } }, ...files.slice(1)]
    })

    await user.click(writeButton())
    const sent = mock.api.audio.write.mock.calls[0][0]
    expect(sent.folder).toBe('/music/gd77-05-08')
    expect(sent.files.map((f: { file: string }) => f.file)).toEqual(['01.flac', 'gd77d1t02.flac'])
    expect(sent.files[0].tags).toEqual({
      TITLE: 'Minglewood',
      TRACKTOTAL: '3',
      DISCNUMBER: '1',
      DISCTOTAL: '2',
      ALBUM,
      ALBUMARTIST: 'Grateful Dead',
      DATE: '1977-05-08'
    })
    expect(Object.keys(sent.files[1].tags)).toHaveLength(9)
    expect(screen.getByRole('button', { name: 'Writing 0 of 2…' })).toBeDisabled()
    expect(box('Title', '01.flac')).toBeDisabled()

    act(() => mock.emitProgress({ done: 1, total: 2 }))
    expect(screen.getByRole('button', { name: 'Writing 1 of 2…' })).toBeInTheDocument()

    await act(async () =>
      pending.resolve([
        { file: '01.flac', ok: true },
        { file: 'gd77d1t02.flac', ok: false, error: 'EBUSY' }
      ])
    )
    expect(screen.getByText('1 tagged, 1 failed (see below).')).toBeInTheDocument()
    expect(within(row('01.flac')).getByText('✓ Written')).toBeInTheDocument()
    expect(within(row('gd77d1t02.flac')).getByText('EBUSY')).toBeInTheDocument()
    expect(mock.api.audio.rescan).toHaveBeenCalledOnce()
    await screen.findByText('✓ Written')
    expect(cell('Title', '01.flac')).toHaveClass('same')
  })

  it('reports success when every file was tagged', async () => {
    const user = await openFolder()
    mock.api.audio.write.mockResolvedValueOnce([
      { file: '01.flac', ok: true },
      { file: 'gd77d1t02.flac', ok: true }
    ])
    await user.click(writeButton())
    expect(await screen.findByText('Tagged 2 files.')).toBeInTheDocument()
  })

  it('ignores progress events when it isn’t writing', async () => {
    await openFolder()
    act(() => mock.emitProgress({ done: 5, total: 9 }))
    expect(writeButton()).toHaveTextContent('Write 18 fields to 2 files')
  })

  it('shows an error when the write is refused', async () => {
    const user = await openFolder()
    mock.api.audio.write.mockRejectedValueOnce(
      new Error('Choose the folder again before writing tags.')
    )
    await user.click(writeButton())
    expect(
      await screen.findByText('Choose the folder again before writing tags.')
    ).toBeInTheDocument()
  })

  it('stops listening for progress when it unmounts', () => {
    const { unmount } = view()
    expect(mock.progressListeners()).toBe(1)
    unmount()
    expect(mock.progressListeners()).toBe(0)
  })
})

describe('AudioExport: lining up by titles', () => {
  const titled: AudioFolder = {
    folder: '/f',
    files: [
      { name: '01.flac', title: 'tuning', tags: { TITLE: ['tuning'] } },
      { name: '02.flac', title: 'Minglewood Blues', tags: { TITLE: ['Minglewood Blues'] } },
      { name: '03.flac', title: 'Loser', tags: { TITLE: ['Loser'] } },
      { name: '04.flac', title: 'Scarlet Begonias', tags: { TITLE: ['Scarlet Begonias'] } }
    ]
  }

  /**
   * Opens a folder in the stateful harness.
   *
   * @param f - The folder to open.
   * @returns The user-event instance.
   */
  async function openInHarness(f: AudioFolder): Promise<ReturnType<typeof userEvent.setup>> {
    const user = userEvent.setup()
    mock.api.audio.pickFolder.mockResolvedValueOnce(f)
    render(<Harness />)
    await user.click(screen.getByRole('button', { name: 'Choose folder…' }))
    await screen.findByRole('table', { name: 'Compare tags' })
    return user
  }

  it('lines the tracks up with the files and can undo it', async () => {
    const user = await openInHarness(titled)
    expect(screen.getByText(/The files’ titles match 3 songs on the setlist/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Line up by titles' }))
    expect(screen.getByLabelText('Title of track 1')).toHaveValue('tuning')
    expect(screen.getByRole('checkbox', { name: 'Track 1 is not a song' })).toBeChecked()
    expect(screen.getByLabelText('Title of track 2')).toHaveValue('Minglewood')
    expect(within(trackRow(2)).getByText('02.flac')).toBeInTheDocument()
    expect(screen.queryByRole('status', { name: 'Title mismatches' })).toBeNull()

    await user.click(screen.getByRole('button', { name: 'Undo line-up' }))
    expect(screen.getByLabelText('Title of track 1')).toHaveValue('Minglewood')
    expect(screen.getAllByLabelText(/^Title of track/)).toHaveLength(3)
    expect(screen.getByRole('button', { name: 'Line up by titles' })).toBeInTheDocument()
  })

  it('stops offering undo once the tracks are edited again', async () => {
    const user = await openInHarness(titled)
    await user.click(screen.getByRole('button', { name: 'Line up by titles' }))
    await user.type(screen.getByLabelText('Title of track 2'), '!')
    expect(screen.queryByRole('button', { name: 'Undo line-up' })).toBeNull()
  })

  it('doesn’t offer it when the files have no useful titles', async () => {
    await openFolder({
      folder: '/f',
      files: ['Track 01', 'Track 02', 'Track 03'].map((t, i) => ({
        name: `${i}.flac`,
        title: t,
        tags: {}
      }))
    })
    expect(screen.queryByRole('button', { name: 'Line up by titles' })).toBeNull()
  })
})

describe('AudioExport: listening', () => {
  it('goes on to the next readable file when one ends', async () => {
    const user = await openFolder()
    await user.click(screen.getByRole('button', { name: 'Play gd77d1t02.flac' }))
    const audio = document.querySelector('audio')!
    act(() => {
      audio.dispatchEvent(new Event('ended'))
    })
    // bad.flac can't be read, so extra.flac is next.
    expect(audio.getAttribute('src')).toBe('setlist-audio://folder/extra.flac?v=0')
    expect(trackRow(3).nextElementSibling).toHaveClass('playing')
  })

  it('has player buttons to skip ahead and play the next file', async () => {
    const user = await openFolder()
    await user.click(screen.getByRole('button', { name: 'Play 01.flac' }))
    expect(screen.getByRole('button', { name: 'Skip ahead 30 seconds' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Next file' }))
    expect(document.querySelector('audio')!.getAttribute('src')).toBe(
      'setlist-audio://folder/gd77d1t02.flac?v=0'
    )
    expect(trackRow(2)).toHaveClass('playing')
  })
})
