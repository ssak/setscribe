// The dialog the show search sits in; it stays mounted while closed.

import { useEffect, useRef } from 'react'
import { HelpTip } from '../HelpTip'
import { SearchIcon } from '../icons'
import styles from './FinderDialog.module.css'

interface Props {
  /** Whether the dialog is showing. */
  open: boolean
  /** Called on Close or Escape. */
  onClose: () => void
  /** The finder, which stays mounted (and keeps its search) while the dialog is closed. */
  children: React.ReactNode
}

/**
 * The show search (etree and/or setlist.fm), in a dialog. Unlike other dialogs it stays in the
 * page while closed, so reopening it comes back to the same search and results.
 *
 * @param props - The component's props.
 * @param props.open - Whether it's showing.
 * @param props.onClose - Called on Close or Escape.
 * @param props.children - The finder.
 * @returns The dialog.
 */
export function FinderDialog({ open, onClose, children }: Props): React.JSX.Element {
  const dialogRef = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const dialog = dialogRef.current!
    if (open && !dialog.open) dialog.showModal()
    if (!open && dialog.open) dialog.close()
  }, [open])

  return (
    <dialog
      ref={dialogRef}
      className={styles.dialog}
      aria-label="Find the show"
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
    >
      <div className={styles.head}>
        <h2>
          <SearchIcon /> Find the show
          <HelpTip topic="source" />
        </h2>
        <button type="button" onClick={onClose}>
          Close
        </button>
      </div>
      {children}
    </dialog>
  )
}
