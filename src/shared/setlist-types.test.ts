import { describe, expect, it } from 'vitest'
import {
  bestDate,
  buildAlbumTitle,
  formatMp3tagLines,
  toIsoDate,
  type ShowInfo,
  type Track
} from './setlist-types'

const ithaca: ShowInfo = {
  artist: 'Grateful Dead',
  date: '1977-05-08',
  venue: 'Barton Hall, Cornell University',
  city: 'Ithaca',
  state: 'NY',
  country: 'United States'
}

describe('toIsoDate', () => {
  it('converts dd-MM-yyyy to yyyy-mm-dd', () => {
    expect(toIsoDate('08-05-1977')).toBe('1977-05-08')
  })

  it('ignores surrounding whitespace', () => {
    expect(toIsoDate('  31-12-1978 ')).toBe('1978-12-31')
  })

  it('accepts leap days only in leap years', () => {
    expect(toIsoDate('29-02-1980')).toBe('1980-02-29')
    expect(toIsoDate('29-02-1981')).toBeNull()
  })

  it.each(['31-02-1978', '00-05-1977', '08-13-1977', '00-00-1977'])(
    'rejects the impossible date %s',
    (value) => {
      expect(toIsoDate(value)).toBeNull()
    }
  )

  it.each(['1977-05-08', '8-5-1977', '08/05/1977', '', 'May 8 1977'])(
    'rejects the wrongly formatted value %j',
    (value) => {
      expect(toIsoDate(value)).toBeNull()
    }
  )
})

describe('bestDate', () => {
  it('returns the full ISO date when it can be read', () => {
    expect(bestDate('08-05-1977')).toBe('1977-05-08')
  })

  it('falls back to just the year', () => {
    expect(bestDate('00-00-1977')).toBe('1977')
    expect(bestDate('31-02-1978')).toBe('1978')
  })

  it('returns the raw value when not even a year can be found', () => {
    expect(bestDate('unknown')).toBe('unknown')
  })
})

describe('buildAlbumTitle', () => {
  it('builds "yyyy-mm-dd Venue - City, State" with no issues when everything is present', () => {
    expect(buildAlbumTitle(ithaca)).toEqual({
      title: '1977-05-08 Barton Hall, Cornell University - Ithaca, NY',
      issues: []
    })
  })

  it('trims venue, city and state', () => {
    const { title, issues } = buildAlbumTitle({
      ...ithaca,
      venue: ' Barton Hall ',
      city: ' Ithaca ',
      state: ' NY '
    })
    expect(title).toBe('1977-05-08 Barton Hall - Ithaca, NY')
    expect(issues).toEqual([])
  })

  it('flags a missing state and suggests the country instead', () => {
    const { title, issues } = buildAlbumTitle({
      ...ithaca,
      venue: 'Wembley Empire Pool',
      city: 'London',
      state: undefined,
      country: 'United Kingdom'
    })
    expect(title).toBe('1977-05-08 Wembley Empire Pool - London, United Kingdom')
    expect(issues).toEqual(['There’s no state for this venue (country: United Kingdom).'])
  })

  it('flags a missing state with no country to fall back on', () => {
    const { title, issues } = buildAlbumTitle({ ...ithaca, state: '  ', country: undefined })
    expect(title).toBe('1977-05-08 Barton Hall, Cornell University - Ithaca')
    expect(issues).toEqual(['There’s no state for this venue.'])
  })

  it.each([
    ['Unknown Venue', '1977-05-08 Unknown Venue - Ithaca, NY'],
    ['unknown venue', '1977-05-08 unknown venue - Ithaca, NY'],
    ['', '1977-05-08 Unknown Venue - Ithaca, NY']
  ])('flags the venue %j', (venue, title) => {
    const result = buildAlbumTitle({ ...ithaca, venue })
    expect(result.title).toBe(title)
    expect(result.issues).toEqual(['setlist.fm doesn’t know the venue.'])
  })

  it('flags a venue name containing " - "', () => {
    const { issues } = buildAlbumTitle({ ...ithaca, venue: 'Winterland - Closing Night' })
    expect(issues).toEqual(['The venue name contains " - ", which makes the title ambiguous.'])
  })

  it('does not flag a hyphen without spaces', () => {
    expect(buildAlbumTitle({ ...ithaca, venue: 'Hollywood-Bowl' }).issues).toEqual([])
  })

  it('flags a missing city and leaves it out of the title', () => {
    const { title, issues } = buildAlbumTitle({ ...ithaca, city: '' })
    expect(title).toBe('1977-05-08 Barton Hall, Cornell University - NY')
    expect(issues).toEqual(['setlist.fm doesn’t list a city.'])
  })

  it('flags a date that is not yyyy-mm-dd', () => {
    const { issues } = buildAlbumTitle({ ...ithaca, date: '1977' })
    expect(issues).toEqual(['The show date "1977" isn\'t a valid date.'])
  })

  it('collects every issue and omits the place when nothing is known', () => {
    const { title, issues } = buildAlbumTitle({
      artist: 'X',
      date: 'bad',
      venue: '',
      city: ''
    })
    expect(title).toBe('bad Unknown Venue')
    expect(issues).toHaveLength(4)
  })
})

describe('formatMp3tagLines', () => {
  const tracks: Track[] = [
    { title: 'Minglewood', track: 1, disk: 1 },
    { title: 'Scarlet Begonias', track: 2, disk: 2 }
  ]

  it('produces one date|album|title|track|disk row per song', () => {
    expect(formatMp3tagLines({ show: ithaca, albumTitle: 'Album', tracks })).toEqual([
      '1977-05-08|Album|Minglewood|1|1',
      '1977-05-08|Album|Scarlet Begonias|2|2'
    ])
  })

  it('returns no rows for no songs', () => {
    expect(formatMp3tagLines({ show: ithaca, albumTitle: 'Album', tracks: [] })).toEqual([])
  })

  it('keeps every row at exactly five columns when a field contains "|"', () => {
    const [row] = formatMp3tagLines({
      show: ithaca,
      albumTitle: 'Live | Loud',
      tracks: [{ title: 'Help!|Slipknot!', track: 1, disk: 1 }]
    })
    expect(row.split('|')).toHaveLength(5)
    expect(row).toBe('1977-05-08|Live / Loud|Help!/Slipknot!|1|1')
  })

  it('keeps each song on one line when a field contains a line break', () => {
    const lines = formatMp3tagLines({
      show: ithaca,
      albumTitle: 'Album',
      tracks: [{ title: 'Jam\r\nreprise', track: 1, disk: 1 }]
    })
    expect(lines).toEqual(['1977-05-08|Album|Jam reprise|1|1'])
  })
})
