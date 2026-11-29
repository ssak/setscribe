import { describe, expect, it } from 'vitest'
import type { AudioFileInfo } from '../../../shared/types'
import type { EditableTrack } from '../album'
import { suggestLineUp } from './lineup'

/**
 * Makes setlist tracks with ids 1…n.
 *
 * @param titles - Each track's title and disc.
 * @returns The tracks.
 */
const setlist = (...titles: [string, number][]): EditableTrack[] =>
  titles.map(([title, disc], i) => ({ id: i + 1, title, track: i + 1, disc }))

/**
 * Makes files named 01.flac… with the given titles.
 *
 * @param titles - Each file's title (undefined for none).
 * @returns The files.
 */
const folder = (...titles: (string | undefined)[]): AudioFileInfo[] =>
  titles.map((title, i) => ({ name: `${String(i + 1).padStart(2, '0')}.flac`, title }))

const show = setlist(
  ['Feel Like a Stranger', 1],
  ['Dire Wolf', 1],
  ['That’s It for the Other One', 2],
  ['Drums', 2]
)

/**
 * Summarises a suggestion as titles, with "*" for rows that aren't songs.
 *
 * @param tracks - The suggested tracks.
 * @returns e.g. ["tuning*", "Feel Like a Stranger"].
 */
const titles = (tracks: EditableTrack[]): string[] =>
  tracks.map((t) => `${t.title}${t.notSong ? '*' : ''}`)

describe('suggestLineUp', () => {
  it('adds a not-a-song row for tuning and rows for the parts of a split song', () => {
    const s = suggestLineUp(
      folder(
        'tuning',
        'Feel Like A Stranger',
        'Dire Wolf',
        'Cryptical Envelopment',
        'The Other One',
        'Cryptical Envelopment',
        'Drums'
      ),
      show
    )!
    expect(s.matched).toBe(4)
    expect(titles(s.tracks)).toEqual([
      'tuning*',
      'Feel Like a Stranger',
      'Dire Wolf',
      'Cryptical Envelopment',
      'That’s It for the Other One',
      'Cryptical Envelopment',
      'Drums'
    ])
  })

  it('keeps existing tracks (same ids) and gives new rows fresh ids', () => {
    const s = suggestLineUp(
      folder('tuning', 'Feel Like a Stranger', 'Dire Wolf', 'Other One', 'Drums'),
      show
    )!
    expect(s.tracks.map((t) => t.id)).toEqual([5, 1, 2, 3, 4])
    expect(s.tracks[1]).toBe(show[0])
  })

  it('puts a new row on the disc of the song after it', () => {
    const s = suggestLineUp(
      folder(
        'Feel Like a Stranger',
        'Dire Wolf',
        'Cryptical Envelopment',
        'Other One',
        'Drums',
        'crowd'
      ),
      show
    )!
    expect(s.tracks.map((t) => [t.title, t.disc])).toEqual([
      ['Feel Like a Stranger', 1],
      ['Dire Wolf', 1],
      ['Cryptical Envelopment', 2],
      ['That’s It for the Other One', 2],
      ['Drums', 2],
      ['crowd', 2]
    ])
  })

  it('pairs untitled files with the songs between matches when the counts agree', () => {
    const s = suggestLineUp(
      folder('tuning', 'Feel Like a Stranger', undefined, 'Other One', 'Drums'),
      show
    )!
    expect(titles(s.tracks)).toEqual([
      'tuning*',
      'Feel Like a Stranger',
      'Dire Wolf',
      'That’s It for the Other One',
      'Drums'
    ])
  })

  it('gives placeholder-titled files the next song left, or an empty row', () => {
    const s = suggestLineUp(
      folder('Feel Like a Stranger', 'Track 02', 'Track 03', 'Other One', 'Drums'),
      show
    )!
    expect(titles(s.tracks)).toEqual([
      'Feel Like a Stranger',
      'Dire Wolf',
      '',
      'That’s It for the Other One',
      'Drums'
    ])
  })

  it('moves songs no file was found for to the end', () => {
    const s = suggestLineUp(
      folder('Feel Like a Stranger', 'Jam', 'Space', 'Other One', 'Drums'),
      show
    )!
    expect(titles(s.tracks)).toEqual([
      'Feel Like a Stranger',
      'Jam',
      'Space',
      'That’s It for the Other One',
      'Drums',
      'Dire Wolf'
    ])
  })

  it('pairs a lone file between matches with the lone song there, whatever its title', () => {
    expect(
      suggestLineUp(folder('Feel Like a Stranger', 'Jam', 'Other One', 'Drums'), show)
    ).toBeNull()
  })

  it('skips files that can’t be read when matching titles', () => {
    const files = folder('Feel Like a Stranger', 'Dire Wolf', 'Other One', 'Drums')
    files[3] = { ...files[3], error: 'bad' }
    expect(suggestLineUp(files, show)).toBeNull()
  })

  it('offers nothing when the titles place too few songs', () => {
    expect(suggestLineUp(folder('Track 01', 'Track 02', 'Track 03', 'Track 04'), show)).toBeNull()
    expect(suggestLineUp(folder('Drums'), setlist(['Drums', 1]))).toBeNull()
    expect(suggestLineUp(folder('tuning', 'Feel Like a Stranger', 'x', 'y', 'z'), show)).toBeNull()
  })

  it('offers nothing when the tracks already line up', () => {
    expect(
      suggestLineUp(folder('Feel Like a Stranger', 'Dire Wolf', 'Other One', 'Drums'), show)
    ).toBeNull()
  })

  it('keeps a row already marked as not a song where it is', () => {
    const tracks: EditableTrack[] = [
      { id: 9, title: 'Tuning', track: 1, disc: 1, notSong: true },
      ...show
    ]
    expect(
      suggestLineUp(
        folder('tuning', 'Feel Like a Stranger', 'Dire Wolf', 'Other One', 'Drums'),
        tracks
      )
    ).toBeNull()
    const s = suggestLineUp(
      folder('tuning', 'Feel Like a Stranger', 'Dire Wolf', 'Other One', 'crowd', 'Drums'),
      tracks
    )!
    expect(s.tracks[0]).toBe(tracks[0])
    expect(titles(s.tracks)).toEqual([
      'Tuning*',
      'Feel Like a Stranger',
      'Dire Wolf',
      'That’s It for the Other One',
      'crowd*',
      'Drums'
    ])
  })
})
