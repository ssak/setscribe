// setlist.fm response shapes (only the fields this app uses).
// API docs: https://api.setlist.fm/docs/1.0/index.html

/** One song in a set. */
export interface Song {
  name: string
}

/** One set (or encore) of a setlist. */
export interface SetlistSet {
  name?: string
  /** Present (1, 2, …) only on encore sets. */
  encore?: number
  song: Song[]
}

/** One show's setlist. */
export interface Setlist {
  id: string
  /** dd-MM-yyyy, as returned by setlist.fm. */
  eventDate: string
  artist?: { mbid: string; name: string }
  tour?: { name: string }
  info?: string
  venue?: {
    name?: string
    city?: {
      name?: string
      state?: string
      stateCode?: string
      country?: { code: string; name: string }
    }
  }
  /** Songs grouped by set. The docs list this as `set`; live JSON has used `sets.set`, so both are read. */
  sets?: { set?: SetlistSet[] }
  set?: SetlistSet[]
}

/** One page of setlists. */
export interface Setlists {
  type: string
  itemsPerPage: number
  page: number
  total: number
  setlist: Setlist[]
}

/** A band as setlist.fm's artist search returns it. */
export interface Artist {
  mbid: string
  name: string
  sortName?: string
  disambiguation?: string
}

/** One page of artist search results. */
export interface Artists {
  itemsPerPage: number
  page: number
  total: number
  artist: Artist[]
}
