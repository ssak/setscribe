import { useState } from 'react'
import type { LookupResult } from '../../shared/types'
import { albumFromLookup, type EditableAlbum } from './album'

/** What the main area shows: the search, or the open show. */
export type View = 'find' | 'show'

/** The show the user has open, as setlist.fm gave it and as they've edited it. */
export interface OpenShow {
  /** The show as setlist.fm described it, or null when none is open. */
  result: LookupResult | null
  /** The show as the user has edited it, or null when none is open. */
  album: EditableAlbum | null
  setAlbum: (album: EditableAlbum) => void
  /** Whether to ask for the album title (the suggested one doesn't fit the format). */
  promptOpen: boolean
  /** Changes for each show opened, so panels that depend on it start fresh. */
  lookupId: number
  /** True while a show is open and in front of the search. */
  showing: boolean
  /** Brings the open show (`'show'`) or the search (`'find'`) to the front. */
  setView: (view: View) => void
  /**
   * Opens a show: builds the editable album, using the suggested title if it
   * fits the format and otherwise asking for one, and brings it to the front.
   */
  open: (result: LookupResult) => void
  /** Closes the open show and any title prompt. */
  close: () => void
  /** Uses the title the user typed in the prompt, and closes it. */
  confirmTitle: (title: string) => void
  /** Closes the title prompt, leaving the title empty. */
  dismissPrompt: () => void
}

/**
 * Keeps track of the open show: setlist.fm's version, the user's edits, the
 * title prompt, and whether the show or the search is in front.
 *
 * @returns The open show and what can be done with it.
 */
export function useOpenShow(): OpenShow {
  const [result, setResult] = useState<LookupResult | null>(null)
  const [album, setAlbum] = useState<EditableAlbum | null>(null)
  const [promptOpen, setPromptOpen] = useState(false)
  const [lookupId, setLookupId] = useState(0)
  const [view, setView] = useState<View>('find')

  return {
    result,
    album,
    setAlbum,
    promptOpen,
    lookupId,
    showing: album !== null && view === 'show',
    setView,
    open(next) {
      const fits = next.titleIssues.length === 0
      setResult(next)
      setAlbum(albumFromLookup(next, fits ? next.suggestedTitle : ''))
      setPromptOpen(!fits)
      setLookupId((n) => n + 1)
      setView('show')
    },
    close() {
      setResult(null)
      setAlbum(null)
      setPromptOpen(false)
    },
    confirmTitle(title) {
      if (album) setAlbum({ ...album, albumTitle: title })
      setPromptOpen(false)
    },
    dismissPrompt() {
      setPromptOpen(false)
    }
  }
}
