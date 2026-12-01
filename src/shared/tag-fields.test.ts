import { describe, expect, it } from 'vitest'
import type { Album } from './types'
import {
  TAG_FIELDS,
  TAG_KEYS,
  existingValue,
  groupComments,
  otherTags,
  renumber,
  tagsForTrack
} from './tag-fields'

const album: Album = {
  albumTitle: ' 1977-05-08 Barton Hall - Ithaca, NY ',
  artist: 'Grateful Dead',
  albumArtist: 'Grateful Dead',
  date: '1977-05-08',
  tracks: [
    { title: 'Minglewood', track: 1, disc: 1 },
    { title: ' Loser ', track: 2, disc: 1 },
    { title: 'Scarlet Begonias', track: 3, disc: 3 }
  ]
}

describe('TAG_FIELDS', () => {
  it('lists the ten fields the app writes, in display order', () => {
    expect(TAG_FIELDS.map((f) => f.key)).toEqual([
      'TITLE',
      'TRACKNUMBER',
      'TRACKTOTAL',
      'DISCNUMBER',
      'DISCTOTAL',
      'ALBUM',
      'ARTIST',
      'ALBUMARTIST',
      'DATE',
      'GENRE'
    ])
    expect([...TAG_KEYS]).toEqual(TAG_FIELDS.map((f) => f.key))
  })
})

describe('groupComments', () => {
  it('groups values by upper-cased key, keeping repeats in order', () => {
    expect(groupComments(['title=A', 'ARTIST=X', 'Artist=Y', 'COMMENT=a=b'])).toEqual({
      TITLE: ['A'],
      ARTIST: ['X', 'Y'],
      COMMENT: ['a=b']
    })
  })

  it('ignores entries with no key', () => {
    expect(groupComments(['NOEQUALS', '=value', 'K='])).toEqual({ K: [''] })
  })
})

describe('existingValue', () => {
  const tags = { TITLE: ['Loser'], ARTIST: ['X', 'Y'], EMPTY: [] }

  it('returns a single value, case-insensitively', () => {
    expect(existingValue(tags, 'title')).toBe('Loser')
  })

  it('joins repeated values', () => {
    expect(existingValue(tags, 'ARTIST')).toBe('X; Y')
  })

  it('returns undefined when the tag is absent', () => {
    expect(existingValue(tags, 'ALBUM')).toBeUndefined()
    expect(existingValue(tags, 'EMPTY')).toBeUndefined()
    expect(existingValue(undefined, 'TITLE')).toBeUndefined()
  })
})

describe('otherTags', () => {
  it('lists unmanaged tags sorted by key', () => {
    expect(
      otherTags({ TITLE: ['x'], GENRE: ['Rock'], COMMENT: ['SBD', 'Betty board'], MOOD: ['Up'] })
    ).toEqual([
      ['COMMENT', 'SBD; Betty board'],
      ['MOOD', 'Up']
    ])
  })

  it('returns nothing for no tags', () => {
    expect(otherTags(undefined)).toEqual([])
    expect(otherTags({})).toEqual([])
  })
})

describe('tagsForTrack', () => {
  it('builds every field, trimming text and computing totals', () => {
    expect(tagsForTrack(album, album.tracks[1])).toEqual({
      TITLE: 'Loser',
      TRACKNUMBER: '2',
      TRACKTOTAL: '3',
      DISCNUMBER: '1',
      DISCTOTAL: '3',
      ALBUM: '1977-05-08 Barton Hall - Ithaca, NY',
      ARTIST: 'Grateful Dead',
      ALBUMARTIST: 'Grateful Dead',
      DATE: '1977-05-08',
      GENRE: ''
    })
  })

  it('uses a track’s own values for shared fields, else the album’s', () => {
    const guest = {
      ...album.tracks[1],
      fields: { ARTIST: ' Grateful Dead w/ Branford ', GENRE: 'Jazz' }
    }
    expect(tagsForTrack({ ...album, genre: 'Rock' }, guest)).toMatchObject({
      ARTIST: 'Grateful Dead w/ Branford',
      ALBUMARTIST: 'Grateful Dead',
      GENRE: 'Jazz'
    })
    expect(tagsForTrack({ ...album, genre: ' Rock ' }, album.tracks[1]).GENRE).toBe('Rock')
  })

  it('gives empty values (meaning "remove") for blank fields', () => {
    const tags = tagsForTrack({ ...album, albumArtist: '  ', date: '' }, album.tracks[0])
    expect(tags.ALBUMARTIST).toBe('')
    expect(tags.DATE).toBe('')
  })

  it('uses a disc total of 0 for an empty album', () => {
    const t = { title: 'x', track: 1, disc: 1 }
    expect(tagsForTrack({ ...album, tracks: [] }, t).DISCTOTAL).toBe('0')
  })
})

describe('renumber', () => {
  it('numbers tracks 1…N in list order and keeps other fields', () => {
    const tracks = [
      { id: 9, title: 'b', track: 5, disc: 2 },
      { id: 3, title: 'a', track: 1, disc: 1 }
    ]
    expect(renumber(tracks)).toEqual([
      { id: 9, title: 'b', track: 1, disc: 2 },
      { id: 3, title: 'a', track: 2, disc: 1 }
    ])
  })

  it('returns the same objects when numbers are already right', () => {
    const tracks = [{ title: 'a', track: 1, disc: 1 }]
    expect(renumber(tracks)[0]).toBe(tracks[0])
  })
})
