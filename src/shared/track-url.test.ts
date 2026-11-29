import { describe, expect, it } from 'vitest'
import { TRACK_SCHEME, fileNameFromTrackUrl, trackUrl } from './track-url'

describe('trackUrl', () => {
  it('builds a setsage-audio URL with the file name encoded and a version', () => {
    expect(trackUrl('01 Loser.flac')).toBe('setsage-audio://folder/01%20Loser.flac?v=0')
    expect(trackUrl('a#b?.mp3', 3)).toBe('setsage-audio://folder/a%23b%3F.mp3?v=3')
    expect(TRACK_SCHEME).toBe('setsage-audio')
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
    ['another host', 'setsage-audio://other/a.flac'],
    ['no file name', 'setsage-audio://folder/'],
    ['a path', 'setsage-audio://folder/sub/a.flac'],
    ['an encoded slash', 'setsage-audio://folder/..%2Fsecret.flac'],
    ['an encoded backslash', 'setsage-audio://folder/..%5Csecret.flac'],
    ['a parent directory', 'setsage-audio://folder/%2E%2E'],
    ['a NUL byte', 'setsage-audio://folder/a%00.flac'],
    ['bad percent-encoding', 'setsage-audio://folder/%E0%A4%A.flac'],
    ['not a URL', 'not a url']
  ])('rejects %s', (_label, url) => {
    expect(fileNameFromTrackUrl(url)).toBeNull()
  })
})
