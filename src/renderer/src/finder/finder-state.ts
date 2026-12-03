// The show finder's state and the rules for changing it. Every change goes
// through `finderReducer`, so "a new search resets everything" is one rule,
// and results from an older search can't overwrite a newer one.

import type { ArtistMatch, DateQuery, ShowSummary } from '../../../shared/types'

/** What the finder is showing below the search form. */
export type Stage =
  | { kind: 'idle' }
  /** `label` says what's being looked for, when it's not the usual search. */
  | { kind: 'searching'; label?: string }
  | { kind: 'error'; message: string }
  | {
      kind: 'pick-artist'
      name: string
      candidates: ArtistMatch[]
      nextPage?: number
      query: DateQuery
    }
  | { kind: 'years'; artist: ArtistMatch }
  | { kind: 'list'; artist: ArtistMatch; heading: string; shows: ShowSummary[] }

/** Everything the finder shows, and which search it belongs to. */
export interface FinderState {
  /** Identifies the current search; results tagged with an older id are ignored. */
  searchId: number
  stage: Stage
  /** The show currently open. */
  openedId?: string
  /** The show being loaded. */
  openingId?: string
  /** Why the last show couldn't be opened, or null. */
  openError: string | null
  /** The list is hidden while a show is open, until "Choose another show". */
  collapsed: boolean
  /** Says the results come from the other source, because the chosen one found nothing. */
  fallbackNote?: string
  /** Says which recording was opened by its shnid. */
  exactNote?: string
}

/** What can happen to the finder; see {@link finderReducer}. */
export type FinderAction =
  | { type: 'search'; searchId: number }
  | { type: 'searching'; searchId: number; label?: string }
  | { type: 'failed'; searchId: number; message: string }
  | {
      type: 'pick-artist'
      searchId: number
      name: string
      candidates: ArtistMatch[]
      nextPage?: number
      query: DateQuery
    }
  | { type: 'more-artists'; searchId: number; candidates: ArtistMatch[]; nextPage?: number }
  | { type: 'years'; searchId: number; artist: ArtistMatch }
  | { type: 'listed'; searchId: number; artist: ArtistMatch; heading: string; shows: ShowSummary[] }
  | { type: 'opening'; searchId: number; id: string }
  | { type: 'opened'; searchId: number; id: string }
  | { type: 'open-failed'; searchId: number; message: string }
  | { type: 'show-list' }
  /** The recording found by its shnid was opened; `id` is its show's. */
  | { type: 'exact-opened'; searchId: number; id: string; message: string }
  | { type: 'fell-back'; searchId: number; message: string }

/** The finder before any search. */
export const initialFinderState: FinderState = {
  searchId: 0,
  stage: { kind: 'idle' },
  openError: null,
  collapsed: false
}

/**
 * Applies one change to the finder's state.
 *
 * @param state - The current state.
 * @param action - What happened. Anything carrying an older `searchId` than the current search is ignored.
 * @returns The new state (the same object when nothing changes).
 */
export function finderReducer(state: FinderState, action: FinderAction): FinderState {
  if (action.type === 'search') {
    // A new search starts from scratch: nothing open, nothing loading, no errors.
    return { ...initialFinderState, searchId: action.searchId, stage: { kind: 'searching' } }
  }
  if (action.type === 'show-list') return { ...state, collapsed: false }
  if (action.searchId !== state.searchId) return state

  switch (action.type) {
    case 'searching':
      return {
        ...state,
        stage: { kind: 'searching', ...(action.label ? { label: action.label } : {}) }
      }
    case 'failed':
      return { ...state, stage: { kind: 'error', message: action.message } }
    case 'pick-artist':
      return {
        ...state,
        stage: {
          kind: 'pick-artist',
          name: action.name,
          candidates: action.candidates,
          nextPage: action.nextPage,
          query: action.query
        }
      }
    case 'more-artists': {
      if (state.stage.kind !== 'pick-artist') return state
      const listed = new Set(state.stage.candidates.map((artist) => artist.mbid))
      return {
        ...state,
        stage: {
          ...state.stage,
          candidates: [
            ...state.stage.candidates,
            ...action.candidates.filter((artist) => !listed.has(artist.mbid))
          ],
          nextPage: action.nextPage
        }
      }
    }
    case 'years':
      return { ...state, stage: { kind: 'years', artist: action.artist } }
    case 'listed':
      return {
        ...state,
        stage: { kind: 'list', artist: action.artist, heading: action.heading, shows: action.shows }
      }
    case 'opening':
      return { ...state, openingId: action.id, openError: null }
    case 'opened':
      return { ...state, openingId: undefined, openedId: action.id, collapsed: true }
    case 'open-failed':
      return { ...state, openingId: undefined, openError: action.message }
    case 'exact-opened':
      return {
        ...state,
        // Shows listed alongside stay, behind "Choose another show".
        stage:
          state.stage.kind === 'list' || state.stage.kind === 'years'
            ? state.stage
            : { kind: 'idle' },
        openedId: action.id,
        collapsed: true,
        exactNote: action.message
      }
    case 'fell-back':
      return { ...state, fallbackNote: action.message }
  }
}
