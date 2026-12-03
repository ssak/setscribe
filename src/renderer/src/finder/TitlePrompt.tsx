// The dialog that asks for the album title when the suggested one doesn't fit.

import { useState, type FormEvent } from 'react'
import { Modal } from '../Modal'

interface Props {
  /** Prefilled value: the best-effort title. */
  initial: string
  /** Why the automatic title didn't fit the format. Empty when the user is just editing it. */
  issues: string[]
  /** Called with the trimmed title. */
  onConfirm: (title: string) => void
  /** Called on Cancel or Escape. */
  onCancel: () => void
}

/**
 * A modal dialog that asks for the album title, explaining why the suggested
 * one didn't fit the format. Render it only while it should be open.
 *
 * @param props - The component's props.
 * @param props.initial - The suggested title, prefilled.
 * @param props.issues - Why the suggestion doesn't fit (may be empty).
 * @param props.onConfirm - Called with the trimmed title.
 * @param props.onCancel - Called on Cancel or Escape.
 * @returns The dialog.
 */
export function TitlePrompt({ initial, issues, onConfirm, onCancel }: Props): React.JSX.Element {
  const [value, setValue] = useState(initial)

  /**
   * Confirms the title, unless it's blank.
   *
   * @param event - The form's submit event.
   */
  function submit(event: FormEvent): void {
    event.preventDefault()
    if (value.trim()) onConfirm(value.trim())
  }

  return (
    <Modal title="Album title" onCancel={onCancel}>
      <form onSubmit={submit}>
        {issues.length > 0 ? (
          <>
            <p>
              This show doesn’t fit the format <code>yyyy-mm-dd Venue - City, State</code> cleanly:
            </p>
            <ul>
              {issues.map((issue) => (
                <li key={issue}>{issue}</li>
              ))}
            </ul>
            <p>Check the suggested title below and change it if needed.</p>
          </>
        ) : (
          <p>
            Format: <code>yyyy-mm-dd Venue - City, State</code>
          </p>
        )}
        <input
          autoFocus
          value={value}
          onChange={(event) => setValue(event.target.value)}
          aria-label="Album title"
        />
        <div className="actions end">
          <button type="button" onClick={onCancel}>
            Cancel
          </button>
          <button type="submit" className="primary" disabled={!value.trim()}>
            Use this title
          </button>
        </div>
      </form>
    </Modal>
  )
}
