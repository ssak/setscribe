// The open show: where its tags came from, the user's edits, and the title prompt.

import { useState } from 'react'
import type { LookupResult } from '../../../shared/types'
import { albumFromLookup, type EditableAlbum } from '../album'

/** The show the user has open, as its source gave it and as they've edited it. */
export interface OpenShow {
  /**
   * The show as its source described it (a search, a text file or the
   * folder's own tags), or null when none is open.
   */
  result: LookupResult | null
  /** The show as the user has edited it, or null when none is open. */
  album: EditableAlbum | null
  /** Replaces the edited album. */
  setAlbum: (album: EditableAlbum) => void
  /** Whether to ask for the album title (the suggested one doesn't fit the format). */
  promptOpen: boolean
  /** Changes for each show opened, so panels that depend on it start fresh. */
  lookupId: number
  /**
   * Opens a show: builds the editable album, using the suggested title if it
   * fits the format and otherwise asking for one.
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
 * Keeps track of the open show: its source's version, the user's edits, and
 * the title prompt.
 *
 * @returns The open show and what can be done with it.
 */
export function useOpenShow(): OpenShow {
  const [result, setResult] = useState<LookupResult | null>(null)
  const [album, setAlbum] = useState<EditableAlbum | null>(null)
  const [promptOpen, setPromptOpen] = useState(false)
  const [lookupId, setLookupId] = useState(0)

  return {
    result,
    album,
    setAlbum,
    promptOpen,
    lookupId,
    open(opened) {
      const titleFits = opened.titleIssues.length === 0
      setResult(opened)
      setAlbum(albumFromLookup(opened, titleFits ? opened.suggestedTitle : ''))
      setPromptOpen(!titleFits)
      setLookupId((previousId) => previousId + 1)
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
