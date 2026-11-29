import { describe, expect, it, vi } from 'vitest'
import type { AudioFolderSession } from './audio-folder'
import { makeFlac } from './test-utils/flac-fixture'
import { makeMp3 } from './test-utils/mp3-fixture'
import { useTempDir } from './test-utils/temp-dir'

const handle = vi.hoisted(() => vi.fn())
vi.mock('electron', () => ({ protocol: { handle } }))

const { AUDIO_TYPES, TRACK_SCHEME_PRIVILEGES, parseRange, registerTrackProtocol, serveTrack } =
  await import('./track-protocol')
const { trackUrl } = await import('../shared/track-url')

const dir = useTempDir()

/**
 * A folder session that serves exactly the given files.
 *
 * @param files - File name → full path.
 * @returns A stand-in session.
 */
const folders = (files: Record<string, string>): AudioFolderSession =>
  ({ trackPath: async (name: string) => files[name] ?? null }) as unknown as AudioFolderSession

const request = (name: string, range?: string): Request =>
  new Request(trackUrl(name), range ? { headers: { Range: range } } : undefined)

describe('parseRange', () => {
  it.each([
    [null, null],
    ['bytes=0-99', { start: 0, end: 99 }],
    ['bytes=100-', { start: 100, end: 999 }],
    ['bytes=-100', { start: 900, end: 999 }],
    ['bytes=-5000', { start: 0, end: 999 }],
    ['bytes=900-5000', { start: 900, end: 999 }],
    ['bytes=0-0', { start: 0, end: 0 }],
    ['bytes=0-10,20-30', null],
    ['items=0-10', null],
    ['bytes=-', null],
    ['bytes=1000-', 'unsatisfiable'],
    ['bytes=50-10', 'unsatisfiable'],
    ['bytes=-0', 'unsatisfiable']
  ])('%j of 1000 bytes → %j', (header, expected) => {
    expect(parseRange(header, 1000)).toEqual(expected)
  })
})

describe('serveTrack', () => {
  it('serves a whole file with its type and length', async () => {
    const { file } = makeFlac()
    const path = await dir.put('a.flac', file)
    const res = await serveTrack(request('a.flac'), folders({ 'a.flac': path }))
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toBe('audio/flac')
    expect(res.headers.get('accept-ranges')).toBe('bytes')
    expect(res.headers.get('content-length')).toBe(String(file.length))
    expect(Buffer.from(await res.arrayBuffer()).equals(file)).toBe(true)
  })

  it('serves a byte range for seeking', async () => {
    const { file } = makeMp3()
    const path = await dir.put('a.mp3', file)
    const res = await serveTrack(request('a.mp3', 'bytes=100-199'), folders({ 'a.mp3': path }))
    expect(res.status).toBe(206)
    expect(res.headers.get('content-type')).toBe('audio/mpeg')
    expect(res.headers.get('content-range')).toBe(`bytes 100-199/${file.length}`)
    expect(res.headers.get('content-length')).toBe('100')
    expect(Buffer.from(await res.arrayBuffer()).equals(file.subarray(100, 200))).toBe(true)
  })

  it('answers a range outside the file with 416', async () => {
    const { file } = makeFlac()
    const path = await dir.put('a.flac', file)
    const res = await serveTrack(
      request('a.flac', `bytes=${file.length}-`),
      folders({ 'a.flac': path })
    )
    expect(res.status).toBe(416)
    expect(res.headers.get('content-range')).toBe(`bytes */${file.length}`)
  })

  it('serves an empty file as an empty body', async () => {
    const path = await dir.put('empty.flac', '')
    const res = await serveTrack(request('empty.flac'), folders({ 'empty.flac': path }))
    expect(res.status).toBe(200)
    expect(res.headers.get('content-length')).toBe('0')
    expect((await res.arrayBuffer()).byteLength).toBe(0)
  })

  it('answers 404 for a file the session won’t serve', async () => {
    const res = await serveTrack(request('other.flac'), folders({}))
    expect(res.status).toBe(404)
  })

  it('answers 404 without asking the session for a URL that isn’t a plain file name', async () => {
    const trackPath = vi.fn()
    const res = await serveTrack(new Request('setscribe-audio://folder/..%2Fsecret.flac'), {
      trackPath
    } as unknown as AudioFolderSession)
    expect(res.status).toBe(404)
    expect(trackPath).not.toHaveBeenCalled()
  })

  it('has a content type for every format', () => {
    expect(AUDIO_TYPES).toEqual({
      flac: 'audio/flac',
      mp3: 'audio/mpeg',
      aac: 'audio/aac',
      mp4: 'audio/mp4'
    })
  })
})

describe('registerTrackProtocol', () => {
  it('serves the scheme with the session it’s given', async () => {
    const { file } = makeFlac()
    const path = await dir.put('a.flac', file)
    registerTrackProtocol(folders({ 'a.flac': path }))
    const [scheme, handler] = handle.mock.calls[0]
    expect(scheme).toBe('setscribe-audio')
    expect((await handler(request('a.flac'))).status).toBe(200)
  })

  it('registers the scheme as able to stream media', () => {
    expect(TRACK_SCHEME_PRIVILEGES).toEqual({
      scheme: 'setscribe-audio',
      privileges: { standard: true, secure: true, stream: true, supportFetchAPI: true }
    })
  })
})
