// Everything fetched is kept for the session, so browsing back and forth and
// opening a listed show cost no extra requests.

import type { Setlist, Setlists } from './api-types'

/** The setlists and pages of shows fetched from setlist.fm this session. */
export class SetlistCache {
  /** Every setlist seen, by setlist.fm's id. */
  private readonly byId = new Map<string, Setlist>()
  /** `${mbid}|${year}` → page number → page. */
  private readonly yearPages = new Map<string, Map<number, Setlists>>()

  /**
   * Remembers every setlist on a page by id.
   *
   * @param page - A page of setlists, or null.
   * @returns The same page, for chaining.
   */
  remember(page: Setlists | null): Setlists | null {
    for (const setlist of page?.setlist ?? []) this.byId.set(setlist.id, setlist)
    return page
  }

  /**
   * Looks up a setlist seen before.
   *
   * @param id - setlist.fm's setlist id.
   * @returns The setlist, or undefined if it hasn't been seen.
   */
  setlist(id: string): Setlist | undefined {
    return this.byId.get(id)
  }

  /**
   * Remembers a single setlist.
   *
   * @param setlist - The setlist.
   */
  rememberSetlist(setlist: Setlist): void {
    this.byId.set(setlist.id, setlist)
  }

  /**
   * Looks up a cached page of a band's shows in a year.
   *
   * @param mbid - The band's MusicBrainz id.
   * @param year - The year.
   * @param page - Page number.
   * @returns The page, or undefined if it isn't cached.
   */
  yearPage(mbid: string, year: number, page: number): Setlists | undefined {
    return this.yearPages.get(`${mbid}|${year}`)?.get(page)
  }

  /**
   * Caches a page of a band's shows in a year (and its setlists by id).
   *
   * @param mbid - The band's MusicBrainz id.
   * @param year - The year.
   * @param page - Page number.
   * @param data - The page.
   */
  setYearPage(mbid: string, year: number, page: number, data: Setlists): void {
    const key = `${mbid}|${year}`
    const pages = this.yearPages.get(key) ?? new Map<number, Setlists>()
    pages.set(page, data)
    this.yearPages.set(key, pages)
    this.remember(data)
  }
}
