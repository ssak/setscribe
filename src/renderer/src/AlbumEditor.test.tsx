// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it } from 'vitest'
import type { EditableAlbum } from './album'
import { AlbumEditor } from './AlbumEditor'

const start: EditableAlbum = {
  albumTitle: '1977-05-08 Barton Hall - Ithaca, NY',
  artist: 'Grateful Dead',
  albumArtist: 'Grateful Dead',
  date: '1977-05-08',
  tracks: [
    { id: 1, title: 'Minglewood', track: 1, disc: 1 },
    { id: 2, title: 'Loser', track: 2, disc: 1 },
    { id: 3, title: 'Scarlet Begonias', track: 3, disc: 2 }
  ]
}

/** Render the editor with real state and expose the latest album. */
function setup(initial: EditableAlbum = start): { latest: () => EditableAlbum } {
  let current = initial
  function Harness(): React.JSX.Element {
    const [album, setAlbum] = useState(initial)
    current = album
    return <AlbumEditor album={album} onChange={setAlbum} />
  }
  render(<Harness />)
  return { latest: () => current }
}

const titles = (album: EditableAlbum): string[] => album.tracks.map((t) => t.title)

describe('AlbumEditor: album fields', () => {
  it('shows the downloaded values', () => {
    setup()
    expect(screen.getByLabelText('Album title')).toHaveValue(start.albumTitle)
    expect(screen.getByLabelText('Artist')).toHaveValue('Grateful Dead')
    expect(screen.getByLabelText('Album artist')).toHaveValue('Grateful Dead')
    expect(screen.getByLabelText('Date')).toHaveValue('1977-05-08')
  })

  it('edits the album title and date', async () => {
    const user = userEvent.setup()
    const { latest } = setup()
    await user.clear(screen.getByLabelText('Album title'))
    await user.type(screen.getByLabelText('Album title'), 'New title')
    await user.clear(screen.getByLabelText('Date'))
    await user.type(screen.getByLabelText('Date'), '1977')
    expect(latest()).toMatchObject({ albumTitle: 'New title', date: '1977' })
  })

  it('keeps album artist in step with artist while they match', async () => {
    const user = userEvent.setup()
    const { latest } = setup()
    await user.clear(screen.getByLabelText('Artist'))
    await user.type(screen.getByLabelText('Artist'), 'The Dead')
    expect(latest()).toMatchObject({ artist: 'The Dead', albumArtist: 'The Dead' })
  })

  it('stops following once album artist is set separately', async () => {
    const user = userEvent.setup()
    const { latest } = setup()
    await user.clear(screen.getByLabelText('Album artist'))
    await user.type(screen.getByLabelText('Album artist'), 'Various')
    await user.clear(screen.getByLabelText('Artist'))
    await user.type(screen.getByLabelText('Artist'), 'Jerry Garcia')
    expect(latest()).toMatchObject({ artist: 'Jerry Garcia', albumArtist: 'Various' })
  })
})

