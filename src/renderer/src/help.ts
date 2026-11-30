import { createContext, useContext } from 'react'

/** The help dialog's sections. */
export const HELP_TOPICS = [
  { id: 'start', title: 'Getting started' },
  { id: 'lineup', title: 'Lining up files' },
  { id: 'writing', title: 'Reviewing and writing tags' },
  { id: 'key', title: 'setlist.fm API key' },
  { id: 'trouble', title: 'Troubleshooting' }
] as const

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
