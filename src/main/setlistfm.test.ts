import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  GRATEFUL_DEAD_MBID,
  getAllSetlists,
  getArtistMbid,
  getSetlistByDate,
  lookUpShow,
  toShowInfo,
  toTracks,
  type Setlist
} from './setlistfm'

// ---------------------------------------------------------------------------
// fetch stub
// ---------------------------------------------------------------------------

type Reply = { status?: number; statusText?: string; body?: unknown }
const fetchMock = vi.fn<(url: URL, init: RequestInit) => Promise<Response>>()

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

const calledUrl = (i = 0): URL => new URL(String(fetchMock.mock.calls[i][0]))

beforeEach(() => {
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
  vi.stubEnv('SETLISTFM_API_KEY', 'test-key')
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

describe('requests', () => {
  it('sends the API key and asks for JSON', async () => {
    replies({ body: page([cornell]) })
    await getSetlistByDate('mbid')
    const init = fetchMock.mock.calls[0][1]
    expect(init.headers).toEqual({ 'x-api-key': 'test-key', Accept: 'application/json' })
    expect(calledUrl().origin + calledUrl().pathname).toBe(
      'https://api.setlist.fm/rest/1.0/search/setlists'
    )
  })

  it('fails with a clear message, without calling the API, when there is no API key', async () => {
    vi.stubEnv('SETLISTFM_API_KEY', '')
    await expect(getSetlistByDate('mbid')).rejects.toThrow(/SETLISTFM_API_KEY/)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('treats 404 (setlist.fm’s "no results") as no data', async () => {
    replies({ status: 404, statusText: 'Not Found', body: { message: 'not found' } })
    expect(await getSetlistByDate('mbid', '1900-01-01')).toBeNull()
  })

  it.each([
    [403, 'Forbidden'],
    [429, 'Too Many Requests'],
    [500, 'Internal Server Error']
  ])('throws on HTTP %d with the status in the message', async (status, statusText) => {
    replies({ status, statusText, body: { message: statusText } })
    await expect(getSetlistByDate('mbid')).rejects.toThrow(
      `setlist.fm request failed: ${status} ${statusText} (/rest/1.0/search/setlists)`
    )
  })
})

// ---------------------------------------------------------------------------

describe('getSetlistByDate', () => {
  it('searches by artist MBID and converts the date to dd-MM-yyyy', async () => {
    replies({ body: page([cornell]) })
    const result = await getSetlistByDate('mbid-1', '1977-05-08')
    expect(result?.setlist[0].id).toBe('1')
    expect(Object.fromEntries(calledUrl().searchParams)).toEqual({
      artistMbid: 'mbid-1',
      date: '08-05-1977'
    })
  })

  it('leaves the date out when none is given', async () => {
    replies({ body: page([cornell]) })
    await getSetlistByDate('mbid-1')
    expect(calledUrl().searchParams.has('date')).toBe(false)
  })

  it.each(['1977/05/08', '05-08-1977', 'yesterday'])(
    'rejects the badly formatted date %j before calling the API',
    async (date) => {
      await expect(getSetlistByDate('m', date)).rejects.toThrow(/YYYY-MM-DD/)
      expect(fetchMock).not.toHaveBeenCalled()
    }
  )

  it('rejects an impossible date before calling the API', async () => {
    await expect(getSetlistByDate('m', '1977-02-30')).rejects.toThrow(/Not a real date/)
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe('getArtistMbid', () => {
  it('returns the best match from a relevance-sorted search', async () => {
    replies({
      body: {
        artist: [
          { mbid: 'phish-mbid', name: 'Phish' },
          { mbid: 'other', name: 'Phish Tribute' }
        ]
      }
    })
    expect(await getArtistMbid('Phish')).toBe('phish-mbid')
    expect(calledUrl().pathname).toBe('/rest/1.0/search/artists')
    expect(Object.fromEntries(calledUrl().searchParams)).toEqual({
      artistName: 'Phish',
      sort: 'relevance'
    })
  })

  it('throws when no artist matches (404)', async () => {
    replies({ status: 404 })
    await expect(getArtistMbid('Nobody')).rejects.toThrow(
      'No artist found on setlist.fm for "Nobody"'
    )
  })

  it('throws when the artist list is empty', async () => {
    replies({ body: { artist: [] } })
    await expect(getArtistMbid('Nobody')).rejects.toThrow(/No artist found/)
  })
})

describe('getAllSetlists', () => {
  it('fetches every page', async () => {
    replies(
      { body: page([cornell], { total: 45 }) },
      { body: page([cornell], { total: 45, page: 2 }) },
      { body: page([cornell], { total: 45, page: 3 }) }
    )
    const pages = await getAllSetlists('a/b')
    expect(pages).toHaveLength(3)
    expect(fetchMock.mock.calls.map((_, i) => calledUrl(i).searchParams.get('p'))).toEqual([
      '1',
      '2',
      '3'
    ])
    expect(calledUrl().pathname).toBe('/rest/1.0/artist/a%2Fb/setlists')
  })

  it('makes a single request when everything fits on one page', async () => {
    replies({ body: page([cornell], { total: 20 }) })
    expect(await getAllSetlists('m')).toHaveLength(1)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('returns no pages when the artist has no setlists', async () => {
    replies({ status: 404 })
    expect(await getAllSetlists('m')).toEqual([])
  })

  it('skips a page that disappears between requests', async () => {
    replies({ body: page([cornell], { total: 40 }) }, { status: 404 })
    expect(await getAllSetlists('m')).toHaveLength(1)
  })
})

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

describe('lookUpShow', () => {
  it('uses the built-in Grateful Dead MBID without an artist search', async () => {
    replies({ body: page([cornell]) })
    const result = await lookUpShow({ date: '1977-05-08' })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(calledUrl().searchParams.get('artistMbid')).toBe(GRATEFUL_DEAD_MBID)
    expect(result).toEqual({
      show: toShowInfo(cornell, 'Grateful Dead'),
      tracks: toTracks(cornell),
      suggestedTitle: '1977-05-08 Barton Hall, Cornell University - Ithaca, NY',
      titleIssues: []
    })
  })

  it('searches for other bands first', async () => {
    replies(
      { body: { artist: [{ mbid: 'phish-mbid', name: 'Phish' }] } },
      { body: page([{ ...cornell, artist: { mbid: 'phish-mbid', name: 'Phish' } }]) }
    )
    const result = await lookUpShow({ band: 'Phish', date: '1997-12-31' })
    expect(calledUrl(1).searchParams.get('artistMbid')).toBe('phish-mbid')
    expect(result.show.artist).toBe('Phish')
  })

  it('treats an empty date as "most recent show"', async () => {
    replies({ body: page([cornell]) })
    await lookUpShow({ date: '' })
    expect(calledUrl().searchParams.has('date')).toBe(false)
  })

  it('reports title issues for shows that do not fit the format', async () => {
    replies({
      body: page([{ ...cornell, venue: { name: 'Wembley', city: { name: 'London' } } }])
    })
    const result = await lookUpShow({})
    expect(result.titleIssues).toEqual(['There’s no state for this venue.'])
  })

  it('throws when no setlist matches', async () => {
    replies({ status: 404 })
    await expect(lookUpShow({ date: '1900-01-01' })).rejects.toThrow(
      'No setlist found for Grateful Dead on 1900-01-01'
    )
  })

  it('throws when the result list is empty', async () => {
    replies({ body: page([]) })
    await expect(lookUpShow({})).rejects.toThrow('No setlist found for Grateful Dead')
  })

  it('throws when setlist.fm has the show but no songs', async () => {
    replies({ body: page([{ ...cornell, sets: { set: [] } }]) })
    await expect(lookUpShow({})).rejects.toThrow(/no songs listed/)
  })
})
