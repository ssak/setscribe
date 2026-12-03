// Sending web requests for etreedb.org and setlist.fm: a timeout, and
// plain-language messages when the service can't be reached or fails.

import { net } from 'electron'

/** A fetch function, like Electron's net.fetch. */
export type FetchLike = (url: string, init: RequestInit) => Promise<Response>

/**
 * Sends a request with Electron's net.fetch (Chromium networking: IPv6/IPv4
 * fallback, system proxies).
 *
 * @param url - Where to send it.
 * @param init - The request.
 * @returns The response.
 */
export const netFetch: FetchLike = (url, init) => net.fetch(url, init)

/**
 * Sends a request, giving up after a while.
 *
 * @param fetch - How to send it.
 * @param service - The service's name for messages, e.g. "setlist.fm".
 * @param url - Where to send it.
 * @param init - The request (without a signal).
 * @param timeoutMs - How long to wait for an answer.
 * @returns The response, whatever its status.
 * @throws With a message fit to show the user if the service can't be reached or doesn't answer in time.
 */
export async function fetchWithTimeout(
  fetch: FetchLike,
  service: string,
  url: string,
  init: RequestInit,
  timeoutMs: number
): Promise<Response> {
  try {
    return await fetch(url, { ...init, signal: AbortSignal.timeout(timeoutMs) })
  } catch (err) {
    const error = err as Error
    if (error.name === 'TimeoutError' || error.name === 'AbortError') {
      throw new Error(
        `${service} didn’t answer within ${timeoutMs / 1000} seconds. Check your internet connection and try again.`,
        { cause: err }
      )
    }
    throw new Error(
      `Couldn’t reach ${service}. Check your internet connection and try again. (${error.message})`,
      { cause: err }
    )
  }
}

/**
 * Turns a failed response's status into a plain-language error.
 *
 * @param service - The service's name for messages.
 * @param status - HTTP status code.
 * @param detail - What to add for reference, e.g. "(503 Service Unavailable)".
 * @returns An Error for a service outage (5xx) or a generic failure.
 */
export function statusError(service: string, status: number, detail: string): Error {
  return new Error(
    status >= 500
      ? `${service} is having problems right now. Try again later. ${detail}`
      : `${service} request failed ${detail}.`
  )
}

/**
 * Reads a response's JSON.
 *
 * @param res - The response.
 * @param service - The service's name for messages.
 * @param detail - What to add for reference, e.g. " (/search/artists)".
 * @returns The parsed JSON.
 * @throws With a message fit to show the user if it can't be read.
 */
export async function readJson<T>(res: Response, service: string, detail = ''): Promise<T> {
  try {
    return (await res.json()) as T
  } catch {
    throw new Error(`${service} sent a reply that couldn’t be read${detail}.`)
  }
}
