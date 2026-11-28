import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { SetlistService } from '.'
import { toShowInfo, toTracks } from './convert'
import {
  GD,
  OTHER,
  cornell,
  mockSetlistfm,
  page,
  show,
  type MockSetlistfm
} from '../test-utils/setlist-fixture'

let api: MockSetlistfm
let service: SetlistService

beforeEach(() => {
  vi.stubEnv('SETLISTFM_API_KEY', 'test-key')
  api = mockSetlistfm()
  service = api.service()
})

describe('getYearRange', () => {
  it('reads the newest and oldest pages of the band’s setlists', async () => {
    api.replies(
      { body: page([show('a', '05-07-2015'), show('b', '04-07-2015')], { total: 45 }) },
      { body: page([show('c', '12-05-1965'), show('d', '01-04-1965')], { total: 45, page: 3 }) }
    )
    expect(await service.yearRange(GD)).toEqual({ first: 1965, last: 2015 })
    expect(api.calledUrl(1).pathname).toBe(`/rest/1.0/artist/${GD}/setlists`)
    expect(api.calledUrl(1).searchParams.get('p')).toBe('3')
  })

  it('needs only one request when everything fits on one page', async () => {
    api.replies({ body: page([show('a', '01-01-2001'), show('b', '01-01-1999')]) })
    expect(await service.yearRange(OTHER)).toEqual({ first: 1999, last: 2001 })
    expect(api.fetch).toHaveBeenCalledTimes(1)
  })

  it('returns null for a band with no setlists', async () => {
    api.replies({ status: 404 })
    expect(await service.yearRange(OTHER)).toBeNull()
    api.replies({ body: page([]) })
    expect(await service.yearRange(OTHER)).toBeNull()
  })

  it('returns null when no date can be read', async () => {
    api.replies({ body: page([show('a', 'unknown')]) })
    expect(await service.yearRange(OTHER)).toBeNull()
  })
})

describe('countYearShows', () => {
  it('reads the total from the first page of the year, and caches it', async () => {
    api.replies({ body: page([show('a', '08-05-1977')], { total: 60 }) })
    expect(await service.countYear(GD, 1977)).toBe(60)
    expect(await service.countYear(GD, 1977)).toBe(60)
    expect(api.fetch).toHaveBeenCalledTimes(1)
    expect(Object.fromEntries(api.calledUrl().searchParams)).toEqual({
      artistMbid: GD,
      year: '1977',
      p: '1'
    })
  })

  it('counts 0 for a year with no shows', async () => {
    api.replies({ status: 404 })
    expect(await service.countYear(GD, 2000)).toBe(0)
  })
})

describe('listShows', () => {
  it('lists a year oldest first, across every page, reusing the counted first page', async () => {
    api.replies({
      body: page([show('d', '31-12-1977'), show('c', '30-12-1977')], { total: 4, itemsPerPage: 2 })
    })
    await service.countYear(GD, 1977)
    api.replies({
      body: page([show('b', '08-05-1977'), show('a', '26-02-1977')], {
        total: 4,
        itemsPerPage: 2,
        page: 2
      })
    })
    const shows = await service.shows(GD, { year: 1977 })
    expect(shows.map((s) => s.date)).toEqual([
      '1977-02-26',
      '1977-05-08',
      '1977-12-30',
      '1977-12-31'
    ])
    expect(api.fetch).toHaveBeenCalledTimes(2)
    expect(api.calledUrl(1).searchParams.get('p')).toBe('2')
  })

  it('filters a year down to one month', async () => {
    api.replies({
      body: page([show('b', '09-05-1977'), show('x', '04-06-1977'), show('a', '08-05-1977')])
    })
    const shows = await service.shows(GD, { year: 1977, month: 5 })
    expect(shows.map((s) => s.id)).toEqual(['a', 'b'])
  })

  it('finds the shows on one date, earlier show first', async () => {
    api.replies({ body: page([show('late', '18-01-1970'), show('early', '18-01-1970')]) })
    const shows = await service.shows(GD, { date: '1970-01-18' })
    expect(shows.map((s) => s.id)).toEqual(['early', 'late'])
    expect(api.calledUrl().searchParams.get('date')).toBe('18-01-1970')
  })

  it('returns no shows when setlist.fm has none', async () => {
    api.replies({ status: 404 })
    expect(await service.shows(GD, { year: 1996 })).toEqual([])
  })

  it.each([
    ['a bad date', { date: '1977-02-30' }, /Not a real date/],
    ['a wrongly formatted date', { date: '05/08/1977' }, /yyyy-mm-dd/]
  ])('rejects %s', async (_label, query, message) => {
    await expect(service.shows(GD, query as never)).rejects.toThrow(message)
    expect(api.fetch).not.toHaveBeenCalled()
  })
})

describe('openShow', () => {
  it('opens a listed show from the cache without another request', async () => {
    api.replies({ body: page([cornell]) })
    await service.shows(GD, { date: '1977-05-08' })
    const result = await service.open('1', 'Grateful Dead')
    expect(api.fetch).toHaveBeenCalledTimes(1)
    expect(result).toEqual({
      show: toShowInfo(cornell, 'Grateful Dead'),
      tracks: toTracks(cornell),
      suggestedTitle: '1977-05-08 Barton Hall, Cornell University - Ithaca, NY',
      titleIssues: []
    })
  })

  it('fetches a show it hasn’t seen by id', async () => {
    api.replies({ body: { ...cornell, id: 'bd60516' } })
    expect((await service.open('bd60516')).tracks).toHaveLength(4)
    expect(api.calledUrl().pathname).toBe('/rest/1.0/setlist/bd60516')
  })

  it('reports title issues for shows that don’t fit the format', async () => {
    api.replies({
      body: { ...cornell, id: 'x1', venue: { name: 'Wembley', city: { name: 'London' } } }
    })
    expect((await service.open('x1')).titleIssues).toEqual(['There’s no state for this venue.'])
  })

  it('says when the setlist no longer exists', async () => {
    api.replies({ status: 404 })
    await expect(service.open('gone1')).rejects.toThrow('setlist.fm no longer has that setlist.')
  })

  it('says when the show has no songs yet', async () => {
    api.replies({ body: { ...cornell, id: 'e1', sets: { set: [] } } })
    await expect(service.open('e1')).rejects.toThrow(/no songs listed/)
  })
})
