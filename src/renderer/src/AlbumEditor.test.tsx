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

  it('moves tracks up and down, renumbering them and keeping ids', async () => {
    const user = userEvent.setup()
    const { latest } = setup()
    await user.click(screen.getByRole('button', { name: 'Move track 3 up' }))
    expect(latest().tracks.map((t) => [t.id, t.track, t.title])).toEqual([
      [1, 1, 'Minglewood'],
      [3, 2, 'Scarlet Begonias'],
      [2, 3, 'Loser']
    ])
    await user.click(screen.getByRole('button', { name: 'Move track 1 down' }))
    expect(titles(latest())).toEqual(['Scarlet Begonias', 'Minglewood', 'Loser'])
  })

  it('disables moving the first track up and the last track down', () => {
    setup()
    expect(screen.getByRole('button', { name: 'Move track 1 up' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Move track 3 down' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Move track 2 up' })).toBeEnabled()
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
