import { beforeEach, describe, expect, it, vi } from 'vitest'
import { SetlistClient, type SetlistService } from '.'
import {
  GD,
  cornell,
  mockSetlistfm,
  page,
  reply,
  type MockSetlistfm
} from '../test-utils/setlist-fixture'

let api: MockSetlistfm
let service: SetlistService

beforeEach(() => {
  vi.stubEnv('SETLISTFM_API_KEY', 'test-key')
  api = mockSetlistfm()
  service = api.service()
})

const search = (): Promise<unknown> => service.shows(GD, { date: '1977-05-08' })

describe('requests', () => {
  it('sends the API key and asks for JSON in English (setlist.fm rejects other locales)', async () => {
    api.replies({ body: page([cornell]) })
    await search()
    const init = api.fetch.mock.calls[0][1]
    expect(init.headers).toEqual({
      'x-api-key': 'test-key',
      Accept: 'application/json',
      'Accept-Language': 'en'
    })
    expect(api.calledUrl().origin + api.calledUrl().pathname).toBe(
      'https://api.setlist.fm/rest/1.0/search/setlists'
    )
  })

  it('fails with a clear message, without calling the API, when there is no API key', async () => {
    vi.stubEnv('SETLISTFM_API_KEY', '')
    await expect(search()).rejects.toThrow(/SETLISTFM_API_KEY/)
    expect(api.fetch).not.toHaveBeenCalled()
  })

  it('treats 404 (setlist.fm’s "no results") as no data', async () => {
    api.replies({ status: 404, statusText: 'Not Found', body: { message: 'not found' } })
    expect(await service.shows(GD, { date: '1900-01-01' })).toEqual([])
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
    api.replies({ status, statusText, body: { message: statusText } })
    if (status === 429) api.replies({ status, statusText, body: { message: statusText } })
    const err = await search().catch((e: Error) => e)
    expect((err as Error).message).toContain(text)
    expect((err as Error).message).toContain(`(${status} ${statusText}, /rest/1.0/search/setlists)`)
  })

  it.each([401, 403])(
    'asks keyRejected for advice when setlist.fm rejects the key (%d)',
    async (status) => {
      const keyRejected = vi.fn(() => 'Enter a new key when asked.')
      const client = new SetlistClient({
        fetch: api.fetch,
        apiKey: () => 'k',
        keyRejected,
        gapMs: 0
      })
      api.replies({ status, statusText: 'Nope', body: {} })
      await expect(client.get('/x')).rejects.toThrow(
        'setlist.fm rejected the API key. Enter a new key when asked. ('
      )
      expect(keyRejected).toHaveBeenCalledOnce()
    }
  )

  it('doesn’t ask keyRejected about other errors', async () => {
    const keyRejected = vi.fn(() => 'advice')
    const client = new SetlistClient({ fetch: api.fetch, apiKey: () => 'k', keyRejected, gapMs: 0 })
    api.replies({ status: 500, statusText: 'Oops', body: {} })
    await expect(client.get('/x')).rejects.toThrow('having problems')
    expect(keyRejected).not.toHaveBeenCalled()
  })

  it('uses Electron’s network stack with a timeout', async () => {
    api.replies({ body: page([cornell]) })
    await search()
    const init = api.fetch.mock.calls[0][1]
    expect(init.signal).toBeInstanceOf(AbortSignal)
    expect(new SetlistClient().timeoutMs).toBe(15_000)
  })

  it('explains when setlist.fm can’t be reached', async () => {
    api.fetch.mockRejectedValueOnce(new TypeError('net::ERR_INTERNET_DISCONNECTED'))
    await expect(search()).rejects.toThrow(
      'Couldn’t reach setlist.fm. Check your internet connection and try again. (net::ERR_INTERNET_DISCONNECTED)'
    )
  })

  it.each(['TimeoutError', 'AbortError'])(
    'explains a request that times out (%s)',
    async (name) => {
      api.fetch.mockRejectedValueOnce(Object.assign(new Error('timed out'), { name }))
      await expect(search()).rejects.toThrow(
        'setlist.fm didn’t answer within 15 seconds. Check your internet connection and try again.'
      )
    }
  )

  it('explains a reply that isn’t JSON', async () => {
    api.fetch.mockResolvedValueOnce(new Response('<html>maintenance</html>', { status: 200 }))
    await expect(search()).rejects.toThrow(
      'setlist.fm sent a reply that couldn’t be read (/rest/1.0/search/setlists).'
    )
  })
})

describe('pacing', () => {
  it('spaces requests out', async () => {
    service = api.service({ gapMs: 60 })
    const started: number[] = []
    api.fetch.mockImplementation(async () => {
      started.push(Date.now())
      return reply({ body: page([]) })
    })
    await Promise.all([service.shows(GD, { year: 1980 }), service.shows(GD, { year: 1981 })])
    expect(started[1] - started[0]).toBeGreaterThanOrEqual(55)
  })

  it('serves requests the user is waiting for before background counts', async () => {
    service = api.service({ gapMs: 20 })
    const order: string[] = []
    api.fetch.mockImplementation(async (url) => {
      order.push(new URL(url).searchParams.get('year') ?? new URL(url).searchParams.get('date')!)
      return reply({ body: page([]) })
    })
    await Promise.all([
      service.countYear(GD, 1965),
      service.countYear(GD, 1966),
      service.countYear(GD, 1967),
      service.shows(GD, { date: '1977-05-08' })
    ])
    // The first count was already under way; the user's search jumps the rest.
    expect(order.indexOf('08-05-1977')).toBeLessThan(order.indexOf('1967'))
  })

  it('waits and retries once when setlist.fm says to slow down', async () => {
    api.replies({ status: 429, statusText: 'Too Many Requests' }, { body: page([cornell]) })
    expect(await service.shows(GD, { date: '1977-05-08' })).toHaveLength(1)
    expect(api.fetch).toHaveBeenCalledTimes(2)
  })

  it('gives up after one retry', async () => {
    api.replies(
      { status: 429, statusText: 'Too Many Requests' },
      { status: 429, statusText: 'Too Many Requests' }
    )
    await expect(service.shows(GD, { date: '1977-05-08' })).rejects.toThrow(/limiting how often/)
  })

  it('honours a Retry-After header', async () => {
    const wait = vi.spyOn(globalThis, 'setTimeout')
    api.fetch
      .mockResolvedValueOnce(
        new Response('{}', { status: 429, headers: { 'Retry-After': '0.01' } })
      )
      .mockResolvedValueOnce(reply({ body: page([cornell]) }))
    await service.shows(GD, { date: '1977-05-08' })
    expect(wait.mock.calls.some(([, ms]) => ms === 10)).toBe(true)
  })
})
