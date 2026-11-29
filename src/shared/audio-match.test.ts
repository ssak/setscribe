import { describe, expect, it } from 'vitest'
import {
  TITLE_MATCH_THRESHOLD,
  alignByTitles,
  isMeaningfulTitle,
  isNotASongTitle,
  titleSimilarity,
  titleWords,
  parseTrackTags,
  parseNumberTag,
  parseNumbersFromName
} from './audio-match'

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

describe('isNotASongTitle', () => {
  it.each(['tuning', 'Tuning', ' crowd noise', 'Set Break', 'banter 2', 'Stage announcements'])(
    'recognises %s',
    (t) => {
      expect(isNotASongTitle(t)).toBe(true)
    }
  )

  it.each(['Truckin’', 'Uncle John’s Band', 'Space', undefined, ''])('rejects %s', (t) => {
    expect(isNotASongTitle(t)).toBe(false)
  })
})

describe('isMeaningfulTitle', () => {
  it.each(['Track 01', 'track 3', '03', 'Untitled', '  ', '', undefined, '!!'])(
    'treats %s as a placeholder',
    (t) => {
      expect(isMeaningfulTitle(t)).toBe(false)
    }
  )

  it.each(['Cryptical Envelopment', 'Tuning', 'Space'])('treats %s as a real title', (t) => {
    expect(isMeaningfulTitle(t)).toBe(true)
  })
})

describe('alignByTitles', () => {
  const songs = ['Feel Like a Stranger', 'Dire Wolf', 'That’s It for the Other One', 'Drums']

  it('matches files to songs in order, skipping files that match nothing', () => {
    expect(
      alignByTitles(
        ['tuning', 'Feel Like A Stranger', 'Dire wolf', 'Cryptical', 'The Other One', 'Drums'],
        songs
      )
    ).toEqual([
      [1, 0],
      [2, 1],
      [4, 2],
      [5, 3]
    ])
  })

  it('never pairs out of order', () => {
    expect(alignByTitles(['Drums', 'Feel Like a Stranger'], songs)).toHaveLength(1)
  })

  it('ignores files without titles, and copes with empty lists', () => {
    expect(alignByTitles([undefined, undefined], songs)).toEqual([])
    expect(alignByTitles([], songs)).toEqual([])
    expect(alignByTitles(['Drums'], [])).toEqual([])
  })
})
