// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import type { EditableAlbum } from '../album'
import { DEFAULT_COLUMNS } from './columns'
import { LineUpTable } from './LineUpTable'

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

/**
 * Renders the table (without a folder) with real state.
 *
 * @param initial - The album to start with.
 * @returns The latest album.
 */
function setup(initial: EditableAlbum = start): { latest: () => EditableAlbum } {
  let current = initial
  function Harness(): React.JSX.Element {
    const [album, setAlbum] = useState(initial)
    current = album
    return (
      <LineUpTable
        album={album}
        onChange={setAlbum}
        files={[]}
        hasFolder={false}
        playback={{ file: null, playing: false, onToggle: vi.fn() }}
        columns={[...DEFAULT_COLUMNS]}
      />
    )
  }
  render(<Harness />)
  return { latest: () => current }
}

const titles = (album: EditableAlbum): string[] => album.tracks.map((t) => t.title)
/** The track rows (below the two header rows). */
const rows = (): HTMLElement[] => screen.getAllByRole('row').slice(2)

/**
 * Lays the track rows out 40px apart (jsdom does no layout).
 */
function layOutRows(): void {
  rows().forEach((row, i) => {
    row.getBoundingClientRect = () => new DOMRect(0, i * 40, 500, 40)
  })
}

/**
 * Drags a track's handle to vertical positions and lets go.
 *
 * @param track - The track's number.
 * @param ys - Pointer positions to move through before letting go.
 */
function dragTrack(track: number, ...ys: number[]): void {
  const handle = screen.getByRole('button', { name: `Reorder track ${track}` })
  fireEvent.pointerDown(handle, { button: 0, pointerId: 1, clientY: (track - 1) * 40 + 20 })
  layOutRows()
  for (const y of ys) fireEvent.pointerMove(handle, { pointerId: 1, clientY: y })
  fireEvent.pointerUp(handle, { pointerId: 1 })
}

describe('LineUpTable: dragging tracks', () => {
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
    expect(rows()[0]).toHaveClass('dragging')
    expect(screen.getByRole('table', { name: 'Tracks' })).toHaveClass('reordering')
    fireEvent.pointerMove(handle, { pointerId: 1, clientY: 70 })
    expect(rows()[2]).toHaveClass('drop-before')
    fireEvent.pointerMove(handle, { pointerId: 1, clientY: 110 })
    expect(rows()[2]).toHaveClass('drop-after')
    fireEvent.pointerMove(handle, { pointerId: 1, clientY: 30 })
    expect(rows().some((r) => /drop-/.test(r.className))).toBe(false)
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
    expect(rows()[0]).not.toHaveClass('dragging')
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

  it('scrolls the window while dragging near its top or bottom edge', () => {
    setup()
    const scrollBy = vi.spyOn(window, 'scrollBy').mockImplementation(() => {})
    const handle = screen.getByRole('button', { name: 'Reorder track 2' })
    fireEvent.pointerDown(handle, { button: 0, pointerId: 1, clientY: 60 })
    layOutRows()
    fireEvent.pointerMove(handle, { pointerId: 1, clientY: 10 })
    expect(scrollBy).toHaveBeenLastCalledWith(0, -12)
    fireEvent.pointerMove(handle, { pointerId: 1, clientY: window.innerHeight - 10 })
    expect(scrollBy).toHaveBeenLastCalledWith(0, 12)
    fireEvent.pointerMove(handle, { pointerId: 1, clientY: 100 })
    expect(scrollBy).toHaveBeenCalledTimes(2)
    fireEvent.pointerUp(handle, { pointerId: 1 })
  })

  it('keeps dragging through other keys, and ignores ↑/↓ mid-drag', () => {
    const { latest } = setup()
    const handle = screen.getByRole('button', { name: 'Reorder track 1' })
    fireEvent.pointerDown(handle, { button: 0, pointerId: 1, clientY: 20 })
    layOutRows()
    fireEvent.pointerMove(handle, { pointerId: 1, clientY: 200 })
    fireEvent.keyDown(handle, { key: 'Shift' })
    fireEvent.keyDown(handle, { key: 'ArrowDown' })
    expect(latest()).toBe(start)
    fireEvent.pointerUp(handle, { pointerId: 1 })
    expect(titles(latest())).toEqual(['Loser', 'Scarlet Begonias', 'Minglewood'])
  })

  it('ignores other keys on a handle', () => {
    const { latest } = setup()
    fireEvent.keyDown(screen.getByRole('button', { name: 'Reorder track 2' }), { key: 'x' })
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
    await user.keyboard('{ArrowDown}')
    expect(titles(latest())).toEqual(['Minglewood', 'Loser', 'Scarlet Begonias'])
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
})

describe('LineUpTable: without a folder', () => {
  it('shows the tags only, and adds a first track on disc 1 to an empty list', async () => {
    const user = userEvent.setup()
    const { latest } = setup({ ...start, tracks: [] })
    expect(screen.queryByText('Your files · folder order')).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Add track' }))
    expect(latest().tracks).toEqual([{ id: 1, title: '', track: 1, disc: 1 }])
    // Nothing to compare a value with.
    expect(screen.getByLabelText('Title of track 1').closest('td')).not.toHaveClass('changed')
  })
})
