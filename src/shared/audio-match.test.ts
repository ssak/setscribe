import { describe, expect, it } from 'vitest'
import {
  TITLE_MATCH_THRESHOLD,
  autoMatch,
  autoMatchWithSource,
  titleSimilarity,
  titleWords,
  parseTrackTags,
  duplicateAssignments,
  parseNumberTag,
  parseNumbersFromName
} from './audio-match'
import type { AudioFileInfo } from './types'
import type { Track } from './types'

const tracks: Track[] = [
  { title: 'Minglewood', track: 1, disc: 1 },
  { title: 'Loser', track: 2, disc: 1 },
  { title: 'El Paso', track: 3, disc: 1 },
  { title: 'Scarlet Begonias', track: 4, disc: 2 },
  { title: 'Fire on the Mountain', track: 5, disc: 2 },
  { title: 'One More Saturday Night', track: 6, disc: 2 }
]

const file = (name: string, extra: Partial<AudioFileInfo> = {}): AudioFileInfo => ({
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

describe('parseTrackTags', () => {
  it.each([
    ['3', undefined, { track: 3, disc: undefined }],
    ['3', '2', { track: 3, disc: 2 }],
    ['3/12', '1/2', { track: 3, disc: 1 }],
    ['101', undefined, { track: 1, disc: 1 }],
    ['112', undefined, { track: 12, disc: 1 }],
    ['302', undefined, { track: 2, disc: 3 }],
    ['1015', undefined, { track: 15, disc: 10 }],
    ['99', undefined, { track: 99, disc: undefined }],
    ['100', undefined, { track: 100, disc: undefined }],
    ['101', '1', { track: 101, disc: 1 }],
    [undefined, '2', { track: undefined, disc: 2 }],
    ['x', undefined, { track: undefined, disc: undefined }]
  ])('reads TRACKNUMBER=%j DISCNUMBER=%j', (track, disc, expected) => {
    expect(parseTrackTags(track, disc)).toEqual(expected)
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

describe('autoMatch with real-world tag numbering', () => {
  // gd73-02-21: tracks tagged 101…112, 201…208, 301…302 (disc × 100 + track),
  // setlist numbered 1…22 with Casey Jones closing set 2 and an encore.
  const setlist: Track[] = Array.from({ length: 22 }, (_, i) => ({
    title: `Song ${i + 1}`,
    track: i + 1,
    disc: i < 12 ? 1 : 2
  }))
  const discs: [number, number][] = [
    [1, 12],
    [2, 8],
    [3, 2]
  ]
  const names = discs.flatMap(([d, n]) => Array.from({ length: n }, (_, i) => ({ d, t: i + 1 })))

  it('pairs every file once combined disc/track tags are decoded', () => {
    const files = names.map(({ d, t }) => ({
      name: `gd73-02-21d${d}t${String(t).padStart(2, '0')}.flac`,
      ...((tags) => ({ trackNumber: tags.track, discNumber: tags.disc }))(
        parseTrackTags(String(d * 100 + t), undefined)
      ),
      numberSource: 'tag' as const
    }))
    const { assignment, source } = autoMatchWithSource(files, setlist)
    expect(source).toBe('files')
    expect(Object.values(assignment)).toEqual(setlist.map((t) => t.track))
  })

  it('falls back to file names when the tag numbers don’t line up with the setlist', () => {
    const files = names.map(({ d, t }) => ({
      name: `gd73-02-21d${d}t${String(t).padStart(2, '0')}.flac`,
      trackNumber: d * 1000 + t, // some numbering scheme that doesn't decode
      numberSource: 'tag' as const
    }))
    const { assignment, source } = autoMatchWithSource(files, setlist)
    expect(source).toBe('names')
    expect(Object.values(assignment)).toEqual(setlist.map((t) => t.track))
  })

  it('keeps the files’ own numbers when they pair at least as many files', () => {
    const files = [
      { name: '05.flac', trackNumber: 1 },
      { name: '06.flac', trackNumber: 2 }
    ]
    expect(autoMatchWithSource(files, setlist)).toEqual({
      assignment: { '05.flac': 1, '06.flac': 2 },
      source: 'files'
    })
  })

  it('autoMatch returns the same pairing as autoMatchWithSource', () => {
    const files = [{ name: 'd1t01.flac', trackNumber: 9001 }]
    expect(autoMatch(files, setlist)).toEqual(autoMatchWithSource(files, setlist).assignment)
  })
})

// ---------------------------------------------------------------------------
// Matching by existing titles
// ---------------------------------------------------------------------------

describe('titleWords', () => {
  it('lower-cases, drops punctuation, apostrophes, accents and filler words', () => {
    expect(titleWords('The Music Never Stopped')).toEqual(['music', 'never', 'stopped'])
    expect(titleWords("Truckin' >")).toEqual(['truckin'])
    expect(titleWords('Brown-Eyed Women')).toEqual(['brown', 'eyed', 'women'])
    expect(titleWords('Señor (Tales of Yankee Power)')).toEqual([
      'senor',
      'tales',
      'yankee',
      'power'
    ])
    expect(titleWords('It’s All Over Now, Baby Blue')).toEqual([
      'its',
      'all',
      'over',
      'now',
      'baby',
      'blue'
    ])
  })

  it('removes repeated words and handles missing titles', () => {
    expect(titleWords('Jam Jam')).toEqual(['jam'])
    expect(titleWords(undefined)).toEqual([])
    expect(titleWords('  ')).toEqual([])
  })
})

describe('titleSimilarity', () => {
  it.each([
    ['Feel Like a Stranger', 'Feel Like a Stranger', 1],
    ['Brown EYed WOmen', 'Brown-Eyed Women', 1],
    ['Me And My Unclde', 'Me and My Uncle', 1],
    ["You Ain't Woman Enough", "You Ain't Woman Enough (to Take My Man)", 1],
    ['The Other One', "That's It for the Other One", 1],
    ['China Cat SunFlower', 'China Cat Sunflower', 1],
    ['Cryptical Envelopment', "That's It for the Other One", 0],
    ['tuning', 'Feel Like a Stranger', 0],
    ['The Other One', 'One More Saturday Night', 0.5],
    ['Lose', 'Loser', 0],
    ['', 'Loser', 0],
    [undefined, 'Loser', 0]
  ])('%j vs %j → %d', (a, b, expected) => {
    expect(titleSimilarity(a, b)).toBe(expected)
  })

  it('treats a one-word overlap with a longer title as below the threshold', () => {
    expect(titleSimilarity('The Other One', 'One More Saturday Night')).toBeLessThan(
      TITLE_MATCH_THRESHOLD
    )
  })

  it('tolerates one typo only in words of five or more letters', () => {
    expect(titleSimilarity('Sugaree', 'Sugarree')).toBe(1) // insertion
    expect(titleSimilarity('Stella Bleu', 'Stella Blue')).toBe(0.5) // "bleu" too short to forgive
    expect(titleSimilarity('Cassidy', 'Casidy')).toBe(1) // deletion
    expect(titleSimilarity('Jack Strew', 'Jack Straw')).toBe(1) // five letters: one typo allowed
    expect(titleSimilarity('Jack Strewn', 'Jack Straw')).toBe(0.5) // two edits
    expect(titleSimilarity('Lazy Lightnung', 'Lazy Lightning')).toBe(1) // substitution
    expect(titleSimilarity('Lightning', 'Litening')).toBe(0) // two edits
  })
})

describe('autoMatch using existing titles', () => {
  const song = (title: string, track: number): Track => ({ title, track, disc: 1 })
  const file = (name: string, title?: string, trackNumber?: number): AudioFileInfo => ({
    name,
    title,
    trackNumber
  })

  // gd85-09-03: a tuning track first, and "That's It for the Other One"
  // split into three files.
  const setlist = [
    'Feel Like a Stranger',
    'They Love Each Other',
    "Don't Ease Me In",
    "That's It for the Other One",
    'Eyes of the World',
    "Don't Need Love"
  ].map((t, i) => song(t, i + 1))
  const tape = [
    file('d1t01.flac', 'tuning', 1),
    file('d1t02.flac', 'Feel Like a Stranger', 2),
    file('d1t03.flac', 'They Love Each Other', 3),
    file('d1t04.flac', "Don't Ease Me In", 4),
    file('d2t01.flac', 'Cryptical Envelopment', 5),
    file('d2t02.flac', 'The Other One', 6),
    file('d2t03.flac', 'Cryptical Envelopment', 7),
    file('d2t04.flac', 'Eyes of the World', 8),
    file('d2t05.flac', "Don't Need Love", 9)
  ]

  it('places tuning tracks and split songs, leaving the extra files for the user', () => {
    expect(autoMatchWithSource(tape, setlist)).toEqual({
      source: 'titles',
      assignment: {
        'd1t01.flac': null,
        'd1t02.flac': 1,
        'd1t03.flac': 2,
        'd1t04.flac': 3,
        'd2t01.flac': null,
        'd2t02.flac': 4,
        'd2t03.flac': null,
        'd2t04.flac': 5,
        'd2t05.flac': 6
      }
    })
  })

  it('never pairs out of order, even when a title elsewhere matches', () => {
    const files = [
      file('1.flac', 'Eyes of the World'),
      file('2.flac', 'Feel Like a Stranger'),
      file('3.flac', 'They Love Each Other'),
      file('4.flac', "Don't Ease Me In"),
      file('5.flac', "Don't Need Love")
    ]
    const { assignment } = autoMatchWithSource(files, setlist)
    expect(assignment['1.flac']).toBeNull()
    const paired = files.map((f) => assignment[f.name]).filter((n) => n !== null)
    expect(paired).toEqual([...paired].sort((a, b) => a! - b!))
  })

  it('fills a gap between confident matches when files and songs line up one-to-one', () => {
    const files = [
      file('1.flac', 'Feel Like a Stranger'),
      file('2.flac', 'TLEO (mislabeled)'),
      file('3.flac', "Don't Ease Me In"),
      file('4.flac', 'The Other One')
    ]
    expect(autoMatch(files, setlist.slice(0, 4))).toEqual({
      '1.flac': 1,
      '2.flac': 2,
      '3.flac': 3,
      '4.flac': 4
    })
  })

  it('fills the gap before the first match and after the last', () => {
    const files = [
      file('1.flac', 'Track 1'),
      file('2.flac', 'They Love Each Other'),
      file('3.flac', "Don't Ease Me In"),
      file('4.flac', 'Track 4')
    ]
    expect(autoMatch(files, setlist.slice(0, 4))).toEqual({
      '1.flac': 1,
      '2.flac': 2,
      '3.flac': 3,
      '4.flac': 4
    })
  })

  it('doesn’t fill a gap with tuning, crowd or banter files', () => {
    const files = [
      file('1.flac', 'Feel Like a Stranger'),
      file('2.flac', 'crowd'),
      file('3.flac', "Don't Ease Me In")
    ]
    expect(autoMatch(files, setlist.slice(0, 3))['2.flac']).toBeNull()
  })

  it('doesn’t fill a gap when the counts differ', () => {
    const files = [
      file('1.flac', 'Feel Like a Stranger'),
      file('2.flac', 'Jam'),
      file('3.flac', 'More jam'),
      file('4.flac', "Don't Ease Me In")
    ]
    const a = autoMatch(files, setlist.slice(0, 3))
    expect([a['2.flac'], a['3.flac']]).toEqual([null, null])
  })

  it('ignores the titles of files that couldn’t be read', () => {
    const files = [
      { ...file('1.flac', 'Feel Like a Stranger'), error: 'Not a FLAC file' },
      file('2.flac', 'They Love Each Other'),
      file('3.flac', "Don't Ease Me In")
    ]
    expect(autoMatch(files, setlist.slice(0, 3))).toEqual({
      '1.flac': null,
      '2.flac': 2,
      '3.flac': 3
    })
  })

  it('uses track numbers when titles place fewer than half the songs', () => {
    const files = setlist.map((t, i) =>
      file(`${i + 1}.flac`, i === 0 ? 'Feel Like a Stranger' : `Track ${i + 1}`, i + 1)
    )
    const { source, assignment } = autoMatchWithSource(files, setlist)
    expect(source).toBe('files')
    expect(Object.values(assignment)).toEqual([1, 2, 3, 4, 5, 6])
  })

  it('uses track numbers when there are no titles at all', () => {
    const files = setlist.map((t, i) => file(`${i + 1}.flac`, undefined, i + 1))
    expect(autoMatchWithSource(files, setlist).source).toBe('files')
  })

  it('handles an empty setlist', () => {
    expect(autoMatchWithSource([file('1.flac', 'x', 1)], [])).toEqual({
      source: 'files',
      assignment: { '1.flac': null }
    })
  })
})
