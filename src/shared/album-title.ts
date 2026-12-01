// The album title format, "yyyy-mm-dd Venue - City, State".

import type { ShowInfo } from './types'

/**
 * Builds the album title "yyyy-mm-dd Venue - City, State" and lists anything
 * that stops it fitting that format cleanly, so the user can be asked instead.
 *
 * @param show - The show's date, venue, city, state and country.
 * @param source - Where the details came from, for the issues (e.g. "The text file").
 * @returns A best-effort title (the country stands in for a missing state) and the issues found: a bad date, unknown venue, " - " in the venue, no city, or no state. No issues means the title can be used as is.
 */
export function buildAlbumTitle(
  show: ShowInfo,
  source = 'setlist.fm'
): { title: string; issues: string[] } {
  const issues: string[] = []
  if (!/^\d{4}-\d{2}-\d{2}$/.test(show.date))
    issues.push(`The show date "${show.date}" isn't a valid date.`)

  const venue = show.venue.trim()
  if (!venue || /^unknown venue$/i.test(venue)) issues.push(`${source} doesn’t know the venue.`)
  else if (venue.includes(' - '))
    issues.push('The venue name contains " - ", which makes the title ambiguous.')

  const city = show.city.trim()
  if (!city) issues.push(`${source} doesn’t list a city.`)

  const state = show.state?.trim()
  if (!state) {
    issues.push(
      show.country
        ? `There’s no state for this venue (country: ${show.country}).`
        : 'There’s no state for this venue.'
    )
  }

  // Best-effort suggestion: fall back to the country when there's no state.
  const place = describePlace(show)
  const title = `${show.date} ${venue || 'Unknown Venue'}${place ? ` - ${place}` : ''}`
  return { title, issues }
}

/**
 * Describes where a show was: its city and state, or its country when there's
 * no state.
 *
 * @param show - The show's city, and state or country.
 * @returns e.g. "Ithaca, NY" or "London, England"; empty if nothing is known.
 */
export function describePlace(show: Pick<ShowInfo, 'city' | 'state' | 'country'>): string {
  return [show.city.trim(), show.state?.trim() || show.country?.trim()].filter(Boolean).join(', ')
}
