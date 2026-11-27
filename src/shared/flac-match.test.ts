import { describe, expect, it } from 'vitest'
import {
  autoMatch,
  duplicateAssignments,
  parseNumberTag,
  parseNumbersFromName,
  type FlacFileInfo
} from './flac-match'
import type { Track } from './setlist-types'

const tracks: Track[] = [
  { title: 'Minglewood', track: 1, disk: 1 },
  { title: 'Loser', track: 2, disk: 1 },
  { title: 'El Paso', track: 3, disk: 1 },
  { title: 'Scarlet Begonias', track: 4, disk: 2 },
  { title: 'Fire on the Mountain', track: 5, disk: 2 },
  { title: 'One More Saturday Night', track: 6, disk: 2 }
]

const file = (name: string, extra: Partial<FlacFileInfo> = {}): FlacFileInfo => ({
  name,
  ...extra
})

describe('parseNumberTag', () => {
  it.each([
    ['3', 3],
    ['03', 3],
    ['3/12', 3],
    [' 7 ', 7],
    ['12', 12]
  ])('reads %j as %d', (value, expected) => {
    expect(parseNumberTag(value)).toBe(expected)
  })

  it.each([undefined, '', 'x', '0', '00', '-1', 'track 3'])('returns undefined for %j', (value) => {
    expect(parseNumberTag(value)).toBeUndefined()
  })
})

describe('parseNumbersFromName', () => {
  it.each([
    ['gd77-05-08d1t03.flac', { disc: 1, track: 3 }],
    ['gd77-05-08.d2t11.flac', { disc: 2, track: 11 }],
    ['d2 t01 Scarlet.flac', { disc: 2, track: 1 }],
    ['D1_T04.FLAC', { disc: 1, track: 4 }],
    ['1-03 Loser.flac', { disc: 1, track: 3 }],
    ['03 Loser.flac', { track: 3 }],
    ['03. Loser.flac', { track: 3 }],
    ['03-Loser.flac', { track: 3 }],
    ['3.flac', { track: 3 }],
    ['t05.flac', { track: 5 }],
    ['show_t07.flac', { track: 7 }],
    ['00 tuning.flac', { track: 0 }]
  ])('reads %j', (name, expected) => {
    expect(parseNumbersFromName(name)).toEqual(expected)
  })

  it.each(['Scarlet.flac', '1977 Barton Hall.flac', '2023 remaster.flac', 'cut.flac', 'gdtt.flac'])(
    'finds no number in %j',
    (name) => {
      expect(parseNumbersFromName(name)).toEqual({})
    }
  )
})

describe('autoMatch', () => {
  it('pairs files with songs by track number, ignoring their current titles and name order', () => {
    const files = [
      file('a.flac', { title: 'Fire on the Mountain', trackNumber: 4 }),
      file('b.flac', { title: 'Scarlet', trackNumber: 5 }),
      file('c.flac', { title: 'Track 01', trackNumber: 1 })
    ]
    expect(autoMatch(files, tracks)).toEqual({ 'a.flac': 4, 'b.flac': 5, 'c.flac': 1 })
  })

  it('makes per-disc numbering continuous', () => {
    const files = ['d1t01', 'd1t02', 'd1t03', 'd2t01', 'd2t02', 'd2t03'].map((n) => {
      const { track, disc } = parseNumbersFromName(n)
      return file(`${n}.flac`, { trackNumber: track, discNumber: disc })
    })
    expect(autoMatch(files, tracks)).toEqual({
      'd1t01.flac': 1,
      'd1t02.flac': 2,
      'd1t03.flac': 3,
      'd2t01.flac': 4,
      'd2t02.flac': 5,
      'd2t03.flac': 6
    })
  })

  it('offsets each disc by the highest number on the discs before it', () => {
    const files = [
      file('x.flac', { discNumber: 1, trackNumber: 1 }),
      file('y.flac', { discNumber: 1, trackNumber: 3 }), // d1t02 is missing
      file('z.flac', { discNumber: 2, trackNumber: 1 })
    ]
    expect(autoMatch(files, tracks)).toEqual({ 'x.flac': 1, 'y.flac': 3, 'z.flac': 4 })
  })

  it('handles discs listed out of order', () => {
    const files = [
      file('b.flac', { discNumber: 2, trackNumber: 1 }),
      file('a.flac', { discNumber: 1, trackNumber: 1 }),
      file('a2.flac', { discNumber: 1, trackNumber: 2 })
    ]
    expect(autoMatch(files, tracks)).toEqual({ 'b.flac': 3, 'a.flac': 1, 'a2.flac': 2 })
  })

  it('leaves files unassigned when numbers repeat with no disc to tell them apart', () => {
    const files = [
      file('x1.flac', { trackNumber: 1 }),
      file('x2.flac', { trackNumber: 1 }),
      file('x3.flac', { trackNumber: 2 })
    ]
    expect(autoMatch(files, tracks)).toEqual({ 'x1.flac': null, 'x2.flac': null, 'x3.flac': null })
  })

  it('leaves files unassigned when disc and track both repeat', () => {
    const files = [
      file('x1.flac', { discNumber: 1, trackNumber: 1 }),
      file('x2.flac', { discNumber: 1, trackNumber: 1 })
    ]
    expect(autoMatch(files, tracks)).toEqual({ 'x1.flac': null, 'x2.flac': null })
  })

  it('leaves out files with no number, a number past the setlist, or a read error', () => {
    const files = [
      file('00 tuning.flac', { trackNumber: 0 }),
      file('01.flac', { trackNumber: 1 }),
      file('07 bonus.flac', { trackNumber: 7 }),
      file('notes.flac'),
      file('02 broken.flac', { trackNumber: 2, error: 'Not a FLAC file' })
    ]
    expect(autoMatch(files, tracks)).toEqual({
      '00 tuning.flac': null,
      '01.flac': 1,
      '07 bonus.flac': null,
      'notes.flac': null,
      '02 broken.flac': null
    })
  })

  it('returns an empty assignment for an empty folder', () => {
    expect(autoMatch([], tracks)).toEqual({})
  })

  it('assigns nothing when the setlist is empty', () => {
    expect(autoMatch([file('01.flac', { trackNumber: 1 })], [])).toEqual({ '01.flac': null })
  })
})

describe('duplicateAssignments', () => {
  it('finds songs given to more than one file', () => {
    expect(duplicateAssignments({ a: 1, b: 2, c: 1, d: 2, e: 3 })).toEqual(new Set([1, 2]))
  })

  it('ignores unassigned files', () => {
    expect(duplicateAssignments({ a: null, b: null, c: 1 })).toEqual(new Set())
  })

  it('returns an empty set for an empty assignment', () => {
    expect(duplicateAssignments({})).toEqual(new Set())
  })
})
