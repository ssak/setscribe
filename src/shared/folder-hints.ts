// Guessing which show a folder holds, to fill in the show search: the
// band from the files' artist tags or the folder name, and the date from the
// files' date tags or the folder name (e.g. "gd85-09-03.sbd.miller…"), and
// the recording's etree id (shnid) from the folder's or its text files' names.

import { dateFromParts, parseDateQuery } from './dates'
import type { AudioFileInfo } from './types'

/** Where a hint came from, for telling the user. */
export type HintSource = 'tags' | 'folder name'

/** What a folder suggests searching for. */
export interface ShowHints {
  band?: { value: string; from: HintSource }
  /** yyyy-mm-dd, yyyy-mm or yyyy, as typed in the date box. */
  date?: { value: string; from: HintSource }
  /** The recording's id on etreedb.org. */
  shnid?: { value: number; from: 'folder name' | 'text file' }
}

/**
 * Taper abbreviations seen at the start of folder names (as on etree.org).
 * Only bands whose abbreviation is unambiguous are listed.
 */
export const BAND_ABBREVIATIONS: Readonly<Record<string, string>> = {
  gd: 'Grateful Dead',
  jgb: 'Jerry Garcia Band',
  jg: 'Jerry Garcia',
  ph: 'Phish',
  abb: 'The Allman Brothers Band',
  wsp: 'Widespread Panic',
  dmb: 'Dave Matthews Band',
  sci: 'The String Cheese Incident',
  lf: 'Little Feat',
  rd: 'RatDog',
  phil: 'Phil Lesh & Friends',
  nrps: 'New Riders of the Purple Sage',
  dso: 'Dark Star Orchestra'
}

/**
 * Finds a date in a folder name: yyyy-mm-dd or yy-mm-dd, separated by "-",
 * "." or "_", and not part of a longer number ("gd85-09-03.sbd…",
 * "Grateful Dead 1985.09.03").
 *
 * @param name - The folder's name (not its path).
 * @param currentYear - The current year (for tests).
 * @returns The date as yyyy-mm-dd, or undefined if there's no real date in it.
 */
export function dateFromFolderName(name: string, currentYear?: number): string | undefined {
  const datePattern = /(?<!\d)(\d{4}|\d{2})[-._](\d{1,2})[-._](\d{1,2})(?!\d)/g
  for (const [, year, month, day] of name.matchAll(datePattern)) {
    const date = dateFromParts(year, Number(month), Number(day), currentYear)
    if (date) return date
  }
  return undefined
}

/**
 * Finds an etree shnid in a name: a part of 3 to 7 digits standing alone
 * between dots after the date ("ph1990-06-05.2453.txt",
 * "gd1977-11-06.139055.SBD.Miller.flac16").
 *
 * @param name - A folder or file name.
 * @returns The shnid, or undefined if the name has none.
 */
export function shnidFromName(name: string): number | undefined {
  const date = /(?<!\d)(?:\d{4}|\d{2})[-._]\d{1,2}[-._]\d{1,2}(?!\d)/.exec(name)
  if (!date) return undefined
  const afterDate = name.slice(date.index + date[0].length)
  const shnid = /(?:^|\.)(\d{3,7})(?=\.|$)/.exec(afterDate)
  return shnid ? Number(shnid[1]) : undefined
}

/**
 * Finds the shnid a folder names: in its own name, else in its text files' names.
 *
 * @param folderName - The folder's name (not its path).
 * @param textNames - The names of its text files.
 * @returns The shnid and where it came from, or undefined.
 */
export function shnidHint(folderName: string, textNames: string[] = []): ShowHints['shnid'] {
  const fromFolderName = shnidFromName(folderName)
  if (fromFolderName !== undefined) return { value: fromFolderName, from: 'folder name' }
  for (const name of textNames) {
    const value = shnidFromName(name)
    if (value !== undefined) return { value, from: 'text file' }
  }
  return undefined
}

/**
 * Finds a band in a folder name: a written-out name before the date
 * ("Grateful Dead - 1985-09-03") or a known taper abbreviation ("gd85-09-03").
 *
 * @param name - The folder's name (not its path).
 * @returns The band's name, or undefined if the name doesn't give one.
 */
