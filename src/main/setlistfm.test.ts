import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  GRATEFUL_DEAD_MBID,
  REQUEST_TIMEOUT_MS,
  clearCache,
  countYearShows,
  findArtists,
  getYearRange,
  listShows,
  openShow,
  pacing,
  toShowInfo,
  toShowSummary,
  toTracks,
  type Setlist
} from './setlistfm'

// ---------------------------------------------------------------------------
// fetch stub
// ---------------------------------------------------------------------------

type Reply = { status?: number; statusText?: string; body?: unknown }
const fetchMock = vi.hoisted(() => vi.fn<(url: string, init: RequestInit) => Promise<Response>>())
vi.mock('electron', () => ({ net: { fetch: fetchMock } }))

function reply({ status = 200, statusText = 'OK', body = {} }: Reply): Response {
  return new Response(status === 204 ? null : JSON.stringify(body), {
    status,
    statusText,
    headers: { 'Content-Type': 'application/json' }
  })
}

function replies(...rs: Reply[]): void {
  for (const r of rs) fetchMock.mockResolvedValueOnce(reply(r))
}

const calledUrl = (i = 0): URL => new URL(fetchMock.mock.calls[i][0])

const GD = GRATEFUL_DEAD_MBID
const OTHER = '11111111-2222-3333-4444-555555555555'

beforeEach(() => {
  fetchMock.mockReset()
  vi.stubEnv('SETLISTFM_API_KEY', 'test-key')
  clearCache()
  pacing.gapMs = 0
  pacing.retryAfterMs = 0
})

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const cornell: Setlist = {
  id: '1',
  eventDate: '08-05-1977',
  artist: { mbid: GRATEFUL_DEAD_MBID, name: 'Grateful Dead' },
  venue: {
    name: 'Barton Hall, Cornell University',
    city: {
      name: 'Ithaca',
      state: 'New York',
      stateCode: 'NY',
      country: { code: 'US', name: 'United States' }
    }
  },
  sets: {
    set: [
      { song: [{ name: 'Minglewood' }, { name: 'Loser' }] },
      { song: [{ name: 'Scarlet Begonias' }] },
      { encore: 1, song: [{ name: 'One More Saturday Night' }] }
    ]
  }
}

const page = (setlist: Setlist[], extra: Partial<Record<string, number>> = {}): unknown => ({
  type: 'setlists',
  itemsPerPage: 20,
  page: 1,
  total: setlist.length,
  setlist,
  ...extra
})

// ---------------------------------------------------------------------------
// HTTP behaviour (exercised through the public lookups)
// ---------------------------------------------------------------------------

const search = (): Promise<unknown> => listShows(GD, { date: '1977-05-08' })

