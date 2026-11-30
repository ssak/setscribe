// The setlist.fm HTTP client: API key, pacing, timeout, one retry on 429, and
// plain-language errors. It holds no other state.

import { net } from 'electron'
import { Pacer, sleep, type Priority } from './pacing'

export const API_BASE = 'https://api.setlist.fm/rest/1.0'

/** A fetch function, like Electron's net.fetch. */
export type FetchLike = (url: string, init: RequestInit) => Promise<Response>

export interface ClientOptions {
  /** How to send requests. Default: Electron's net.fetch (Chromium networking: IPv6/IPv4 fallback, system proxies). */
  fetch?: FetchLike
  /** Where the API key comes from. Default: the SETLISTFM_API_KEY environment variable. */
  apiKey?: () => string
  /**
   * Called when setlist.fm rejects the key (401/403); returns advice for the
   * error message. Default: check SETLISTFM_API_KEY.
   */
  keyRejected?: () => string
  /** Minimum time between requests, in ms. Default 550 (setlist.fm allows about 2 a second). */
  gapMs?: number
  /** How long to wait before retrying a 429 without a Retry-After header, in ms. Default 2000. */
  retryAfterMs?: number
  /** How long to wait for setlist.fm before giving up, in ms. Default 15000. */
  timeoutMs?: number
}

/**
 * Gets the setlist.fm API key from the environment.
 *
 * @returns The value of SETLISTFM_API_KEY.
 * @throws If it isn't set.
 */
export function keyFromEnvironment(): string {
  const key = process.env['SETLISTFM_API_KEY']
  if (!key) {
    throw new Error('Set the SETLISTFM_API_KEY environment variable to your setlist.fm API key.')
  }
  return key
}

/**
 * Turns an HTTP error status into a plain-language message.
 *
 * @param status - HTTP status code.
 * @param statusText - HTTP status text.
 * @param path - Request path, included for reference.
 * @param keyAdvice - What to do about a rejected key (401/403).
 * @returns An Error explaining a bad key (401/403), rate limiting (429), a setlist.fm outage (5xx), or a generic failure.
 */
export function httpError(
  status: number,
  statusText: string,
  path: string,
  keyAdvice = 'Check SETLISTFM_API_KEY is set to a valid key.'
): Error {
  const detail = `(${status} ${statusText}, ${path})`
  if (status === 401 || status === 403) {
    return new Error(`setlist.fm rejected the API key. ${keyAdvice} ${detail}`)
  }
  if (status === 429) {
    return new Error(
      `setlist.fm is limiting how often it can be asked. Wait a minute and try again. ${detail}`
    )
  }
  if (status >= 500) {
    return new Error(`setlist.fm is having problems right now. Try again later. ${detail}`)
  }
  return new Error(`setlist.fm request failed ${detail}`)
}

/** Sends GET requests to setlist.fm, paced to its rate limit. */
export class SetlistClient {
  private readonly fetch: FetchLike
  private readonly apiKey: () => string
  private readonly keyRejected?: () => string
  private readonly pacer: Pacer
  private readonly retryAfterMs: number
  readonly timeoutMs: number

  /**
   * @param options - How to send requests and how long to wait; every option has a default.
   */
  constructor(options: ClientOptions = {}) {
    this.fetch = options.fetch ?? ((url, init) => net.fetch(url, init))
    this.apiKey = options.apiKey ?? keyFromEnvironment
    this.keyRejected = options.keyRejected
    this.pacer = new Pacer(options.gapMs ?? 550)
    this.retryAfterMs = options.retryAfterMs ?? 2_000
    this.timeoutMs = options.timeoutMs ?? 15_000
  }

  /**
   * GETs a setlist.fm endpoint, waiting its turn, with a timeout. A 429 is
   * retried once after a pause (Retry-After when given).
   *
   * @param path - Endpoint path, e.g. "/search/setlists".
   * @param params - Query parameters; undefined values are left out.
   * @param priority - 'high' (default) if the user is waiting, 'low' for background requests.
   * @returns The parsed JSON, or null for 404 (setlist.fm's "no results").
   * @throws Plain-language errors for a missing key, network failure, timeout, HTTP errors and unreadable replies.
   */
  async get<T>(
    path: string,
    params: Record<string, string | number | undefined> = {},
    priority: Priority = 'high'
  ): Promise<T | null> {
    return this.send<T>(path, params, priority, false)
  }

  /**
   * Sends one request (and the retry after a 429).
   *
   * @param path - Endpoint path.
   * @param params - Query parameters.
   * @param priority - Request priority.
   * @param retried - True on the retry after a 429.
   * @returns The parsed JSON, or null for 404.
   * @throws As {@link SetlistClient.get}.
   */
  private async send<T>(
    path: string,
    params: Record<string, string | number | undefined>,
    priority: Priority,
    retried: boolean
  ): Promise<T | null> {
    const url = new URL(API_BASE + path)
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined) url.searchParams.set(k, String(v))
    }
    const headers = {
      'x-api-key': this.apiKey(),
      Accept: 'application/json',
      // Chromium would otherwise send the system locale (e.g. "en-US"), which
      // setlist.fm rejects with 406; it only accepts its own few languages.
      'Accept-Language': 'en'
    }

    await this.pacer.turn(priority)
    let res: Response
    try {
      res = await this.fetch(url.toString(), {
        headers,
        signal: AbortSignal.timeout(this.timeoutMs)
      })
    } catch (err) {
      const e = err as Error
      if (e.name === 'TimeoutError' || e.name === 'AbortError') {
        throw new Error(
          `setlist.fm didn’t answer within ${this.timeoutMs / 1000} seconds. Check your internet connection and try again.`
        )
      }
      throw new Error(
        `Couldn’t reach setlist.fm. Check your internet connection and try again. (${e.message})`
      )
    }

    if (res.status === 404) return null
    if (res.status === 429 && !retried) {
      const after = Number(res.headers.get('retry-after'))
      await sleep(Number.isFinite(after) && after > 0 ? after * 1000 : this.retryAfterMs)
      return this.send<T>(path, params, priority, true)
    }
    if (!res.ok) {
      const rejected = res.status === 401 || res.status === 403
      const advice = rejected ? this.keyRejected?.() : undefined
      throw httpError(res.status, res.statusText, url.pathname, advice)
    }
    try {
      return (await res.json()) as T
    } catch {
      throw new Error(`setlist.fm sent a reply that couldn’t be read (${url.pathname}).`)
    }
  }
}
