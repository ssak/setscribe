import { describe, expect, it } from 'vitest'
import {
  bandFromFolderName,
  dateFromFolderName,
  dateFromTag,
  describeHints,
  shnidFromName,
  shnidHint,
  showHints
} from './folder-hints'
import type { AudioFileInfo } from './types'

describe('dateFromFolderName', () => {
  it.each([
    ['gd85-09-03.sbd.miller.34772.sbeok.flac16', '1985-09-03'],
    ['gd73-02-21.111120.sbd.miller.t-flac16', '1973-02-21'],
    ['Grateful Dead 1977.05.08 Barton Hall', '1977-05-08'],
    ['ph1997_11_22', '1997-11-22'],
    ['gd1985-9-3', '1985-09-03']
  ])('finds the date in %s', (name, date) => {
    expect(dateFromFolderName(name, 2026)).toBe(date)
  })

  it('skips numbers that aren’t real dates, and looks further on', () => {
    expect(dateFromFolderName('gd85-13-45 then 1985-09-03', 2026)).toBe('1985-09-03')
  })

  it.each(['Barton Hall', 'flac16', 'disc 1-2', '12345-09-03'])('finds nothing in %s', (name) => {
    expect(dateFromFolderName(name, 2026)).toBeUndefined()
  })
})

describe('bandFromFolderName', () => {
  it.each([
    ['gd85-09-03.sbd.miller', 'Grateful Dead'],
    ['jgb1990-11-18', 'Jerry Garcia Band'],
    ['PH1997-11-22', 'Phish'],
    ['Grateful Dead - 1985-09-03', 'Grateful Dead'],
    ['The_Band_1976.11.25', 'The Band'],
    ['Radiohead 2001-08-19', 'Radiohead']
  ])('reads %s as %s', (name, band) => {
    expect(bandFromFolderName(name)).toBe(band)
  })

  it.each(['xyz85-09-03', '1985-09-03 show', 'no date here'])('finds no band in %s', (name) => {
    expect(bandFromFolderName(name)).toBeUndefined()
  })
})

describe('dateFromTag', () => {
  it.each([
    ['1985-09-03', '1985-09-03'],
    ['1985/09/03', '1985-09-03'],
    ['1985.9.3', '1985-09-03'],
    ['1985-09-03T20:00', '1985-09-03'],
    ['1985-9', '1985-09'],
    ['1985', '1985'],
    [' 1985 ', '1985']
  ])('reads %s', (value, date) => {
    expect(dateFromTag(value)).toBe(date)
  })

  it.each(['', '  ', 'Tuesday', '1985-13', undefined])('ignores %s', (value) => {
    expect(dateFromTag(value)).toBeUndefined()
  })
})

describe('showHints', () => {
  /**
   * Makes files with the given tags.
   *
   * @param tags - One tag set per file.
   * @returns The files.
   */
  const files = (...tags: Record<string, string[]>[]): AudioFileInfo[] =>
    tags.map((t, i) => ({ name: `${i}.flac`, tags: t }))

  it('takes the band from the files’ artist tags, most common first', () => {
    const hints = showHints(
      'gd85-09-03',
      files({ ARTIST: ['Grateful Dead'] }, { ARTIST: ['Grateful Dead'] }, { ARTIST: ['GD'] })
    )
    expect(hints.band).toEqual({ value: 'Grateful Dead', from: 'tags' })
  })

  it('falls back to album artist, then the folder name', () => {
    expect(showHints('x', files({ ALBUMARTIST: ['Phish'] })).band).toEqual({
      value: 'Phish',
      from: 'tags'
    })
    expect(showHints('gd85-09-03', files({ ARTIST: [' '] }, {})).band).toEqual({
      value: 'Grateful Dead',
      from: 'folder name'
    })
  })

  it('takes the more specific date of the tags and the folder name', () => {
    expect(showHints('gd85-09-03', files({ DATE: ['1985'] }), 2026).date).toEqual({
      value: '1985-09-03',
      from: 'folder name'
    })
    expect(showHints('gd85-09-03', files({ DATE: ['1985-09-04'] }), 2026).date).toEqual({
      value: '1985-09-04',
      from: 'tags'
    })
    expect(showHints('show', files({ DATE: ['1985'] })).date).toEqual({
      value: '1985',
      from: 'tags'
    })
  })

  it('suggests nothing when neither tags nor name say anything', () => {
    expect(showHints('My Music', files({}, { TITLE: ['x'] }))).toEqual({})
    expect(showHints('My Music', [{ name: 'a.flac' }])).toEqual({})
  })
})

describe('describeHints', () => {
  it('says where the band and date came from', () => {
    expect(
      describeHints({
        band: { value: 'Grateful Dead', from: 'tags' },
        date: { value: '1985-09-03', from: 'folder name' }
      })
    ).toBe('Filled in from your folder: the band from its files’ tags, the date from its name.')
    expect(describeHints({ date: { value: '1985', from: 'tags' } })).toBe(
      'Filled in from your folder: the date from its files’ tags.'
    )
  })

  it('says where the shnid came from', () => {
    expect(describeHints({ shnid: { value: 2453, from: 'folder name' } })).toBe(
      'Filled in from your folder: the shnid from its name.'
    )
    expect(describeHints({ shnid: { value: 2453, from: 'text file' } })).toBe(
      'Filled in from your folder: the shnid from a text file’s name.'
    )
  })

  it('says nothing when there are no hints', () => {
    expect(describeHints({})).toBeNull()
  })
})

describe('shnidFromName', () => {
  it.each([
    ['ph1990-06-05.2453.txt', 2453],
    ['gd1977-11-06.139055.SBD.Miller.flac16', 139055],
    ['gd77-05-08.sbd.hicks.4982.sbeok.shnf', 4982],
    ['gd77-05-08.sbd.hicks.flac16', undefined],
    ['gd77-05-08.d1t01.flac', undefined],
    ['gd77-05-08.12.txt', undefined],
    ['2453.txt', undefined]
  ])('%s → %s', (name, shnid) => {
    expect(shnidFromName(name)).toBe(shnid)
  })
})

describe('shnidHint', () => {
  it('takes the folder’s shnid first, then a text file’s', () => {
    expect(shnidHint('gd1977-11-06.139055.SBD', ['ph1990-06-05.2453.txt'])).toEqual({
      value: 139055,
      from: 'folder name'
    })
    expect(shnidHint('Phish 1990', ['info.txt', 'ph1990-06-05.2453.txt'])).toEqual({
      value: 2453,
      from: 'text file'
    })
    expect(shnidHint('Phish 1990')).toBeUndefined()
  })
})
