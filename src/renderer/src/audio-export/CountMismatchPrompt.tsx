import { useEffect, useRef } from 'react'
import { plural } from '../../../shared/text'
import styles from '../TitlePrompt.module.css'

interface Props {
  /** Tracks in the setlist. */
  trackCount: number
  /** Audio files in the folder. */
  fileCount: number
  onConfirm: () => void
  onCancel: () => void
}

/**
 * A modal dialog shown when Write is clicked while the setlist and the folder
 * have different numbers of tracks, so the user can line them up first or
 * write anyway. Render it only while it should be open.
 *
 * @param props - The component's props.
 * @param props.trackCount - Tracks in the setlist.
 * @param props.fileCount - Audio files in the folder.
 * @param props.onConfirm - Called on "Write anyway".
 * @param props.onCancel - Called on Cancel or Escape.
 * @returns The dialog.
 */
export function CountMismatchPrompt({
  trackCount,
  fileCount,
  onConfirm,
  onCancel
}: Props): React.JSX.Element {
  const ref = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const dialog = ref.current
    if (dialog && !dialog.open) dialog.showModal()
  }, [])

  const extraFiles = fileCount - trackCount
  return (
    <dialog
      ref={ref}
      className={styles.titlePrompt}
      aria-labelledby="count-mismatch-title"
      onCancel={(e) => {
        e.preventDefault()
        onCancel()
      }}
    >
      <h2 id="count-mismatch-title">Track count doesn’t match</h2>
      <p>
        The setlist has {plural(trackCount, 'track')} but the folder has{' '}
        {plural(fileCount, 'audio file')}.
      </p>
      <p>
        {extraFiles > 0
          ? `The last ${plural(extraFiles, 'file')} will be left untagged, and if a track is missing in the middle, every file after it will get the wrong title.`
          : `The last ${plural(-extraFiles, 'track')} won’t be written, and if a file is missing in the middle, every file after it will get the wrong title.`}
      </p>
      <p className="muted small">
        Check that each track sits beside the right file before writing.
      </p>
      <div className="actions end">
        <button type="button" autoFocus onClick={onCancel}>
          Go back
        </button>
        <button type="button" className="primary" onClick={onConfirm}>
          Write anyway
        </button>
      </div>
    </dialog>
  )
}
