// The values every file shares (album, artist, date…), edited once and
// applied to every row.

import { useState } from 'react'
import { SHARED_FIELDS } from '../../../shared/tag-fields'
import type { SharedKey } from '../../../shared/types'
import { applyShared, sharedState, type EditableAlbum } from '../album'
import styles from './SharedFields.module.css'

interface Props {
  /** The album being edited. */
  album: EditableAlbum
  /** Called with the updated album when values are applied. */
  onChange: (album: EditableAlbum) => void
  /** Blocks editing (while writing). */
  disabled?: boolean
}

/**
 * The values every file shares: album, artist, album artist, date and genre.
 * Each shows the value all the rows have, or "Mixed" when they differ. Edits
 * wait (marked) until Apply to all rows (or Enter), which gives every row that
 * value, replacing any row's own.
 *
 * @param props - The component's props.
 * @param props.album - The album being edited.
 * @param props.onChange - Called with the updated album when values are applied.
 * @param props.disabled - Blocks editing.
 * @returns The fields and the Apply button.
 */
export function SharedFields({ album, onChange, disabled = false }: Props): React.JSX.Element {
  /** Values typed but not yet applied. */
  const [drafts, setDrafts] = useState<Partial<Record<SharedKey, string>>>({})
  /** Each field's value across the rows, or whether they differ. */
  const states = new Map(SHARED_FIELDS.map(({ key }) => [key, sharedState(album, key)]))
  /** Fields with a typed value that would change the rows. */
  const pending = SHARED_FIELDS.filter(({ key }) => {
    const draft = drafts[key]
    const state = states.get(key)!
    return draft !== undefined && (state.mixed || draft !== state.value)
  })

  /**
   * Gives every row the values typed, and forgets the drafts.
   */
  const apply = (): void => {
    let next = album
    for (const { key } of pending) next = applyShared(next, key, drafts[key]!)
    setDrafts({})
    onChange(next)
  }

  return (
    <section aria-label="Shared values" className={styles.shared}>
      <div className={styles.heading}>
        <h2>Shared by every file</h2>
        <span className="muted small">Edit once here, then apply it to every row.</span>
      </div>
      <form
        className={styles.fields}
        onSubmit={(event) => {
          event.preventDefault()
          if (pending.length > 0) apply()
        }}
      >
        {SHARED_FIELDS.map(({ key, label }) => {
          const state = states.get(key)!
          const isPending = pending.some((field) => field.key === key)
          return (
            <label key={key} className={`${styles.field} ${key === 'ALBUM' ? styles.wide : ''}`}>
              <span>
                {isPending && <span className={styles.dot} aria-hidden="true" />}
                {label}
              </span>
              <input
                value={drafts[key] ?? state.value}
                placeholder={state.mixed ? 'Mixed: the rows differ' : 'Not set'}
                className={isPending ? styles.pending : ''}
                disabled={disabled}
                aria-label={`Shared ${label.toLowerCase()}`}
                onChange={(event) => setDrafts({ ...drafts, [key]: event.target.value })}
              />
            </label>
          )
        })}
        <button type="submit" className="primary" disabled={disabled || pending.length === 0}>
          Apply to all rows
        </button>
      </form>
      {pending.length > 0 && (
        <p role="status" className={styles.note}>
          {pending.map((field) => field.label).join(', ')}{' '}
          {pending.length === 1 ? 'isn’t' : 'aren’t'} applied yet: the rows still show their own
          values.
        </p>
      )}
    </section>
  )
}