describe('requests', () => {
  it('sends the API key and asks for JSON in English (setlist.fm rejects other locales)', async () => {
    replies({ body: page([cornell]) })
    await search()
    const init = fetchMock.mock.calls[0][1]
    expect(init.headers).toEqual({
      'x-api-key': 'test-key',
      Accept: 'application/json',
      'Accept-Language': 'en'
    })
    expect(calledUrl().origin + calledUrl().pathname).toBe(
      'https://api.setlist.fm/rest/1.0/search/setlists'
    )
  })

  it('fails with a clear message, without calling the API, when there is no API key', async () => {
    vi.stubEnv('SETLISTFM_API_KEY', '')
    await expect(search()).rejects.toThrow(/SETLISTFM_API_KEY/)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('treats 404 (setlist.fm’s "no results") as no data', async () => {
    replies({ status: 404, statusText: 'Not Found', body: { message: 'not found' } })
    expect(await listShows(GD, { date: '1900-01-01' })).toEqual([])
  })

  it.each([
    [401, 'Unauthorized', 'setlist.fm rejected the API key. Check SETLISTFM_API_KEY'],
    [403, 'Forbidden', 'setlist.fm rejected the API key. Check SETLISTFM_API_KEY'],
    [429, 'Too Many Requests', 'setlist.fm is limiting how often it can be asked. Wait a minute'],
    [500, 'Internal Server Error', 'setlist.fm is having problems right now. Try again later.'],
    [503, 'Service Unavailable', 'setlist.fm is having problems right now. Try again later.'],
    [400, 'Bad Request', 'setlist.fm request failed']
  ])('explains HTTP %d in plain language, with the details', async (status, statusText, text) => {
    // A 429 is retried once, so it needs to be answered twice.
    replies({ status, statusText, body: { message: statusText } })
    if (status === 429) replies({ status, statusText, body: { message: statusText } })
    const err = await search().catch((e: Error) => e)
    expect((err as Error).message).toContain(text)
    expect((err as Error).message).toContain(`(${status} ${statusText}, /rest/1.0/search/setlists)`)
  })

  it('uses Electron’s network stack with a timeout', async () => {
    replies({ body: page([cornell]) })
    await search()
    const init = fetchMock.mock.calls[0][1]
    expect(init.signal).toBeInstanceOf(AbortSignal)
    expect(REQUEST_TIMEOUT_MS).toBe(15_000)
  })

  it('explains when setlist.fm can’t be reached', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('net::ERR_INTERNET_DISCONNECTED'))
    await expect(search()).rejects.toThrow(
      'Couldn’t reach setlist.fm. Check your internet connection and try again. (net::ERR_INTERNET_DISCONNECTED)'
    )
  })

  it.each(['TimeoutError', 'AbortError'])(
    'explains a request that times out (%s)',
    async (name) => {
      fetchMock.mockRejectedValueOnce(Object.assign(new Error('timed out'), { name }))
      await expect(search()).rejects.toThrow(
        'setlist.fm didn’t answer within 15 seconds. Check your internet connection and try again.'
      )
    }
  )

  it('explains a reply that isn’t JSON', async () => {
    fetchMock.mockResolvedValueOnce(new Response('<html>maintenance</html>', { status: 200 }))
    await expect(search()).rejects.toThrow(
      'setlist.fm sent a reply that couldn’t be read (/rest/1.0/search/setlists).'
    )
  })
})

// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------

