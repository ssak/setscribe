import { describe, expect, it } from 'vitest'
import type { LookupResult } from '../../shared/types'
import {
  albumFromLookup,
  albumProblems,
  applyShared,
  describeTrackCount,
  sharedState,
  withTrackValue,
  type EditableAlbum
} from './album'

const result: LookupResult = {
  show: { artist: 'Grateful Dead', date: '1977-05-08', venue: 'V', city: 'C', state: 'NY' },
  tracks: [
    { title: 'A', track: 1, disc: 1 },
    { title: 'B', track: 2, disc: 2 }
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
        { id: 1, title: 'A', track: 1, disc: 1 },
        { id: 2, title: 'B', track: 2, disc: 2 }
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
    const one = album({ tracks: [{ id: 1, title: ' ', track: 1, disc: 1 }] })
    expect(albumProblems(one)).toEqual(['Track 1 has no title.'])
    const two = album({
      tracks: [
        { id: 1, title: '', track: 1, disc: 1 },
        { id: 2, title: 'ok', track: 2, disc: 1 },
        { id: 3, title: '', track: 3, disc: 1 }
      ]
    })
    expect(albumProblems(two)).toEqual(['Tracks 1, 3 have no title.'])
  })
})

describe('shared values', () => {
  const show: EditableAlbum = {
    albumTitle: 'A',
    artist: 'Grateful Dead',
    albumArtist: 'Grateful Dead',
    date: '1977-05-08',
    tracks: [
      { id: 1, title: 'x', track: 1, disc: 1 },
      { id: 2, title: 'y', track: 2, disc: 1, fields: { ALBUMARTIST: 'GD', DATE: '1977' } }
    ]
  }

  it('says what every track shares, or that they differ', () => {
    expect(sharedState(show, 'ARTIST')).toEqual({ value: 'Grateful Dead', mixed: false })
    expect(sharedState(show, 'DATE')).toEqual({ value: '', mixed: true })
    expect(sharedState(show, 'GENRE')).toEqual({ value: '', mixed: false })
    expect(sharedState({ ...show, tracks: [] }, 'ALBUM')).toEqual({ value: 'A', mixed: false })
  })

  it('gives every track a value, dropping their own', () => {
    for (const [key, value, prop] of [
      ['ALBUM', 'B', 'albumTitle'],
      ['ARTIST', 'The Dead', 'artist'],
      ['ALBUMARTIST', 'Dead', 'albumArtist'],
      ['DATE', '1978', 'date'],
      ['GENRE', 'Jam', 'genre']
    ] as const) {
      const next = applyShared(show, key, value)
      expect(next[prop]).toBe(value)
      expect(next.tracks.every((t) => t.fields?.[key] === undefined)).toBe(true)
      expect(sharedState(next, key)).toEqual({ value, mixed: false })
    }
    // Other fields' own values are kept.
    expect(applyShared(show, 'DATE', '1978').tracks[1].fields).toEqual({ ALBUMARTIST: 'GD' })
  })

  it('keeps a track’s own value only while it differs from the album’s', () => {
    const own = withTrackValue(show, show.tracks[0], 'ARTIST', 'Jerry Garcia')
    expect(own.fields).toEqual({ ARTIST: 'Jerry Garcia' })
    expect(withTrackValue(show, own, 'ARTIST', 'Grateful Dead').fields).toEqual({})
  })

  it('needs an album title for every track', () => {
    const titled = {
      ...show,
      albumTitle: '',
      tracks: show.tracks.map((t) => ({ ...t, fields: { ALBUM: 'Own' } }))
    }
    expect(albumProblems(titled)).not.toContain('Set an album title to export this show.')
    expect(albumProblems({ ...titled, tracks: [titled.tracks[0], show.tracks[0]] })).toContain(
      'Set an album title to export this show.'
    )
  })
})

describe('describeTrackCount', () => {
  const tracks = [
    { id: 4, title: 'Minglewood', track: 1, disc: 1 },
    { id: 7, title: 'Scarlet Begonias', track: 2, disc: 2 }
  ]

  it('counts songs and other tracks', () => {
    expect(describeTrackCount(tracks)).toBe('2 songs')
    expect(describeTrackCount([{ ...tracks[0], notSong: true }, tracks[1]])).toBe(
      '1 song · 1 other track'
    )
  })
})
