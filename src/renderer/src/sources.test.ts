import { describe, expect, it } from 'vitest'
import type { AudioFileInfo, SetlistFile } from '../../shared/types'
import { albumFromLookup } from './album'
import {
  lookupFromFiles,
  lookupFromText,
  pairTextTracks,
  rankSetlistFiles,
  titleFromFileName
} from './sources'

describe('titleFromFileName', () => {
  it.each([
    ['01 Loser.flac', 'Loser'],
    ['01. Loser.flac', 'Loser'],
    ['01-Loser.mp3', 'Loser'],
    ['3) Deal.m4a', 'Deal'],
    ['gd77d1t03.flac', 'gd77d1t03'],
    ['03.flac', '03'],
    ['01 - .flac', '01 -'],
    ['1977-05-08 Loser.flac', '1977-05-08 Loser']
  ])('%s → %s', (name, title) => {
    expect(titleFromFileName(name)).toBe(title)
  })
})

describe('lookupFromFiles', () => {
  const tagged = (name: string, title: string | undefined, tags = {}): AudioFileInfo => ({
    name,
    title,
    tags: { ...(title ? { TITLE: [title] } : {}), ...tags }
  })
  const show = { ALBUM: ['Barton Hall'], ARTIST: ['Grateful Dead'], DATE: ['1977-05-08'] }

  it('gives each file a track, titled from its tag or else its name', () => {
    const result = lookupFromFiles('gd77-05-08', [
      tagged('01.flac', 'tuning', show),
      tagged('02 Minglewood.flac', undefined, show),
      tagged('03.flac', 'Track 03', show),
      { ...tagged('04 Loser.flac', 'Loser', show), discNumber: 2 },
      { name: '05 Deal.flac', error: 'Couldn’t read it' }
    ])
    expect(albumFromLookup(result, result.suggestedTitle).tracks).toEqual([
      { id: 1, title: 'tuning', track: 1, disc: 1, notSong: true },
      { id: 2, title: 'Minglewood', track: 2, disc: 1 },
      { id: 3, title: '03', track: 3, disc: 1 },
      { id: 4, title: 'Loser', track: 4, disc: 2 },
      // Unreadable: titled from its name, with no disc number to go by.
      { id: 5, title: 'Deal', track: 5, disc: 1 }
    ])
  })

  it('takes the album, artist, album artist and date the files share', () => {
    const files = [
      tagged('01.flac', 'A', { ...show, ALBUMARTIST: ['Dead'] }),
      tagged('02.flac', 'B', { ...show, ALBUMARTIST: ['Dead'] }),
      tagged('03.flac', 'C', { ALBUM: ['Other'] })
    ]
    const result = lookupFromFiles('folder', files)
    expect(result).toMatchObject({
      suggestedTitle: 'Barton Hall',
      titleIssues: [],
      fromFolder: 'folder',
      show: { artist: 'Grateful Dead', date: '1977-05-08', venue: '', city: '' }
    })
    expect(albumFromLookup(result, result.suggestedTitle)).toMatchObject({
      albumTitle: 'Barton Hall',
      artist: 'Grateful Dead',
      albumArtist: 'Dead',
      date: '1977-05-08'
    })
  })

  it('falls back to the folder name for the artist and date, and leaves the album empty', () => {
    const result = lookupFromFiles('gd77-05-08', [tagged('01.flac', 'Minglewood')])
    expect(result.show).toMatchObject({ artist: 'Grateful Dead', date: '1977-05-08' })
    expect(result.suggestedTitle).toBe('')
    expect(result).not.toHaveProperty('albumArtist')
    expect(albumFromLookup(result, '').albumArtist).toBe('Grateful Dead')
  })

  it('leaves the artist and date empty when nothing suggests them', () => {
    expect(lookupFromFiles('stuff', [tagged('01.flac', 'A')]).show).toMatchObject({
      artist: '',
      date: ''
    })
  })
})