describe('toTracks', () => {
  it('numbers songs continuously and starts a new disc for each non-encore set', () => {
    expect(toTracks(cornell)).toEqual([
      { title: 'Minglewood', track: 1, disk: 1 },
      { title: 'Loser', track: 2, disk: 1 },
      { title: 'Scarlet Begonias', track: 3, disk: 2 },
      { title: 'One More Saturday Night', track: 4, disk: 2 }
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
    expect(tracks.map((t) => t.disk)).toEqual([1, 1, 1])
  })

  it('puts a lone encore set on disc 1, not disc 0', () => {
    const tracks = toTracks({ ...cornell, sets: { set: [{ encore: 1, song: [{ name: 'A' }] }] } })
    expect(tracks).toEqual([{ title: 'A', track: 1, disk: 1 }])
  })

  it('reads the documented top-level "set" shape too', () => {
    const tracks = toTracks({ ...cornell, sets: undefined, set: [{ song: [{ name: 'A' }] }] })
    expect(tracks).toEqual([{ title: 'A', track: 1, disk: 1 }])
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

// ---------------------------------------------------------------------------
// Finding bands
// ---------------------------------------------------------------------------

const artistPage = (
  names: (string | [string, string])[],
  extra: { page?: number; total?: number; itemsPerPage?: number } = {}
): unknown => ({
  page: extra.page ?? 1,
  itemsPerPage: extra.itemsPerPage ?? 30,
  total: extra.total ?? names.length,
  artist: names.map((n, i) => {
    const [name, disambiguation] = Array.isArray(n) ? n : [n, undefined]
    return {
      mbid: `00000000-0000-0000-0000-${String(i + (extra.page ?? 1) * 100).padStart(12, '0')}`,
      name,
      ...(disambiguation ? { disambiguation } : {})
    }
  })
})

describe('findArtists', () => {
  it('recognises Grateful Dead without asking setlist.fm', async () => {
    expect(await findArtists('  the GRATEFUL dead ')).toEqual({
      exact: { mbid: GD, name: 'Grateful Dead' },
      candidates: []
    })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('takes an exact name match that setlist.fm ranks first', async () => {
    replies({ body: artistPage(['Phish', 'Phish Tribute']) })
    const found = await findArtists('phish')
    expect(found.exact?.name).toBe('Phish')
    expect(Object.fromEntries(calledUrl().searchParams)).toEqual({
      artistName: 'phish',
      sort: 'relevance',
      p: '1'
    })
  })

  it('asks when the exact name match isn’t setlist.fm’s top result', async () => {
    replies({ body: artistPage(['Keller Williams', ['Grateful', 'Grateful Dead tribute band']]) })
    expect(await findArtists('grateful')).toEqual({
      candidates: [
        {
          mbid: expect.any(String),
          name: 'Grateful',
          disambiguation: 'Grateful Dead tribute band'
        },
        { mbid: expect.any(String), name: 'Keller Williams' }
      ]
    })
  })

  it('asks when several bands share the name, listing them first', async () => {
    replies({
      body: artistPage([
        'Genesis Owusu',
        ['Genesis', 'English rock band'],
        ['Genesis', 'obscure American progressive rock band']
      ])
    })
    const found = await findArtists('Genesis')
    expect(found.exact).toBeUndefined()
    expect(found.candidates.map((a) => a.disambiguation ?? a.name)).toEqual([
      'English rock band',
      'obscure American progressive rock band',
      'Genesis Owusu'
    ])
  })

  it('ignores a leading "The", case and punctuation when matching names', async () => {
    replies({ body: artistPage(['The Band!']) })
    expect((await findArtists('band')).exact?.name).toBe('The Band!')
  })

  it('looks one page further when page 1 has no exact name match', async () => {
    replies(
      { body: artistPage(['Alice Cooper', 'Dave Matthews Band'], { total: 90 }) },
      { body: artistPage([['The Band', 'Canadian-American rock band']], { page: 2, total: 90 }) }
    )
    const found = await findArtists('the band')
    expect(found.candidates[0]).toMatchObject({ name: 'The Band' })
    expect(found.nextPage).toBe(3)
    expect(calledUrl(1).searchParams.get('p')).toBe('2')
  })

  it('returns later pages on request, without the shortcut', async () => {
    replies({ body: artistPage(['Phish Food'], { page: 3, total: 61 }) })
    expect(await findArtists('phish', 3)).toEqual({
      candidates: [{ mbid: expect.any(String), name: 'Phish Food' }]
    })
  })

  it('says when no band matches', async () => {
    replies({ status: 404 })
    await expect(findArtists('zzqqxx')).rejects.toThrow(
      'No band found on setlist.fm matching "zzqqxx".'
    )
  })

  it.each([
    ['an empty name', ['  '], 'Enter a band name.'],
    ['a bad page number', ['x', 0], 'Invalid page.']
  ])('rejects %s', async (_label, args, message) => {
    await expect(findArtists(...(args as [string, number]))).rejects.toThrow(message)
  })
})

// ---------------------------------------------------------------------------
// Years and shows
// ---------------------------------------------------------------------------

const show = (id: string, eventDate: string, songs = 2): Setlist => ({
  ...cornell,
  id,
  eventDate,
  sets: { set: [{ song: Array.from({ length: songs }, (_, i) => ({ name: `Song ${i + 1}` })) }] }
})

describe('getYearRange', () => {
  it('reads the newest and oldest pages of the band’s setlists', async () => {
    replies(
      { body: page([show('a', '05-07-2015'), show('b', '04-07-2015')], { total: 45 }) },
      { body: page([show('c', '12-05-1965'), show('d', '01-04-1965')], { total: 45, page: 3 }) }
    )
    expect(await getYearRange(GD)).toEqual({ first: 1965, last: 2015 })
    expect(calledUrl(1).pathname).toBe(`/rest/1.0/artist/${GD}/setlists`)
    expect(calledUrl(1).searchParams.get('p')).toBe('3')
  })

  it('needs only one request when everything fits on one page', async () => {
    replies({ body: page([show('a', '01-01-2001'), show('b', '01-01-1999')]) })
    expect(await getYearRange(OTHER)).toEqual({ first: 1999, last: 2001 })
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('returns null for a band with no setlists', async () => {
    replies({ status: 404 })
    expect(await getYearRange(OTHER)).toBeNull()
    replies({ body: page([]) })
    expect(await getYearRange(OTHER)).toBeNull()
  })

  it('returns null when no date can be read', async () => {
    replies({ body: page([show('a', 'unknown')]) })
    expect(await getYearRange(OTHER)).toBeNull()
  })

  it('rejects an id that isn’t a MusicBrainz id', async () => {
    await expect(getYearRange('../../etc')).rejects.toThrow(
      'That isn’t a valid setlist.fm artist id.'
    )
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe('countYearShows', () => {
  it('reads the total from the first page of the year, and caches it', async () => {
    replies({ body: page([show('a', '08-05-1977')], { total: 60 }) })
    expect(await countYearShows(GD, 1977)).toBe(60)
    expect(await countYearShows(GD, 1977)).toBe(60)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(Object.fromEntries(calledUrl().searchParams)).toEqual({
      artistMbid: GD,
      year: '1977',
      p: '1'
    })
  })

  it('counts 0 for a year with no shows', async () => {
    replies({ status: 404 })
    expect(await countYearShows(GD, 2000)).toBe(0)
  })

  it.each([1977.5, 99, '1977'])('rejects the year %j', async (year) => {
    await expect(countYearShows(GD, year as number)).rejects.toThrow(/isn’t a valid year/)
  })
})

describe('listShows', () => {
  it('lists a year oldest first, across every page, reusing the counted first page', async () => {
    replies({
      body: page([show('d', '31-12-1977'), show('c', '30-12-1977')], { total: 4, itemsPerPage: 2 })
    })
    await countYearShows(GD, 1977)
    replies({
      body: page([show('b', '08-05-1977'), show('a', '26-02-1977')], {
        total: 4,
        itemsPerPage: 2,
        page: 2
      })
    })
    const shows = await listShows(GD, { year: 1977 })
    expect(shows.map((s) => s.date)).toEqual([
      '1977-02-26',
      '1977-05-08',
      '1977-12-30',
      '1977-12-31'
    ])
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(calledUrl(1).searchParams.get('p')).toBe('2')
  })

  it('filters a year down to one month', async () => {
    replies({
      body: page([show('b', '09-05-1977'), show('x', '04-06-1977'), show('a', '08-05-1977')])
    })
    const shows = await listShows(GD, { year: 1977, month: 5 })
    expect(shows.map((s) => s.id)).toEqual(['a', 'b'])
  })

  it('finds the shows on one date, earlier show first', async () => {
    replies({ body: page([show('late', '18-01-1970'), show('early', '18-01-1970')]) })
    const shows = await listShows(GD, { date: '1970-01-18' })
    expect(shows.map((s) => s.id)).toEqual(['early', 'late'])
    expect(calledUrl().searchParams.get('date')).toBe('18-01-1970')
  })

  it('returns no shows when setlist.fm has none', async () => {
    replies({ status: 404 })
    expect(await listShows(GD, { year: 1996 })).toEqual([])
  })

  it.each([
    ['a bad month', { year: 1977, month: 13 }, /isn’t a valid month/],
    ['a fractional month', { year: 1977, month: 1.5 }, /isn’t a valid month/],
    ['a bad date', { date: '1977-02-30' }, /Not a real date/],
    ['a wrongly formatted date', { date: '05/08/1977' }, /yyyy-mm-dd/],
    ['a missing year', {}, /isn’t a valid year/]
  ])('rejects %s', async (_label, query, message) => {
    await expect(listShows(GD, query as never)).rejects.toThrow(message)
    expect(fetchMock).not.toHaveBeenCalled()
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

describe('openShow', () => {
  it('opens a listed show from the cache without another request', async () => {
    replies({ body: page([cornell]) })
    await listShows(GD, { date: '1977-05-08' })
    const result = await openShow('1', 'Grateful Dead')
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(result).toEqual({
      show: toShowInfo(cornell, 'Grateful Dead'),
      tracks: toTracks(cornell),
      suggestedTitle: '1977-05-08 Barton Hall, Cornell University - Ithaca, NY',
      titleIssues: []
    })
  })

  it('fetches a show it hasn’t seen by id', async () => {
    replies({ body: { ...cornell, id: 'bd60516' } })
    expect((await openShow('bd60516')).tracks).toHaveLength(4)
    expect(calledUrl().pathname).toBe('/rest/1.0/setlist/bd60516')
  })

  it('reports title issues for shows that don’t fit the format', async () => {
    replies({
      body: { ...cornell, id: 'x1', venue: { name: 'Wembley', city: { name: 'London' } } }
    })
    expect((await openShow('x1')).titleIssues).toEqual(['There’s no state for this venue.'])
  })

  it('says when the setlist no longer exists', async () => {
    replies({ status: 404 })
    await expect(openShow('gone1')).rejects.toThrow('setlist.fm no longer has that setlist.')
  })

  it('says when the show has no songs yet', async () => {
    replies({ body: { ...cornell, id: 'e1', sets: { set: [] } } })
    await expect(openShow('e1')).rejects.toThrow(/no songs listed/)
  })

  it.each(['', '../x', 'a b'])('rejects the id %j', async (id) => {
    await expect(openShow(id)).rejects.toThrow('That isn’t a valid setlist.fm setlist id.')
  })
})

// ---------------------------------------------------------------------------
// Pacing
// ---------------------------------------------------------------------------

describe('pacing', () => {
  it('spaces requests out', async () => {
    pacing.gapMs = 60
    const started: number[] = []
    fetchMock.mockImplementation(async () => {
      started.push(Date.now())
      return reply({ body: page([]) })
    })
    await Promise.all([listShows(GD, { year: 1980 }), listShows(GD, { year: 1981 })])
    expect(started[1] - started[0]).toBeGreaterThanOrEqual(55)
  })

  it('serves requests the user is waiting for before background counts', async () => {
    pacing.gapMs = 20
    const order: string[] = []
    fetchMock.mockImplementation(async (url) => {
      order.push(new URL(url).searchParams.get('year') ?? new URL(url).searchParams.get('date')!)
      return reply({ body: page([]) })
    })
    await Promise.all([
      countYearShows(GD, 1965),
      countYearShows(GD, 1966),
      countYearShows(GD, 1967),
      listShows(GD, { date: '1977-05-08' })
    ])
    // The first count was already under way; the user's search jumps the rest.
    expect(order.indexOf('08-05-1977')).toBeLessThan(order.indexOf('1967'))
  })

  it('waits and retries once when setlist.fm says to slow down', async () => {
    replies({ status: 429, statusText: 'Too Many Requests' }, { body: page([cornell]) })
    expect(await listShows(GD, { date: '1977-05-08' })).toHaveLength(1)
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('gives up after one retry', async () => {
    replies(
      { status: 429, statusText: 'Too Many Requests' },
      { status: 429, statusText: 'Too Many Requests' }
    )
    await expect(listShows(GD, { date: '1977-05-08' })).rejects.toThrow(/limiting how often/)
  })

  it('honours a Retry-After header', async () => {
    const wait = vi.spyOn(globalThis, 'setTimeout')
    fetchMock
      .mockResolvedValueOnce(
        new Response('{}', { status: 429, headers: { 'Retry-After': '0.01' } })
      )
      .mockResolvedValueOnce(reply({ body: page([cornell]) }))
    await listShows(GD, { date: '1977-05-08' })
    expect(wait.mock.calls.some(([, ms]) => ms === 10)).toBe(true)
  })
})
