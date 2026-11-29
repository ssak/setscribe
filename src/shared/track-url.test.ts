import { describe, expect, it } from 'vitest'
import { TRACK_SCHEME, fileNameFromTrackUrl, trackUrl } from './track-url'

describe('trackUrl', () => {
  it('builds a setlist-audio URL with the file name encoded and a version', () => {
    expect(trackUrl('01 Loser.flac')).toBe('setlist-audio://folder/01%20Loser.flac?v=0')
    expect(trackUrl('a#b?.mp3', 3)).toBe('setlist-audio://folder/a%23b%3F.mp3?v=3')
    expect(TRACK_SCHEME).toBe('setlist-audio')
  })

  it.each([
    '01 Loser.flac',
    'Cryptical Envelopment #1.flac',
    'Señor – “Live” 100%.m4a',
    'a+b&c.mp3'
  ])('round-trips %j', (name) => {
    expect(fileNameFromTrackUrl(trackUrl(name, 2))).toBe(name)
  })
})

describe('fileNameFromTrackUrl', () => {
  it.each([
    ['another scheme', 'file:///folder/a.flac'],
    ['another host', 'setlist-audio://other/a.flac'],
    ['no file name', 'setlist-audio://folder/'],
    ['a path', 'setlist-audio://folder/sub/a.flac'],
    ['an encoded slash', 'setlist-audio://folder/..%2Fsecret.flac'],
    ['an encoded backslash', 'setlist-audio://folder/..%5Csecret.flac'],
    ['a parent directory', 'setlist-audio://folder/%2E%2E'],
    ['a NUL byte', 'setlist-audio://folder/a%00.flac'],
    ['bad percent-encoding', 'setlist-audio://folder/%E0%A4%A.flac'],
    ['not a URL', 'not a url']
  ])('rejects %s', (_label, url) => {
    expect(fileNameFromTrackUrl(url)).toBeNull()
  })
})