describe('pairTextTracks', () => {
  const named = (...names: string[]): AudioFileInfo[] => names.map((name) => ({ name }))
  const summary = (tracks: ReturnType<typeof pairTextTracks>): string[] =>
    tracks.map((t) => `${t.disc} ${t.title}${t.notSong ? '*' : ''}`)

  it('puts each track beside the file its disc and track name', () => {
    const files = named('gd77s1t01.flac', 'gd77s1t02.flac', 'gd77s2t01.flac')
    const listed = [
      { title: 'Samson & Delilah', disc: 2, track: 1 },
      { title: 'Bertha', disc: 1, track: 1 },
      { title: 'Tuning', disc: 1, track: 2 }
    ]
    expect(summary(pairTextTracks(files, listed))).toEqual([
      '1 Bertha',
      '1 Tuning*',
      '2 Samson & Delilah'
    ])
  })

  it('pairs in order when the ids don’t match the files (sets against discs)', () => {
    const files = named('gd71d1t01.flac', 'gd71d1t02.flac', 'gd71d2t01.flac')
    const listed = [
      { title: 'Bertha', disc: 1, track: 1 },
      { title: 'Truckin’', disc: 2, track: 1 },
      { title: 'Drums', disc: 2, track: 2 }
    ]
    // Only 2 of 3 ids match a file, so order wins; the discs are the files'.
    expect(summary(pairTextTracks(files, listed))).toEqual(['1 Bertha', '1 Truckin’', '2 Drums'])
  })

  it('pairs in order when the text has no ids, using the files’ own discs', () => {
    const files: AudioFileInfo[] = [
      { name: '01.flac', discNumber: 1 },
      { name: '02.flac', discNumber: 2 }
    ]
    expect(summary(pairTextTracks(files, [{ title: 'A' }, { title: 'B' }]))).toEqual(['1 A', '2 B'])
  })

  it('keeps a file’s own title when the text runs out, and adds tracks left over', () => {
    const files: AudioFileInfo[] = [{ name: '01 Loser.flac' }, { name: '02.flac', title: 'Deal' }]
    expect(summary(pairTextTracks(files, [{ title: 'Bertha' }]))).toEqual(['1 Bertha', '1 Deal'])
    expect(
      summary(pairTextTracks(named('01.flac'), [{ title: 'A' }, { title: 'B', disc: 2 }]))
    ).toEqual(['1 A', '2 B'])
  })

  it('marks a file’s own tuning title as not a song when the text runs out', () => {
    expect(
      summary(
        pairTextTracks([{ name: 'a.flac', title: 'tuning' }, { name: 'b.flac' }], [{ title: 'A' }])
      )
    ).toEqual(['1 A', '1 b'])
    expect(
      summary(
        pairTextTracks([{ name: 'a.flac' }, { name: 'b.flac', title: 'tuning' }], [{ title: 'A' }])
      )
    ).toEqual(['1 A', '1 tuning*'])
  })

  it('pairs a track whose id matches no file with a file left over', () => {
    const files = named('d1t01.flac', 'd1t02.flac', 'd1t03.flac', 'd1t04.flac', 'bonus.flac')
    const listed = [
      { title: 'A', disc: 1, track: 1 },
      { title: 'B', disc: 1, track: 2 },
      { title: 'C', disc: 1, track: 3 },
      { title: 'D', disc: 1, track: 4 },
      { title: 'Deal', disc: 3, track: 9 }
    ]
    // The bonus file has no disc of its own, so it takes the text's.
    expect(summary(pairTextTracks(files, listed))).toEqual(['1 A', '1 B', '1 C', '1 D', '3 Deal'])
  })

  it('ignores ids that repeat, pairing those tracks in order', () => {
    const files = named('d1t01.flac', 'd1t02.flac', 'd1t03.flac')
    const listed = [
      { title: 'A', disc: 1, track: 1 },
      { title: 'B', disc: 1, track: 3 },
      { title: 'C', disc: 1, track: 3 }
    ]
    // Only one id is usable, too few to trust: everything pairs in order.
    expect(summary(pairTextTracks(files, listed))).toEqual(['1 A', '1 B', '1 C'])
  })
})

