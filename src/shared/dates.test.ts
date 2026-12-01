import { describe, expect, it } from 'vitest'
import { bestDate, dateFromParts, fullYear, parseDateQuery, toIsoDate } from './dates'

describe('toIsoDate', () => {
  it('converts dd-MM-yyyy to yyyy-mm-dd', () => {
    expect(toIsoDate('08-05-1977')).toBe('1977-05-08')
  })

  it('ignores surrounding whitespace', () => {
    expect(toIsoDate('  31-12-1978 ')).toBe('1978-12-31')
  })

  it('accepts leap days only in leap years', () => {
    expect(toIsoDate('29-02-1980')).toBe('1980-02-29')
    expect(toIsoDate('29-02-1981')).toBeNull()
  })

  it.each(['31-02-1978', '00-05-1977', '08-13-1977', '00-00-1977'])(
    'rejects the impossible date %s',
    (value) => {
      expect(toIsoDate(value)).toBeNull()
    }
  )

  it.each(['1977-05-08', '8-5-1977', '08/05/1977', '', 'May 8 1977'])(
    'rejects the wrongly formatted value %j',
    (value) => {
      expect(toIsoDate(value)).toBeNull()
    }
  )
})

describe('bestDate', () => {
  it('returns the full ISO date when it can be read', () => {
    expect(bestDate('08-05-1977')).toBe('1977-05-08')
  })

  it('falls back to just the year', () => {
    expect(bestDate('00-00-1977')).toBe('1977')
    expect(bestDate('31-02-1978')).toBe('1978')
  })

  it('returns the raw value when not even a year can be found', () => {
    expect(bestDate('unknown')).toBe('unknown')
  })
})

describe('parseDateQuery', () => {
  it.each([
    ['', { kind: 'any' }],
    ['   ', { kind: 'any' }],
    ['1977', { kind: 'year', year: 1977 }],
    ['1977-05', { kind: 'month', year: 1977, month: 5 }],
    ['1977-5', { kind: 'month', year: 1977, month: 5 }],
    ['1977-12', { kind: 'month', year: 1977, month: 12 }],
    ['1977-05-08', { kind: 'day', date: '1977-05-08' }],
    [' 1977-5-8 ', { kind: 'day', date: '1977-05-08' }],
    ['1980-02-29', { kind: 'day', date: '1980-02-29' }]
  ])('reads %j', (text, expected) => {
    expect(parseDateQuery(text)).toEqual(expected)
  })

  it.each([
    '77',
    '77-5',
    '1977-13',
    '1977-00',
    '1977-02-30',
    '1981-02-29',
    '05/08/1977',
    '08-05-1977',
    'May 1977',
    '1977-05-08x'
  ])('rejects %j', (text) => {
    expect(parseDateQuery(text)).toBeNull()
  })
})

describe('fullYear', () => {
  it('reads up to this year’s two digits as 20xx, and the rest as 19xx', () => {
    expect(fullYear('85', 2026)).toBe(1985)
    expect(fullYear('26', 2026)).toBe(2026)
    expect(fullYear('27', 2026)).toBe(1927)
    expect(fullYear('07', 2026)).toBe(2007)
  })
})

describe('dateFromParts', () => {
  it('makes yyyy-mm-dd from four- or two-digit years, padding month and day', () => {
    expect(dateFromParts('1977', 5, 8)).toBe('1977-05-08')
    expect(dateFromParts('85', 9, 3, 2026)).toBe('1985-09-03')
    expect(dateFromParts('07', 12, 31, 2026)).toBe('2007-12-31')
  })

  it('rejects parts that aren’t a real date', () => {
    expect(dateFromParts('1977', 2, 30)).toBeUndefined()
    expect(dateFromParts('1977', 13, 1)).toBeUndefined()
    expect(dateFromParts('1977', 0, 1)).toBeUndefined()
  })
})
