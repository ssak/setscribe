// The etreedb.org GraphQL client: one POST per query, a timeout, and
// plain-language errors. No API key is needed.

import { fetchWithTimeout, netFetch, readJson, statusError, type FetchLike } from '../http'

export const ETREE_URL = 'https://graphql.etreedb.org/'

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
    this.fetch = options.fetch ?? netFetch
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
    const res = await fetchWithTimeout(
      this.fetch,
      'etreedb.org',
      ETREE_URL,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ query, variables })
      },
      this.timeoutMs
    )
    if (!res.ok) throw statusError('etreedb.org', res.status, `(${res.status} ${res.statusText})`)
    const body = await readJson<{ data?: T; errors?: { message: string }[] }>(res, 'etreedb.org')
    if (body.errors?.length) {
      throw new Error(`etreedb.org couldn’t answer: ${body.errors[0].message}`)
    }
    if (!body.data) throw new Error('etreedb.org sent an empty reply.')
    return body.data
  }
}