describe('rankSetlistFiles', () => {
  const file = (name: string, count: number): SetlistFile => ({
    name,
    setlist: { tracks: Array.from({ length: count }, (_, i) => ({ title: `T${i}` })) }
  })

  it('puts the file whose track count is closest to the folder’s first, then the longer', () => {
    const ranked = rankSetlistFiles([file('a.txt', 3), file('b.txt', 10), file('c.txt', 12)], 11)
    expect(ranked.map((f) => f.name)).toEqual(['c.txt', 'b.txt', 'a.txt'])
  })
})

describe('lookupFromText', () => {
  const files: AudioFileInfo[] = [
    { name: 'gd77-05-08d1t01.flac', tags: { ARTIST: ['Grateful Dead'] } },
    { name: 'gd77-05-08d1t02.flac', tags: { ARTIST: ['Grateful Dead'] } }
  ]
  const text: SetlistFile = {
    name: 'gd77-05-08.txt',
    setlist: {
      artist: 'Grateful Dead',
      date: '1977-05-08',
      venue: 'Barton Hall',
      city: 'Ithaca',
      state: 'NY',
      tracks: [
        { title: 'Minglewood', disc: 1, track: 1 },
        { title: 'Loser', disc: 1, track: 2 }
      ]
    }
  }

  it('builds the show and its album title from the text, marked with the file', () => {
    const result = lookupFromText('gd77-05-08', files, text)
    expect(result).toMatchObject({
      show: {
        artist: 'Grateful Dead',
        date: '1977-05-08',
        venue: 'Barton Hall',
        city: 'Ithaca',
        state: 'NY'
      },
      suggestedTitle: '1977-05-08 Barton Hall - Ithaca, NY',
      titleIssues: [],
      fromFolder: 'gd77-05-08',
      fromText: 'gd77-05-08.txt'
    })
    expect(albumFromLookup(result, result.suggestedTitle).tracks.map((t) => t.title)).toEqual([
      'Minglewood',
      'Loser'
    ])
  })

  it('falls back to the files and folder name for the artist and date, and says what’s missing', () => {
    const result = lookupFromText('gd77-05-08', files, {
      name: 'list.txt',
      setlist: { tracks: text.setlist.tracks }
    })
    expect(result.show).toMatchObject({ artist: 'Grateful Dead', date: '1977-05-08', venue: '' })
    expect(result.titleIssues).toContain('The text file doesn’t know the venue.')
    expect(result.titleIssues).toContain('The text file doesn’t list a city.')
  })

  it('leaves the artist and date empty when nothing says them', () => {
    const result = lookupFromText('stuff', [{ name: 'a.flac' }], {
      name: 'x.txt',
      setlist: { tracks: [] }
    })
    expect(result.show).toMatchObject({ artist: '', date: '' })
  })
})

describe('lookupFromFiles: each file’s own values', () => {
  it('keeps values that differ from the shared ones, reading dates as the date box does', () => {
    const result = lookupFromFiles('gd77-05-08', [
      {
        name: '01.flac',
        tags: { ARTIST: ['Grateful Dead'], DATE: ['1977/05/08'], GENRE: ['Rock'] }
      },
      { name: '02.flac', tags: { ARTIST: ['Jerry Garcia'], DATE: ['1977'], GENRE: ['Rock'] } },
      { name: '03.flac', tags: { ARTIST: ['Grateful Dead'] } }
    ])
    expect(result.genre).toBe('Rock')
    expect(result.tracks.map((t) => t.fields)).toEqual([
      undefined,
      { ARTIST: 'Jerry Garcia', DATE: '1977' },
      undefined
    ])
  })
})
