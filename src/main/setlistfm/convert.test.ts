import { describe, expect, it } from 'vitest'
import { cornell } from '../test-utils/setlist-fixture'
import { byDate, toApiDate, toShowInfo, toShowSummary, toTracks } from './convert'

describe('toTracks', () => {
  it('numbers songs continuously and starts a new disc for each non-encore set', () => {
    expect(toTracks(cornell)).toEqual([
      { title: 'Minglewood', track: 1, disc: 1 },
      { title: 'Loser', track: 2, disc: 1 },
      { title: 'Scarlet Begonias', track: 3, disc: 2 },
      { title: 'One More Saturday Night', track: 4, disc: 2 }
    ])
  })

  it('keeps several encores on the last set’s disc', () => {
    const tracks = toTracks({
      ...cornell,
      sets: {
        set: [
          { song: [{ name: 'A' }] },
          { encore: 1, song: [{ name: 'B' }] },
          { encore: 2, song: [{ name: 'C' }] }
        ]
      }
    })
    expect(tracks.map((t) => t.disc)).toEqual([1, 1, 1])
  })

  it('puts a lone encore set on disc 1, not disc 0', () => {
    const tracks = toTracks({ ...cornell, sets: { set: [{ encore: 1, song: [{ name: 'A' }] }] } })
    expect(tracks).toEqual([{ title: 'A', track: 1, disc: 1 }])
  })

  it('reads the documented top-level "set" shape too', () => {
    const tracks = toTracks({ ...cornell, sets: undefined, set: [{ song: [{ name: 'A' }] }] })
    expect(tracks).toEqual([{ title: 'A', track: 1, disc: 1 }])
  })

  it('returns no tracks for a setlist with no sets or no songs', () => {
    expect(toTracks({ ...cornell, sets: undefined })).toEqual([])
    expect(toTracks({ ...cornell, sets: {} })).toEqual([])
    expect(toTracks({ ...cornell, sets: { set: [{ name: 'Set 1' } as never] } })).toEqual([])
  })
})

describe('toShowInfo', () => {
  it('extracts artist, ISO date, venue and place', () => {
    expect(toShowInfo(cornell, 'fallback')).toEqual({
      artist: 'Grateful Dead',
      date: '1977-05-08',
      venue: 'Barton Hall, Cornell University',
      city: 'Ithaca',
      state: 'NY',
      country: 'United States'
    })
  })

  it('uses the full state name when there is no state code', () => {
    const show = toShowInfo(
      { ...cornell, venue: { name: 'V', city: { name: 'C', state: 'New York' } } },
      'x'
    )
    expect(show.state).toBe('New York')
  })

  it('falls back to the searched band name and empty venue fields', () => {
    expect(toShowInfo({ id: '2', eventDate: '00-00-1970' }, 'Phish')).toEqual({
      artist: 'Phish',
      date: '1970',
      venue: '',
      city: '',
      state: undefined,
      country: undefined
    })
  })
})

describe('toShowSummary', () => {
  it('summarises a show for a list', () => {
    expect(toShowSummary({ ...cornell, tour: { name: 'Spring 1977' } })).toEqual({
      id: '1',
      date: '1977-05-08',
      artist: 'Grateful Dead',
      venue: 'Barton Hall, Cornell University',
      city: 'Ithaca',
      state: 'NY',
      country: 'United States',
      tour: 'Spring 1977',
      songCount: 4
    })
  })

  it('uses the fallback artist and leaves out missing details', () => {
    expect(toShowSummary({ id: '9', eventDate: '01-01-1970' }, 'Phish')).toEqual({
      id: '9',
      date: '1970-01-01',
      artist: 'Phish',
      venue: '',
      city: '',
      songCount: 0
    })
  })
})

describe('toApiDate', () => {
  it('converts yyyy-mm-dd to dd-MM-yyyy', () => {
    expect(toApiDate(' 1977-05-08 ')).toBe('08-05-1977')
  })

  it.each([
    ['1977-5-8', /yyyy-mm-dd/],
    ['1977-02-30', /Not a real date/]
  ])('rejects %j', (date, message) => {
    expect(() => toApiDate(date)).toThrow(message)
  })
})

describe('byDate', () => {
  it('sorts oldest first, putting the earlier of two same-day shows first', () => {
    const s = (id: string, date: string) => ({
      id,
      date,
      artist: '',
      venue: '',
      city: '',
      songCount: 1
    })
    // setlist.fm order: newest first, late show before early show
    const sorted = byDate([s('b', '1970-01-18'), s('a', '1970-01-18'), s('c', '1969-12-31')])
    expect(sorted.map((x) => x.id)).toEqual(['c', 'a', 'b'])
  })
})
