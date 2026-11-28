import { describe, expect, it } from 'vitest'
import { noun, plural } from './text'

describe('noun', () => {
  it.each([
    [0, 'shows'],
    [1, 'show'],
    [2, 'shows']
  ])('%d → %s', (n, expected) => {
    expect(noun(n, 'show')).toBe(expected)
  })

  it('uses an irregular plural when given', () => {
    expect(noun(2, 'match', 'matches')).toBe('matches')
    expect(noun(1, 'match', 'matches')).toBe('match')
  })
})

describe('plural', () => {
  it('writes the count with the right form', () => {
    expect(plural(1, 'file')).toBe('1 file')
    expect(plural(3, 'file')).toBe('3 files')
    expect(plural(2, 'match', 'matches')).toBe('2 matches')
  })
})
