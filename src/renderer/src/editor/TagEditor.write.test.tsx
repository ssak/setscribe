// @vitest-environment jsdom
// TagEditor: reviewing, writing and renaming. Setup: test-utils/editor-harness.tsx.
import { act, render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { deferred } from '../test-utils/api-mock'
import {
  ALBUM,
  album,
  files,
  folder,
  mock,
  Harness,
  onWriting,
  open,
  review,
  writeButton
} from '../test-utils/editor-harness'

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
