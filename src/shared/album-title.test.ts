import { describe, expect, it } from 'vitest'
import { buildAlbumTitle, describePlace } from './album-title'
import type { ShowInfo } from './types'

const ithaca: ShowInfo = {
  artist: 'Grateful Dead',
  date: '1977-05-08',
  venue: 'Barton Hall, Cornell University',
  city: 'Ithaca',
  state: 'NY',
  country: 'United States'
}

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

describe('describePlace', () => {
  it('gives the city and state', () => {
    expect(describePlace({ city: 'Ithaca', state: 'NY', country: 'United States' })).toBe(
      'Ithaca, NY'
    )
  })

  it('falls back to the country when there is no state', () => {
    expect(describePlace({ city: 'London', country: 'England' })).toBe('London, England')
    expect(describePlace({ city: 'London', state: ' ', country: 'England' })).toBe(
      'London, England'
    )
  })

  it('leaves out what is missing', () => {
    expect(describePlace({ city: ' ' })).toBe('')
    expect(describePlace({ city: 'Oakland' })).toBe('Oakland')
  })

  it('names where the details came from', () => {
    const { issues } = buildAlbumTitle({ ...ithaca, venue: '', city: '' }, 'The text file')
    expect(issues).toEqual([
      'The text file doesn’t know the venue.',
      'The text file doesn’t list a city.'
    ])
  })
})
