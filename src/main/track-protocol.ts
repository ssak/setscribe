// Serving audio files from the picked folder to the page's player, through
// the private setscribe-audio:// scheme. Only audio files in the folder the
// user picked are served, and byte ranges are supported so seeking works.

import { createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'
import { Readable } from 'node:stream'
import { protocol } from 'electron'
import type { AudioFormat } from '../shared/types'
import { TRACK_SCHEME, fileNameFromTrackUrl } from '../shared/track-url'
import { detectFormat } from './audio'
import type { AudioFolderSession } from './audio-folder'

/** How the scheme is registered: allowed to stream media and use fetch, treated as secure. */
export const TRACK_SCHEME_PRIVILEGES = {
  scheme: TRACK_SCHEME,
  privileges: { standard: true, secure: true, stream: true, supportFetchAPI: true }
}

/** The Content-Type for each audio format. */
export const AUDIO_TYPES: Readonly<Record<AudioFormat, string>> = {
  flac: 'audio/flac',
  mp3: 'audio/mpeg',
  aac: 'audio/aac',
  mp4: 'audio/mp4'
}

/**
 * Reads an HTTP Range header for a single byte range.
 *
 * @param header - The Range header, e.g. "bytes=0-1023", "bytes=1024-" or "bytes=-500".
 * @param size - The file's size in bytes.
 * @returns The inclusive start and end, null to send the whole file (no header, or one this doesn't handle such as several ranges), or 'unsatisfiable' when the range is outside the file.
 */
export function parseRange(
  header: string | null,
  size: number
): { start: number; end: number } | null | 'unsatisfiable' {
  const range = header ? /^bytes=(\d*)-(\d*)$/.exec(header.trim()) : null
  if (!range) return null
  const [, firstByte, lastByte] = range
  if (firstByte === '' && lastByte === '') return null
  let start: number
  let end: number
  if (firstByte === '') {
    // Suffix range ("bytes=-500"): the last N bytes.
    const suffixLength = Number(lastByte)
    if (suffixLength === 0) return 'unsatisfiable'
    start = Math.max(0, size - suffixLength)
    end = size - 1
  } else {
    start = Number(firstByte)
    end = lastByte === '' ? size - 1 : Math.min(Number(lastByte), size - 1)
  }
  if (start >= size || start > end) return 'unsatisfiable'
  return { start, end }
}

/**
 * Answers one request from the page's player.
 *
 * @param request - The request for a setscribe-audio:// URL.
 * @param folders - The session that knows which folder was picked.
 * @returns The file (whole or the requested range), 404 if it isn't an audio file in the picked folder, or 416 for a range outside the file.
 */
export async function serveTrack(request: Request, folders: AudioFolderSession): Promise<Response> {
  const name = fileNameFromTrackUrl(request.url)
  const path = name ? await folders.trackPath(name) : null
  if (!path) return new Response('Not found', { status: 404 })

  const { size } = await stat(path)
  const { format } = await detectFormat(path)
  const range = parseRange(request.headers.get('range'), size)
  if (range === 'unsatisfiable') {
    return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${size}` } })
  }
  const { start, end } = range ?? { start: 0, end: size - 1 }
  const headers: Record<string, string> = {
    'Content-Type': AUDIO_TYPES[format],
    'Accept-Ranges': 'bytes',
    'Content-Length': String(size === 0 ? 0 : end - start + 1)
  }
  if (range) headers['Content-Range'] = `bytes ${start}-${end}/${size}`
  const body =
    size === 0
      ? null
      : (Readable.toWeb(createReadStream(path, { start, end })) as ReadableStream<Uint8Array>)
  return new Response(body, { status: range ? 206 : 200, headers })
}

/**
 * Starts serving setscribe-audio:// URLs. Call once the app is ready.
 *
 * @param folders - The session that knows which folder was picked.
 */
export function registerTrackProtocol(folders: AudioFolderSession): void {
  protocol.handle(TRACK_SCHEME, (request) => serveTrack(request, folders))
}
