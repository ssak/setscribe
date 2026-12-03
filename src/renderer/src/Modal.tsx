// The app's modal dialog, used by the title prompt, the count warning and the review.

import { useEffect, useId, useRef } from 'react'
import styles from './Modal.module.css'

interface Props {
  /** The dialog's heading, which also names it for screen readers. */
  title: string
  /** Called on Escape (the dialog's own cancel), so the owner can close it. */
  onCancel: () => void
  /** Extra class for the dialog (e.g. a wider size). */
  className?: string
  children: React.ReactNode
}

/**
 * A modal dialog that opens as soon as it's rendered: a heading, then its
 * content. Escape calls `onCancel` instead of closing it, so the owner stays
 * in charge. Render it only while it should be open.
 *
 * @param props - The component's props.
 * @param props.title - The heading.
 * @param props.onCancel - Called on Escape.
 * @param props.className - Extra class for the dialog.
 * @param props.children - The content (text, fields, buttons).
 * @returns The dialog.
 */
export function Modal({ title, onCancel, className, children }: Props): React.JSX.Element {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const titleId = useId()

  useEffect(() => {
    const dialog = dialogRef.current
    if (dialog && !dialog.open) dialog.showModal()
  }, [])

  return (
    <dialog
      ref={dialogRef}
      className={className ? `${styles.modal} ${className}` : styles.modal}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault()
        onCancel()
      }}
    >
      <h2 id={titleId}>{title}</h2>
      {children}
    </dialog>
  )
}
