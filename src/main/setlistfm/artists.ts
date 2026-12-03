// Finding bands with setlist.fm's artist search.

import { DEFAULT_BAND } from '../../shared/defaults'
import type { ArtistMatch, ArtistSearch } from '../../shared/types'
import type { Artists } from './api-types'
import type { SetlistClient } from './client'

/**
 * Normalises a band name for comparison.
 *
 * @param name - A band name.
 * @returns Lower-case, without a leading "The" or punctuation, single-spaced.
 */
export const normalizeName = (name: string): string =>
  name
    .toLowerCase()
    .replace(/^the\s+/, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()

/**
 * Finds bands matching what was typed, using setlist.fm's artist search by
 * relevance. A band is picked automatically (`exact`) only when exactly one
 * name matches (ignoring case, punctuation and a leading "The") and
 * setlist.fm ranks it first; otherwise the user chooses from `candidates`,
 * exact matches first. When page 1 has no exact match, page 2 is checked too.
 * The default band is recognised without a request.
 *
 * @param client - The setlist.fm client.
 * @param name - What the user typed.
 * @param page - Which page of results (1 for a new search; `nextPage` from a previous result for more).
 * @returns `exact` or `candidates`, and `nextPage` when setlist.fm has more matches.
 * @throws If the name is blank or no band matches.
 */
export async function findArtists(
  client: SetlistClient,
  name: string,
  page = 1
): Promise<ArtistSearch> {
  const query = name.trim()
  if (!query) throw new Error('Enter a band name.')
  if (page === 1 && normalizeName(query) === normalizeName(DEFAULT_BAND.name)) {
    return { exact: { mbid: DEFAULT_BAND.mbid, name: DEFAULT_BAND.name }, candidates: [] }
  }
  /**
   * Fetches one page of artist search results.
   *
   * @param pageNumber - Page number.
   * @returns The bands on that page and whether there are more pages.
   */
  const fetchPage = async (
    pageNumber: number
  ): Promise<{ found: ArtistMatch[]; more: boolean }> => {
    const result = await client.get<Artists>('/search/artists', {
      artistName: query,
      sort: 'relevance',
      p: pageNumber
    })
    const found = (result?.artist ?? []).map((artist) => ({
      mbid: artist.mbid,
      name: artist.name,
      ...(artist.disambiguation ? { disambiguation: artist.disambiguation } : {})
    }))
    const more = !!result && result.page * result.itemsPerPage < result.total
    return { found, more }
  }
  /**
   * Checks whether a band's name matches what was typed.
   *
   * @param artist - A band from the results.
   * @returns True if the normalised names are equal.
   */
  const isExact = (artist: ArtistMatch): boolean =>
    normalizeName(artist.name) === normalizeName(query)

  let { found, more } = await fetchPage(page)
  let nextPage = page + 1
  // setlist.fm's relevance order can push the obvious band down ("the band"
  // finds The Band on page 2), so look one page further for an exact name.
  if (page === 1 && more && !found.some(isExact)) {
    const second = await fetchPage(2)
    found = [...found, ...second.found]
    more = second.more
    nextPage = 3
  }
  if (page === 1 && found.length === 0) {
    throw new Error(`No band found on setlist.fm matching "${query}".`)
  }
  const exact = found.filter(isExact)
  // Only take an exact name match on trust when setlist.fm also ranks it
  // first: "grateful" exactly matches a tribute band called "Grateful", but
  // the user is far more likely to want something else from the list.
  if (page === 1 && exact.length === 1 && found[0] === exact[0]) {
    return { exact: exact[0], candidates: [] }
  }
  return {
    candidates: [...exact, ...found.filter((artist) => !exact.includes(artist))],
    ...(more ? { nextPage } : {})
  }
}
