// The setlist.fm API key's status, and when to ask for a key.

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
    let mounted = true
    void window.api.key.status().then((keyStatus) => {
      if (!mounted) return
      // No prompt at the start: etree needs no key, so it's asked for only when
      // a setlist.fm search needs one (the main process says so).
      setStatus(keyStatus)
    })
    const unsubscribe = window.api.key.onNeeded((reason) =>
      setPrompt((openReason) => openReason ?? reason)
    )
    return () => {
      mounted = false
      unsubscribe()
    }
  }, [])

  return {
    status,
    prompt,
    ask: setPrompt,
    done(newStatus) {
      setStatus(newStatus)
      setPrompt(null)
    },
    cancel: () => setPrompt(null)
  }
}
