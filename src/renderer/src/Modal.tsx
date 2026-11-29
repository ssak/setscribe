import { useEffect, useId, useRef } from 'react'
import styles from './Modal.module.css'

interface Props {
  /** The dialog's heading, which also names it for screen readers. */
  title: string
  /** Called on Escape (the dialog's own cancel), so the owner can close it. */
  onCancel: () => void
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
 * @param props.children - The content (text, fields, buttons).
 * @returns The dialog.
 */
export function Modal({ title, onCancel, children }: Props): React.JSX.Element {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()

  useEffect(() => {
    const dialog = ref.current
    if (dialog && !dialog.open) dialog.showModal()
  }, [])

  return (
    <dialog
      ref={ref}
      className={styles.modal}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault()
        onCancel()
      }}
    >
      <h2 id={titleId}>{title}</h2>
      {children}
    </dialog>
  )
}
