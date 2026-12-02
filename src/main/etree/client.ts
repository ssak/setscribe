// The etreedb.org GraphQL client: one POST per query, a timeout, and
// plain-language errors. No API key is needed.

import { net } from 'electron'

export const ETREE_URL = 'https://graphql.etreedb.org/'

export type FetchLike = (url: string, init: RequestInit) => Promise<Response>

export interface EtreeClientOptions {
  /** How requests are sent (Electron's net.fetch by default; tests pass a fake). */
  fetch?: FetchLike
  /** How long to wait for an answer. */
  timeoutMs?: number
}

export class EtreeClient {
  private readonly fetch: FetchLike
  readonly timeoutMs: number

  /**
   * @param options - How to send requests, and the timeout.
   */
  constructor(options: EtreeClientOptions = {}) {
    this.fetch = options.fetch ?? ((url, init) => net.fetch(url, init))
    this.timeoutMs = options.timeoutMs ?? 15_000
  }

  /**
   * Runs a GraphQL query.
   *
   * @param query - The query, with `$variables` for anything that varies.
   * @param variables - Their values.
   * @returns The query's `data`.
   * @throws With a message fit to show the user if etreedb.org can't be reached, times out, fails or rejects the query.
   */
  async query<T>(query: string, variables: Record<string, unknown> = {}): Promise<T> {
    let res: Response
    try {
      res = await this.fetch(ETREE_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ query, variables }),
        signal: AbortSignal.timeout(this.timeoutMs)
      })
    } catch (err) {
      const e = err as Error
      if (e.name === 'TimeoutError' || e.name === 'AbortError') {
        throw new Error(
          `etreedb.org didn’t answer within ${this.timeoutMs / 1000} seconds. Check your internet connection and try again.`
        )
      }
      throw new Error(
        `Couldn’t reach etreedb.org. Check your internet connection and try again. (${e.message})`
      )
    }
    if (!res.ok) {
      throw new Error(
        res.status >= 500
          ? `etreedb.org is having problems right now. Try again later. (${res.status} ${res.statusText})`
          : `etreedb.org request failed (${res.status} ${res.statusText}).`
      )
    }
    let body: { data?: T; errors?: { message: string }[] }
    try {
      body = (await res.json()) as typeof body
    } catch {
      throw new Error('etreedb.org sent a reply that couldn’t be read.')
    }
    if (body.errors?.length) {
      throw new Error(`etreedb.org couldn’t answer: ${body.errors[0].message}`)
    }
    if (!body.data) throw new Error('etreedb.org sent an empty reply.')
    return body.data
  }
}
