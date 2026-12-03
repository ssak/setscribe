// Help: its sections, the version line, opening it from anywhere (HelpContext),
// and the dialog's open state with the F1 shortcut (useHelpDialog).

import { createContext, useCallback, useContext, useEffect, useState } from 'react'

/** The help dialog's sections. */
export const HELP_TOPICS = [
  { id: 'start', title: 'Getting started' },
  { id: 'source', title: 'Tag source' },
  { id: 'lineup', title: 'Editing tags' },
  { id: 'writing', title: 'Reviewing and writing tags' },
  { id: 'convert', title: 'Converting SHN and other formats' },
  { id: 'key', title: 'setlist.fm API key' },
  { id: 'trouble', title: 'Troubleshooting' }
] as const

/**
 * The version line at the top of help: the version number, then the commit it
 * was built from in brackets, when known.
 *
 * @param version - The version number, e.g. `0.4.0`.
 * @param commit - The commit's short id, or empty when unknown.
 * @returns e.g. `Version 0.4.0 (b542720)`.
 */
export function versionText(version: string, commit: string): string {
  return commit ? `Version ${version} (${commit})` : `Version ${version}`
}

/** One of the help dialog's sections. */
export type HelpTopic = (typeof HELP_TOPICS)[number]['id']

/** Opens help, at a section if one is given. Does nothing outside the app. */
export const HelpContext = createContext<(topic?: HelpTopic) => void>(() => undefined)

/**
 * Gets the function that opens help.
 *
 * @returns Opens help, at a section if one is given.
 */
export function useHelp(): (topic?: HelpTopic) => void {
  return useContext(HelpContext)
}

/** The help dialog's state: open (at a section, or at the top) or closed. */
export interface HelpDialogState {
  /** Where help is open, or null when it's closed. */
  open: { topic?: HelpTopic } | null
  /** Opens help, at a section if one is given. */
  show: (topic?: HelpTopic) => void
  /** Closes help. */
  close: () => void
}

/**
 * Keeps the help dialog's state, and opens it on F1 as most desktop apps do
 * (an open dialog stays where it is).
 *
 * @returns Whether and where help is open, and ways to open and close it.
 */
export function useHelpDialog(): HelpDialogState {
  const [open, setOpen] = useState<{ topic?: HelpTopic } | null>(null)

  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (event.key !== 'F1') return
      event.preventDefault()
      setOpen((current) => current ?? {})
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  return {
    open,
    show: useCallback((topic?: HelpTopic) => setOpen({ topic }), []),
    close: useCallback(() => setOpen(null), [])
  }
}