describe('AlbumEditor: tracks', () => {
  it('lists the tracks in order with their numbers and discs', () => {
    setup()
    expect(screen.getByLabelText('Title of track 3')).toHaveValue('Scarlet Begonias')
    expect(screen.getByLabelText('Disc of track 3')).toHaveValue(2)
  })

  it('edits a title', async () => {
    const user = userEvent.setup()
    const { latest } = setup()
    await user.type(screen.getByLabelText('Title of track 2'), ' (reprise)')
    expect(titles(latest())[1]).toBe('Loser (reprise)')
  })

  it('marks an empty title as invalid', async () => {
    const user = userEvent.setup()
    setup()
    await user.clear(screen.getByLabelText('Title of track 1'))
    expect(screen.getByLabelText('Title of track 1')).toHaveClass('invalid')
  })

  it('edits a disc number, never going below 1', () => {
    const { latest } = setup()
    fireEvent.change(screen.getByLabelText('Disc of track 1'), { target: { value: '3' } })
    expect(latest().tracks[0].disc).toBe(3)
    fireEvent.change(screen.getByLabelText('Disc of track 1'), { target: { value: '0' } })
    expect(latest().tracks[0].disc).toBe(1)
    fireEvent.change(screen.getByLabelText('Disc of track 1'), { target: { value: '' } })
    expect(latest().tracks[0].disc).toBe(1)
    fireEvent.change(screen.getByLabelText('Disc of track 1'), { target: { value: '2.7' } })
    expect(latest().tracks[0].disc).toBe(2)
  })

  /**
   * Lays the track rows out 40px apart (jsdom does no layout).
   *
   * @returns Nothing.
   */
  function layOutRows(): void {
    screen
      .getAllByRole('row')
      .slice(1)
      .forEach((row, i) => {
        row.getBoundingClientRect = () => new DOMRect(0, i * 40, 500, 40)
      })
  }

  /**
   * Drags a track's handle to a vertical position and lets go.
   *
   * @param track - The track's number.
   * @param ys - Pointer positions to move through before letting go.
   * @returns Nothing.
   */
  function dragTrack(track: number, ...ys: number[]): void {
    const handle = screen.getByRole('button', { name: `Reorder track ${track}` })
    fireEvent.pointerDown(handle, { button: 0, pointerId: 1, clientY: (track - 1) * 40 + 20 })
    layOutRows()
    for (const y of ys) fireEvent.pointerMove(handle, { pointerId: 1, clientY: y })
    fireEvent.pointerUp(handle, { pointerId: 1 })
  }

  it('drags a track up, renumbering the tracks and keeping ids', () => {
    const { latest } = setup()
    dragTrack(3, 70, 30)
    expect(latest().tracks.map((t) => [t.id, t.track, t.title])).toEqual([
      [1, 1, 'Minglewood'],
      [3, 2, 'Scarlet Begonias'],
      [2, 3, 'Loser']
    ])
  })

  it('drags a track to the end and to the top', () => {
    const { latest } = setup()
    dragTrack(1, 200)
    expect(titles(latest())).toEqual(['Loser', 'Scarlet Begonias', 'Minglewood'])
    dragTrack(3, -10)
    expect(titles(latest())).toEqual(['Minglewood', 'Loser', 'Scarlet Begonias'])
  })

  it('shows where the track will land while dragging, and dims it', () => {
    setup()
    const handle = screen.getByRole('button', { name: 'Reorder track 1' })
    fireEvent.pointerDown(handle, { button: 0, pointerId: 1, clientY: 20 })
    layOutRows()
    const rows = screen.getAllByRole('row').slice(1)
    expect(rows[0]).toHaveClass('dragging')
    fireEvent.pointerMove(handle, { pointerId: 1, clientY: 70 })
    expect(rows[2]).toHaveClass('drop-before')
    fireEvent.pointerMove(handle, { pointerId: 1, clientY: 110 })
    expect(rows[2]).toHaveClass('drop-after')
    fireEvent.pointerMove(handle, { pointerId: 1, clientY: 30 })
    expect(rows.some((r) => /drop-/.test(r.className))).toBe(false)
  })

  it('leaves the order alone when dropped where it started', () => {
    const { latest } = setup()
    dragTrack(2, 50, 60)
    expect(latest()).toBe(start)
  })

  it('cancels a drag with Escape or a cancelled pointer', () => {
    const { latest } = setup()
    const handle = screen.getByRole('button', { name: 'Reorder track 1' })
    fireEvent.pointerDown(handle, { button: 0, pointerId: 1, clientY: 20 })
    layOutRows()
    fireEvent.pointerMove(handle, { pointerId: 1, clientY: 200 })
    fireEvent.keyDown(handle, { key: 'Escape' })
    fireEvent.pointerUp(handle, { pointerId: 1 })
    expect(latest()).toBe(start)

    fireEvent.pointerDown(handle, { button: 0, pointerId: 2, clientY: 20 })
    layOutRows()
    fireEvent.pointerMove(handle, { pointerId: 2, clientY: 200 })
    fireEvent.pointerCancel(handle, { pointerId: 2 })
    fireEvent.pointerUp(handle, { pointerId: 2 })
    expect(latest()).toBe(start)
    expect(screen.getAllByRole('row')[1]).not.toHaveClass('dragging')
  })

  it('ignores drags with buttons other than the main one', () => {
    const { latest } = setup()
    const handle = screen.getByRole('button', { name: 'Reorder track 1' })
    fireEvent.pointerDown(handle, { button: 2, pointerId: 1, clientY: 20 })
    layOutRows()
    fireEvent.pointerMove(handle, { pointerId: 1, clientY: 200 })
    fireEvent.pointerUp(handle, { pointerId: 1 })
    expect(latest()).toBe(start)
  })

  it('moves a track with the arrow keys, keeping focus on it and announcing the move', async () => {
    const user = userEvent.setup()
    const { latest } = setup()
    screen.getByRole('button', { name: 'Reorder track 3' }).focus()
    await user.keyboard('{ArrowUp}')
    expect(titles(latest())).toEqual(['Minglewood', 'Scarlet Begonias', 'Loser'])
    expect(screen.getByRole('button', { name: 'Reorder track 2' })).toHaveFocus()
    expect(screen.getByText('Moved track 3 to position 2 of 3.')).toBeInTheDocument()
    await user.keyboard('{ArrowUp}')
    expect(titles(latest())).toEqual(['Scarlet Begonias', 'Minglewood', 'Loser'])
    expect(screen.getByRole('button', { name: 'Reorder track 1' })).toHaveFocus()
    await user.keyboard('{ArrowDown}{ArrowDown}')
    expect(titles(latest())).toEqual(['Minglewood', 'Loser', 'Scarlet Begonias'])
    expect(screen.getByRole('button', { name: 'Reorder track 3' })).toHaveFocus()
  })

  it('does nothing for ↑ on the first track or ↓ on the last', async () => {
    const user = userEvent.setup()
    const { latest } = setup()
    screen.getByRole('button', { name: 'Reorder track 1' }).focus()
    await user.keyboard('{ArrowUp}')
    screen.getByRole('button', { name: 'Reorder track 3' }).focus()
    await user.keyboard('{ArrowDown}')
    expect(latest()).toBe(start)
  })

  it('no longer has up and down buttons', () => {
    setup()
    expect(screen.queryByRole('button', { name: /Move track/ })).toBeNull()
  })

  it('deletes a track and renumbers the rest', async () => {
    const user = userEvent.setup()
    const { latest } = setup()
    await user.click(screen.getByRole('button', { name: 'Delete track 2' }))
    expect(latest().tracks.map((t) => [t.id, t.track])).toEqual([
      [1, 1],
      [3, 2]
    ])
  })

  it('adds an empty track at the end, on the last track’s disc, with a new id', async () => {
    const user = userEvent.setup()
    const { latest } = setup()
    await user.click(screen.getByRole('button', { name: 'Add track' }))
    expect(latest().tracks.at(-1)).toEqual({ id: 4, title: '', track: 4, disc: 2 })
    expect(screen.getByLabelText('Title of track 4')).toHaveValue('')
  })

  it('adds a first track on disc 1 to an empty list', async () => {
    const user = userEvent.setup()
    const { latest } = setup({ ...start, tracks: [] })
    await user.click(screen.getByRole('button', { name: 'Add track' }))
    expect(latest().tracks).toEqual([{ id: 1, title: '', track: 1, disc: 1 }])
  })
})
