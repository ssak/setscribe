// Dates: setlist.fm's dd-MM-yyyy, the app's yyyy-mm-dd, and the date box.

import type { DateQuery } from './types'

/** The months' names, January first. */
export const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December'
] as const

/**
 * Reads the date box. Single-digit months and days are accepted ("1977-5-8").
 *
 * @param input - What the user typed: "", "1977", "1977-05" or "1977-05-08".
 * @returns `{ kind: 'any' }` for blank, a year, a year and month, or a full yyyy-mm-dd date; null if it's none of those or isn't a real date.
 */
export function parseDateQuery(input: string): DateQuery | null {
  const text = input.trim()
  if (text === '') return { kind: 'any' }
  let m = /^(\d{4})$/.exec(text)
  if (m) return { kind: 'year', year: Number(m[1]) }
  m = /^(\d{4})-(\d{1,2})$/.exec(text)
  if (m) {
    const month = Number(m[2])
    return month >= 1 && month <= 12 ? { kind: 'month', year: Number(m[1]), month } : null
  }
  m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(text)
  if (m) {
    const [y, mo, d] = [m[1], m[2].padStart(2, '0'), m[3].padStart(2, '0')]
    const iso = toIsoDate(`${d}-${mo}-${y}`)
    return iso ? { kind: 'day', date: iso } : null
  }
  return null
}

/**
 * Converts setlist.fm's date format.
 *
 * @param eventDate - "dd-MM-yyyy".
 * @returns "yyyy-mm-dd", or null if it isn't that format or isn't a real date.
 */
export function toIsoDate(eventDate: string): string | null {
  const m = /^(\d{2})-(\d{2})-(\d{4})$/.exec(eventDate.trim())
  if (!m) return null
  const [, d, mo, y] = m
  const check = new Date(Date.UTC(+y, +mo - 1, +d))
  if (check.getUTCMonth() !== +mo - 1 || check.getUTCDate() !== +d) return null
  return `${y}-${mo}-${d}`
}

/**
 * Gets the most detailed date that can be read from setlist.fm's value.
 *
 * @param eventDate - "dd-MM-yyyy" (sometimes with unknown parts, like "00-00-1977").
 * @returns "yyyy-mm-dd" if valid; otherwise the year if one can be found; otherwise the text unchanged.
 */
export function bestDate(eventDate: string): string {
  return toIsoDate(eventDate) ?? /\b(\d{4})\b/.exec(eventDate)?.[1] ?? eventDate
}
