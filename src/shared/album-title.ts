// The album title format, "yyyy-mm-dd Venue - City, State".

import type { ShowInfo } from './types'

/**
 * Builds the album title "yyyy-mm-dd Venue - City, State" and lists anything
 * that stops it fitting that format cleanly, so the user can be asked instead.
 *
 * @param show - The show's date, venue, city, state and country.
 * @returns A best-effort title (the country stands in for a missing state) and the issues found: a bad date, unknown venue, " - " in the venue, no city, or no state. No issues means the title can be used as is.
 */
export function buildAlbumTitle(show: ShowInfo): { title: string; issues: string[] } {
  const issues: string[] = []
  if (!/^\d{4}-\d{2}-\d{2}$/.test(show.date))
    issues.push(`The show date "${show.date}" isn't a valid date.`)

  const venue = show.venue.trim()
  if (!venue || /^unknown venue$/i.test(venue)) issues.push('setlist.fm doesn’t know the venue.')
  else if (venue.includes(' - '))
    issues.push('The venue name contains " - ", which makes the title ambiguous.')

  const city = show.city.trim()
  if (!city) issues.push('setlist.fm doesn’t list a city.')

  const state = show.state?.trim()
  if (!state) {
    issues.push(
      show.country
        ? `There’s no state for this venue (country: ${show.country}).`
        : 'There’s no state for this venue.'
    )
  }

  // Best-effort suggestion: fall back to the country when there's no state.
  const place = [city, state || show.country].filter(Boolean).join(', ')
  const title = `${show.date} ${venue || 'Unknown Venue'}${place ? ` - ${place}` : ''}`
  return { title, issues }
}
