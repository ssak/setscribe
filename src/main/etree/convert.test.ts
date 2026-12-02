import { describe, expect, it } from 'vitest'
import {
  decodeEntities,
  etreeDate,
  splitSet,
  toEtreeDate,
  toShowInfo,
  toShowSummary,
  toTracks
} from './convert'
import { cornell, phish } from '../test-utils/etree-fixture'

describe('decodeEntities', () => {
  it('decodes named and numeric entities, leaving unknown ones', () => {
    expect(decodeEntities('A &gt; B &amp; C &#39;D&#x27; &quot;E&quot;&nbsp;&bogus;')).toBe(
      'A > B & C \'D\' "E" &bogus;'
    )
  })
})

describe('etree dates', () => {
  it('reads mm/dd/yy with the year beside it', () => {
    expect(etreeDate('06/05/90', 1990)).toBe('1990-06-05')
    expect(etreeDate('5/8/77', 1977)).toBe('1977-05-08')
  })

  it('falls back to the year when the day is unknown or not real', () => {
    expect(etreeDate('??/??/39', 1939)).toBe('1939')
    expect(etreeDate('02/30/90', 1990)).toBe('1990')
  })

  it('writes yyyy-mm-dd as etree keeps it', () => {
    expect(toEtreeDate('1977-05-08')).toEqual({ date: '05/08/77', year: 1977 })
  })
})

describe('splitSet', () => {
  it('splits comma-separated sets and segues, dropping encore labels and note marks', () => {
    expect(splitSet(phish.set2)).toEqual([
      'Sweet Adeline',
      'You Enjoy Myself',
      'Curtis Lowe',
      'Whipping Post',
      'Golgi Apparatus'
    ])
  })

  it('splits one song per line (keeping commas in titles), and decodes entities', () => {
    expect(
      splitSet("Goin' Down The Road, Feeling Bad\nSaint Stephen -&gt;\nNot Fade Away")
    ).toEqual(["Goin' Down The Road, Feeling Bad", 'Saint Stephen', 'Not Fade Away'])
  })

  it('drops set headings and empty sets', () => {
    expect(splitSet('Set 1:\nA\nEncore:\nB')).toEqual(['A', 'B'])
    expect(splitSet('\n')).toEqual([])
    expect(splitSet(null)).toEqual([])
    expect(splitSet(undefined)).toEqual([])
  })
})

describe('toTracks', () => {
  it('numbers the songs in order, each set on its own disc', () => {
    const tracks = toTracks(cornell)
    expect(tracks).toEqual([
      { title: 'New Minglewood Blues', track: 1, disc: 1 },
      { title: 'Loser', track: 2, disc: 1 },
      { title: 'Lazy Lightning', track: 3, disc: 1 },
      { title: 'Supplication', track: 4, disc: 1 },
      { title: 'Scarlet Begonias', track: 5, disc: 2 },
      { title: 'Fire On The Mountain', track: 6, disc: 2 },
      { title: 'One More Saturday Night', track: 7, disc: 2 }
    ])
    expect(toTracks(phish)).toHaveLength(10)
  })

  it('has no tracks without set lists', () => {
    expect(toTracks({ id: 1, date: '01/01/90', year: 1990 })).toEqual([])
  })
})

describe('toShowInfo and toShowSummary', () => {
  it('gives the show’s details and a summary with an etree id', () => {
    expect(toShowSummary(phish)).toEqual({
      id: 'etree-2613',
      source: 'etree',
      artist: 'Phish',
      date: '1990-06-05',
      venue: "Cat's Cradle",
      city: 'Carrboro',
      state: 'NC',
      songCount: 10
    })
  })

  it('falls back to the given artist, and leaves out an empty state', () => {
    expect(
      toShowInfo({ id: 1, date: '07/04/89', year: 1989, venue: 'A &amp; B', city: null }, 'Band')
    ).toEqual({ artist: 'Band', date: '1989-07-04', venue: 'A & B', city: '' })
    expect(toShowInfo({ id: 1, date: '07/04/89', year: 1989 })).toMatchObject({ artist: '' })
  })
})
