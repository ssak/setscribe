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

  const yearOnly = /^(\d{4})$/.exec(text)
  if (yearOnly) return { kind: 'year', year: Number(yearOnly[1]) }

  const yearMonth = /^(\d{4})-(\d{1,2})$/.exec(text)
  if (yearMonth) {
    const month = Number(yearMonth[2])
    return month >= 1 && month <= 12 ? { kind: 'month', year: Number(yearMonth[1]), month } : null
  }

  const fullDate = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(text)
  if (fullDate) {
    const [, year, month, day] = fullDate
    const iso = dateFromParts(year, Number(month), Number(day))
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
  const match = /^(\d{2})-(\d{2})-(\d{4})$/.exec(eventDate.trim())
  if (!match) return null
  const [, day, month, year] = match
  // Date.UTC rolls an impossible day over (31 April → 1 May), so a changed
  // month or day means the date doesn't exist.
  const parsed = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)))
  if (parsed.getUTCMonth() !== Number(month) - 1 || parsed.getUTCDate() !== Number(day)) return null
  return `${year}-${month}-${day}`
}

/**
 * Turns a two-digit year into four: up to this year's two digits means 20xx,
 * otherwise 19xx ("85" → 1985, "07" → 2007).
 *
 * @param twoDigitYear - Two digits.
 * @param currentYear - The current year (for tests).
 * @returns The four-digit year.
 */
export function fullYear(twoDigitYear: string, currentYear = new Date().getFullYear()): number {
  const yearInCentury = Number(twoDigitYear)
  return yearInCentury <= currentYear % 100 ? 2000 + yearInCentury : 1900 + yearInCentury
}

/**
 * Makes a yyyy-mm-dd date from its parts, if they make a real date. Used for
 * dates found in folder names and setlist text files.
 *
 * @param year - Four digits, or two (see fullYear).
 * @param month - 1–12.
 * @param day - 1–31.
 * @param currentYear - The current year (for tests).
 * @returns The date, or undefined if the parts don't make a real date.
 */
export function dateFromParts(
  year: string,
  month: number,
  day: number,
  currentYear?: number
): string | undefined {
  const fourDigitYear = year.length === 2 ? String(fullYear(year, currentYear)) : year
  const twoDigits = (value: number): string => String(value).padStart(2, '0')
  return toIsoDate(`${twoDigits(day)}-${twoDigits(month)}-${fourDigitYear}`) ?? undefined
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
