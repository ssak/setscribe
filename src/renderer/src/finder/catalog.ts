// Where shows are looked up: etreedb.org or setlist.fm, behind one set of
// calls, so the finder works the same way with either.

import type {
  ArtistSearch,
  LookupResult,
  ShowQuery,
  ShowSource,
  ShowSummary,
  YearRange
} from '../../../shared/types'

/** What the search runs on: one source, or both. */
export type SearchChoice = ShowSource | 'both'

export const SOURCE_NAMES: Readonly<Record<ShowSource, string>> = {
  etree: 'etree',
  setlistfm: 'setlist.fm'
}

/** The questions the finder asks a source. */
export interface Catalog {
  findArtists: (name: string, page?: number) => Promise<ArtistSearch>
  yearRange: (id: string) => Promise<YearRange | null>
  countYear: (id: string, year: number) => Promise<number>
  shows: (id: string, query: ShowQuery) => Promise<ShowSummary[]>
  open: (id: string, artist: string) => Promise<LookupResult>
}

/**
 * Says where a band or show was found.
 *
 * @param item - A band or show.
 * @returns Its source (setlist.fm when it doesn't say).
 */
export function sourceOf(item: { source?: ShowSource }): ShowSource {
  return item.source ?? 'setlistfm'
}

/**
 * The calls for one source.
 *
 * @param source - etree or setlist.fm.
 * @returns Its catalog.
 */
export function catalog(source: ShowSource): Catalog {
  return source === 'etree' ? window.api.etree : window.api.setlist
}

/**
 * The sources a search runs on.
 *
 * @param choice - What the user chose.
 * @param hasKey - Whether there's a setlist.fm API key.
 * @returns The sources: "both" means etree alone without a key.
 */
export function sourcesFor(choice: SearchChoice, hasKey: boolean): ShowSource[] {
  if (choice !== 'both') return [choice]
  return hasKey ? ['etree', 'setlistfm'] : ['etree']
}
