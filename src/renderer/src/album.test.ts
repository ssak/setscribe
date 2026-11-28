import { describe, expect, it } from 'vitest'
import type { LookupResult } from '../../shared/setlist-types'
import { albumFromLookup, albumProblems, nextTrackId, type EditableAlbum } from './album'

const result: LookupResult = {
  show: { artist: 'Grateful Dead', date: '1977-05-08', venue: 'V', city: 'C', state: 'NY' },
  tracks: [
    { title: 'A', track: 1, disk: 1 },
    { title: 'B', track: 2, disk: 2 }
  ],
  suggestedTitle: 'S',
  titleIssues: []
}

const album = (patch: Partial<EditableAlbum> = {}): EditableAlbum => ({
  ...albumFromLookup(result, 'Title'),
  ...patch
})

describe('albumFromLookup', () => {
  it('copies the show details, sets album artist to the artist and gives tracks ids', () => {
    expect(albumFromLookup(result, 'My title')).toEqual({
      albumTitle: 'My title',
      artist: 'Grateful Dead',
      albumArtist: 'Grateful Dead',
      date: '1977-05-08',
      tracks: [
        { id: 1, title: 'A', track: 1, disk: 1 },
        { id: 2, title: 'B', track: 2, disk: 2 }
      ]
    })
  })
})

describe('albumProblems', () => {
  it('finds nothing wrong with a complete album', () => {
    expect(albumProblems(album())).toEqual([])
  })

  it('needs an album title', () => {
    expect(albumProblems(album({ albumTitle: '  ' }))).toEqual([
      'Set an album title to export this show.'
    ])
  })

  it('needs at least one track', () => {
    expect(albumProblems(album({ tracks: [] }))).toEqual(['Add at least one track.'])
  })

  it('names untitled tracks', () => {
    const one = album({ tracks: [{ id: 1, title: ' ', track: 1, disk: 1 }] })
    expect(albumProblems(one)).toEqual(['Track 1 has no title.'])
    const two = album({
      tracks: [
        { id: 1, title: '', track: 1, disk: 1 },
        { id: 2, title: 'ok', track: 2, disk: 1 },
        { id: 3, title: '', track: 3, disk: 1 }
      ]
    })
    expect(albumProblems(two)).toEqual(['Tracks 1, 3 have no title.'])
  })
})

describe('nextTrackId', () => {
  it('is one more than the highest id', () => {
    expect(
      nextTrackId([
        { id: 4, title: '', track: 1, disk: 1 },
        { id: 2, title: '', track: 2, disk: 1 }
      ])
    ).toBe(5)
  })

  it('starts at 1 for an empty list', () => {
    expect(nextTrackId([])).toBe(1)
  })
})