export function bandFromFolderName(name: string): string | undefined {
  const beforeDate = /^(.*?)(?:\d{4}|\d{2})[-._]\d{1,2}[-._]\d{1,2}(?!\d)/.exec(name)?.[1]
  if (beforeDate === undefined) return undefined
  const words = beforeDate.replace(/[-_.]+/g, ' ').trim()
  const abbreviatedBand = BAND_ABBREVIATIONS[words.toLowerCase()]
  if (abbreviatedBand) return abbreviatedBand
  // A written-out name has a space or is long enough (over 5 letters) not to
  // be an unknown abbreviation.
  return /\s/.test(words) || words.length > 5 ? words : undefined
}

/**
 * Finds the value most files agree on for a tag.
 *
 * @param files - The folder's files.
 * @param keys - Tags to look in, in order of preference (e.g. ARTIST, then ALBUMARTIST).
 * @returns The most common non-empty value (the first seen wins a tie), or undefined.
 */
export function commonTag(files: AudioFileInfo[], keys: string[]): string | undefined {
  for (const key of keys) {
    const filesPerValue = new Map<string, number>()
    for (const file of files) {
      const value = file.tags?.[key]?.[0]?.trim()
      if (value) filesPerValue.set(value, (filesPerValue.get(value) ?? 0) + 1)
    }
    let mostCommon: string | undefined
    let mostCommonCount = 0
    for (const [value, count] of filesPerValue) {
      if (count > mostCommonCount) {
        mostCommon = value
        mostCommonCount = count
      }
    }
    if (mostCommon) return mostCommon
  }
  return undefined
}

/**
 * Reads a DATE tag as something the date box accepts.
 *
 * @param value - The tag's value, e.g. "1985-09-03", "1985/09/03", "1985-09" or "1985".
 * @returns yyyy-mm-dd, yyyy-mm or yyyy, or undefined if it isn't a date.
 */
export function dateFromTag(value: string | undefined): string | undefined {
  const text = value?.trim().replace(/[/.]/g, '-').slice(0, 10) ?? ''
  const query = parseDateQuery(text)
  if (!query || query.kind === 'any') return undefined
  if (query.kind === 'day') return query.date
  if (query.kind === 'month') return `${query.year}-${String(query.month).padStart(2, '0')}`
  return String(query.year)
}

/**
 * Suggests what to search for, from a folder's name and its files' tags. The
 * files' tags win for the band; for the date, the more specific of the tags
 * and the folder name wins (tags on a tie). The shnid isn't looked for here
 * (see {@link shnidHint}).
 *
 * @param folderName - The folder's name (not its path).
 * @param files - Its files.
 * @param currentYear - The current year (for tests).
 * @returns The band and date to search for, where they can be told.
 */
export function showHints(
  folderName: string,
  files: AudioFileInfo[],
  currentYear?: number
): ShowHints {
  const hints: ShowHints = {}
  const tagBand = commonTag(files, ['ARTIST', 'ALBUMARTIST'])
  const nameBand = bandFromFolderName(folderName)
  if (tagBand) hints.band = { value: tagBand, from: 'tags' }
  else if (nameBand) hints.band = { value: nameBand, from: 'folder name' }

  const tagDate = dateFromTag(commonTag(files, ['DATE']))
  const nameDate = dateFromFolderName(folderName, currentYear)
  if (tagDate && (!nameDate || tagDate.length >= nameDate.length)) {
    hints.date = { value: tagDate, from: 'tags' }
  } else if (nameDate) hints.date = { value: nameDate, from: 'folder name' }
  return hints
}

/**
 * Says where the suggested search came from, for a note above the search.
 *
 * @param hints - What the folder suggested.
 * @returns e.g. "Filled in from your folder: the band from its files’ tags, the date from its name.", or null if it suggested nothing.
 *   A shnid is mentioned too ("the shnid from its name", "the shnid from a text file’s name").
 */
export function describeHints(hints: ShowHints): string | null {
  /**
   * Describes one hint's source.
   *
   * @param what - "band", "date" or "shnid".
   * @param from - Where it came from.
   * @returns e.g. "the band from its files’ tags".
   */
  const describeOne = (what: string, from: HintSource): string =>
    `the ${what} from ${from === 'tags' ? 'its files’ tags' : 'its name'}`
  const descriptions = [
    hints.band && describeOne('band', hints.band.from),
    hints.date && describeOne('date', hints.date.from),
    hints.shnid &&
      (hints.shnid.from === 'text file'
        ? 'the shnid from a text file’s name'
        : describeOne('shnid', 'folder name'))
  ].filter(Boolean)
  return descriptions.length > 0 ? `Filled in from your folder: ${descriptions.join(', ')}.` : null
}
