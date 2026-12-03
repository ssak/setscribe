// The dialog that asks for a setlist.fm API key, checks it and saves (or removes) it.

import { useState, type FormEvent } from 'react'
import type { ApiKeyStatus, KeyNeededReason } from '../../shared/types'
import { cleanError } from '../../shared/errors'
import { HelpTip } from './HelpTip'
import { Modal } from './Modal'

/** Why the dialog is open: no key, a rejected key, or the user chose to change it. */
export type KeyPromptReason = KeyNeededReason | 'change'

interface Props {
  /** Why the dialog is open. */
  reason: KeyPromptReason
  /** Where the key in use comes from, once known. */
  status: ApiKeyStatus | null
  /** Called with the new status once a key is saved or removed. */
  onDone: (status: ApiKeyStatus) => void
  /** Called when the dialog is closed without a change. */
  onCancel: () => void
}

/** Where setlist.fm hands out API keys. */
const API_PAGE = 'https://www.setlist.fm/settings/api'

/**
 * Explains the dialog's situation: no key yet, a rejected key, or the key in
 * use (from the environment, or saved and how).
 *
 * @param props - The dialog's reason and the current status.
 * @param props.reason - Why the dialog is open.
 * @param props.status - Where the key in use comes from.
 * @returns The explanation.
 */
function Intro({ reason, status }: Pick<Props, 'reason' | 'status'>): React.JSX.Element {
  if (reason === 'rejected') {
    return <p className="error">setlist.fm rejected the saved API key. Enter a new one.</p>
  }
  if (reason === 'change' && status?.source === 'environment') {
    return (
      <p>
        The key in use comes from the <code>SETLISTFM_API_KEY</code> environment variable. A key
        saved here is used only when that variable isn’t set.
      </p>
    )
  }
  if (reason === 'change' && status?.source === 'saved') {
    return (
      <p>
        A key is saved in the app
        {status.encrypted
          ? ', encrypted with your system’s protection'
          : ' (this system has no keyring to encrypt it with)'}
        . Enter a new one to replace it.
      </p>
    )
  }
  return (
    <p>
      Searching setlist.fm needs your own API key (etree needs none). It’s free for non-commercial
      use:{' '}
      <a href={API_PAGE} target="_blank" rel="noreferrer">
        apply for one on setlist.fm
      </a>
      .
    </p>
  )
}

/**
 * Asks for a setlist.fm API key, checks it with setlist.fm and saves it; can
 * also remove a saved key. Shown when there's no key, when setlist.fm rejects
 * the saved one, and from the header's key button.
 *
 * @param props - The component's props.
 * @param props.reason - Why it's open.
 * @param props.status - Where the key in use comes from.
 * @param props.onDone - Called with the new status after saving or removing.
 * @param props.onCancel - Called when the dialog is closed without a change.
 * @returns The dialog.
 */
export function ApiKeyPrompt({ reason, status, onDone, onCancel }: Props): React.JSX.Element {
  const [value, setValue] = useState('')
  const [busy, setBusy] = useState<'save' | 'remove' | null>(null)
  const [error, setError] = useState<string | null>(null)

  /**
   * Runs a save or remove, showing its error if it fails.
   *
   * @param kind - Which it is (the save button says "Checking…" while saving).
   * @param action - The call to make.
   * @returns Resolves when it's done.
   */
  async function run(kind: 'save' | 'remove', action: () => Promise<ApiKeyStatus>): Promise<void> {
    setBusy(kind)
    setError(null)
    try {
      onDone(await action())
    } catch (err) {
      setError(cleanError(err))
      setBusy(null)
    }
  }

  /**
   * Checks and saves the key typed, if any.
   *
   * @param event - The form's submit event.
   */
  function submit(event: FormEvent): void {
    event.preventDefault()
    if (value.trim()) void run('save', () => window.api.key.save(value.trim()))
  }

  return (
    <Modal title="setlist.fm API key" onCancel={onCancel}>
      <form onSubmit={submit}>
        <Intro reason={reason} status={status} />
        <input
          type="password"
          autoFocus
          autoComplete="off"
          spellCheck={false}
          value={value}
          onChange={(event) => setValue(event.target.value)}
          aria-label="API key"
          placeholder="Paste your API key"
          disabled={busy !== null}
        />
        <p className="muted small">
          The key is checked with setlist.fm, then saved in SetScribe’s settings folder, encrypted
          where your system allows.
          <HelpTip topic="key" />
        </p>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <div className="actions end">
          {reason === 'change' && status?.source === 'saved' && (
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => void run('remove', () => window.api.key.remove())}
            >
              Remove saved key
            </button>
          )}
          <button type="button" onClick={onCancel} disabled={busy !== null}>
            {reason === 'change' ? 'Cancel' : 'Not now'}
          </button>
          <button type="submit" className="primary" disabled={busy !== null || !value.trim()}>
            {busy === 'save' ? 'Checking…' : 'Check and save'}
          </button>
        </div>
      </form>
    </Modal>
  )
}
