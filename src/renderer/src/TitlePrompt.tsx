import { useEffect, useRef, useState, type FormEvent } from 'react'

interface Props {
  /** Prefilled value: the best-effort title. */
  initial: string
  /** Why the automatic title didn't fit the format. Empty when the user is just editing it. */
  issues: string[]
  onConfirm: (title: string) => void
  onCancel: () => void
}

/** Modal that asks for the album title. Render it only while it should be open. */
export function TitlePrompt({ initial, issues, onConfirm, onCancel }: Props): React.JSX.Element {
  const ref = useRef<HTMLDialogElement>(null)
  const [value, setValue] = useState(initial)

  useEffect(() => {
    const dialog = ref.current
    if (dialog && !dialog.open) dialog.showModal()
  }, [])

  function submit(e: FormEvent): void {
    e.preventDefault()
    if (value.trim()) onConfirm(value.trim())
  }

  return (
    <dialog
      ref={ref}
      className="title-prompt"
      onCancel={(e) => {
        e.preventDefault()
        onCancel()
      }}
    >
      <form onSubmit={submit}>
        <h2>Album title</h2>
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
          onChange={(e) => setValue(e.target.value)}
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
    </dialog>
  )
}
