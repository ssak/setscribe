import { describe, expect, it } from 'vitest'
import {
  DEFAULT_NAME_PATTERN,
  fileNameFor,
  isSafeFileName,
  parsePattern,
  safeName,
  type PatternPart
} from './file-names'

/**
 * Parses a pattern that must be valid.
 *
 * @param pattern - The pattern.
 * @returns Its parts.
 */
function parts(pattern: string): PatternPart[] {
  const parsed = parsePattern(pattern)
  if (!parsed.ok) throw new Error(parsed.message)
  return parsed.parts
}

const tags = { TRACKNUMBER: '1', ARTIST: 'Grateful Dead', TITLE: 'Minglewood', DATE: '1977-05-08' }

describe('parsePattern', () => {
  it('splits text and fields; names ignore case and extra spaces', () => {
    expect(parts('<Track  Number> - <artist>')).toEqual([
      { key: 'TRACKNUMBER' },
      ' - ',
      { key: 'ARTIST' }
    ])
  })

  it.each([
    ['<genre> <artist>', '“<genre>” isn’t a field'],
    ['<artist> > <track name>', 'between < and >'],
    ['<artist', 'between < and >'],
    ['just text', 'at least one field'],
    ['', 'at least one field']
  ])('rejects %j', (pattern, message) => {
    const parsed = parsePattern(pattern)
    expect(parsed.ok).toBe(false)
    expect(!parsed.ok && parsed.message).toContain(message)
  })
})

describe('safeName', () => {
  it.each([
    ['Help on the Way: Slipknot!', 'Help on the Way - Slipknot!'],
    ['Scarlet/Fire\\Jam', 'Scarlet-Fire-Jam'],
    ['He said "hi"', "He said 'hi'"],
    ['What? <Jam> | *', 'What Jam'],
    ['  lots   of\tspace ', 'lots of space'],
    ['Ends with dots...', 'Ends with dots'],
    ['tab\u0001bell', 'tabbell']
  ])('%j → %j', (text, safe) => {
    expect(safeName(text)).toBe(safe)
  })
})

describe('fileNameFor', () => {
  it('fills in the default pattern, pads the track number and keeps the extension', () => {
    expect(fileNameFor(parts(DEFAULT_NAME_PATTERN), tags, 'gd77d1t01.flac')).toBe(
      '01 Grateful Dead Minglewood.flac'
    )
  })

  it('leaves longer track numbers alone, and handles missing values and no extension', () => {
    expect(
      fileNameFor(
        parts('<track number>. <disc> <track name>'),
        { TRACKNUMBER: '12', TITLE: 'X' },
        'a'
      )
    ).toBe('12. X')
  })

  it('makes the values safe', () => {
    expect(fileNameFor(parts('<track name>'), { TITLE: 'Drums > Space' }, 'a.mp3')).toBe(
      'Drums Space.mp3'
    )
  })

  it('gives nothing when the name would be empty', () => {
    expect(fileNameFor(parts('<track name>'), { TITLE: ' ?? ' }, 'a.flac')).toBeUndefined()
  })

  it('avoids names Windows reserves, and shortens very long ones', () => {
    expect(fileNameFor(parts('<track name>'), { TITLE: 'Con' }, 'a.flac')).toBe('Con_.flac')
    const long = fileNameFor(parts('<track name>'), { TITLE: 'x'.repeat(400) }, 'a.flac')!
    expect(long).toBe(`${'x'.repeat(180)}.flac`)
  })
})

describe('isSafeFileName', () => {
  it.each(['01 Grateful Dead Minglewood.flac', 'Con_.flac', 'a'])('accepts %j', (name) => {
    expect(isSafeFileName(name)).toBe(true)
  })

  it.each([
    '',
    '.hidden.flac',
    '../a.flac',
    'sub/a.flac',
    'a\\b.flac',
    'a:b.flac',
    'a?.flac',
    'trailing.',
    'trailing ',
    ' leading.flac',
    'nul.flac',
    'COM1',
    `${'x'.repeat(256)}`
  ])('rejects %j', (name) => {
    expect(isSafeFileName(name)).toBe(false)
  })
})
