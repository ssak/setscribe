import { useEffect, useState } from 'react'
import type { ApiKeyStatus } from '../../shared/types'
import type { KeyPromptReason } from './ApiKeyPrompt'

/** Where the setlist.fm API key stands, and whether the key dialog is open. */
export interface ApiKeyPromptState {
  /** Where the key comes from, once known. */
  status: ApiKeyStatus | null
  /** Why the key dialog is open, or null when it's closed. */
  prompt: KeyPromptReason | null
  /** Opens the dialog (e.g. to change the key). */
  ask: (reason: KeyPromptReason) => void
  /** Closes the dialog after a key was saved or removed. */
  done: (status: ApiKeyStatus) => void
  /** Closes the dialog without changes. */
  cancel: () => void
}

/**
 * Keeps the setlist.fm API key's status, and asks for a key whenever the main
 * process needs one (a setlist.fm search with none, or the saved one was
 * rejected) — not at the start, since etree needs no key. An open dialog
 * isn't replaced.
 *
 * @returns The key's status, the open dialog's reason, and ways to open and close it.
 */
export function useApiKeyPrompt(): ApiKeyPromptState {
  const [status, setStatus] = useState<ApiKeyStatus | null>(null)
  const [prompt, setPrompt] = useState<KeyPromptReason | null>(null)

  useEffect(() => {
    let live = true
    void window.api.key.status().then((s) => {
      if (!live) return
      // No prompt at the start: etree needs no key, so it's asked for only when
      // a setlist.fm search needs one (the main process says so).
      setStatus(s)
    })
    const unsubscribe = window.api.key.onNeeded((reason) => setPrompt((open) => open ?? reason))
    return () => {
      live = false
      unsubscribe()
    }
  }, [])

  return {
    status,
    prompt,
    ask: setPrompt,
    done(s) {
      setStatus(s)
      setPrompt(null)
    },
    cancel: () => setPrompt(null)
  }
}
