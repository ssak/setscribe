// setlist.fm fixtures and a service wired to a mock fetch, for tests.

import { vi } from 'vitest'
import { DEFAULT_BAND } from '../../shared/defaults'
import type { Setlist } from '../setlistfm/api-types'
import { SetlistCache, SetlistClient, SetlistService, type ClientOptions } from '../setlistfm'

export const GD = DEFAULT_BAND.mbid
export const OTHER = '11111111-2222-3333-4444-555555555555'

export type Reply = { status?: number; statusText?: string; body?: unknown }

/**
 * Builds an HTTP response.
 *
 * @param reply - Status, status text and JSON body.
 * @returns The response.
 */
export function reply({ status = 200, statusText = 'OK', body = {} }: Reply): Response {
  return new Response(JSON.stringify(body), {
    status,
    statusText,
    headers: { 'Content-Type': 'application/json' }
  })
}

/** A mock fetch plus helpers to script its replies and read its calls. */
export interface MockSetlistfm {
  fetch: ReturnType<typeof vi.fn<(url: string, init: RequestInit) => Promise<Response>>>
  /**
   * Queues replies, one per request, in order.
   *
   * @param rs - The replies.
   */
  replies(...rs: Reply[]): void
  /**
   * Reads the URL of a request made.
   *
   * @param i - Which request (0 = first).
   * @returns Its URL.
   */
  calledUrl(i?: number): URL
  /**
   * Makes a service using this fetch, with no pacing delays.
   *
   * @param options - Client options to override (e.g. `gapMs`).
   * @returns A service with a fresh cache.
   */
  service(options?: ClientOptions): SetlistService
}

/**
 * Creates a mock fetch for setlist.fm tests.
 *
 * @returns The mock and its helpers.
 */
export function mockSetlistfm(): MockSetlistfm {
  const fetch = vi.fn<(url: string, init: RequestInit) => Promise<Response>>()
  return {
    fetch,
    /**
     * Queues replies, one per request, in order.
     *
     * @param rs - The replies.
     */
    replies(...rs) {
      for (const r of rs) fetch.mockResolvedValueOnce(reply(r))
    },
    /**
     * Reads the URL of a request made.
     *
     * @param i - Which request (0 = first).
     * @returns Its URL.
     */
    calledUrl(i = 0) {
      return new URL(fetch.mock.calls[i][0])
    },
    /**
     * Makes a service using this fetch, with no pacing delays.
     *
     * @param options - Client options to override (e.g. `gapMs`).
     * @returns A service with a fresh cache.
     */
    service(options = {}) {
      return new SetlistService(
        new SetlistClient({ fetch, gapMs: 0, retryAfterMs: 0, ...options }),
        new SetlistCache()
      )
    }
  }
}

/** 1977-05-08, Barton Hall: two sets and an encore. */
export const cornell: Setlist = {
  id: '1',
  eventDate: '08-05-1977',
  artist: { mbid: GD, name: 'Grateful Dead' },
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

/**
 * A page of setlists as setlist.fm returns it.
 *
 * @param setlist - The setlists on the page.
 * @param extra - Overrides for total, itemsPerPage or page.
 * @returns The page's JSON.
 */
export const page = (setlist: Setlist[], extra: Partial<Record<string, number>> = {}): unknown => ({
  type: 'setlists',
  itemsPerPage: 20,
  page: 1,
  total: setlist.length,
  setlist,
  ...extra
})

/**
 * A setlist with a given id and date and some songs.
 *
 * @param id - Setlist id.
 * @param eventDate - "dd-MM-yyyy".
 * @param songs - Number of songs.
 * @returns The setlist.
 */
export const show = (id: string, eventDate: string, songs = 2): Setlist => ({
  ...cornell,
  id,
  eventDate,
  sets: { set: [{ song: Array.from({ length: songs }, (_, i) => ({ name: `Song ${i + 1}` })) }] }
})

/**
 * A page of artist search results.
 *
 * @param names - Band names, or [name, disambiguation] pairs.
 * @param extra - Page number, total and page size.
 * @returns The page's JSON.
 */
export const artistPage = (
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
