// The rip that's running, in a dialog opened from the inbox (or from the
// CD's own view): its progress, and Cancel.

import { Modal } from '../Modal'
import type { RunningConversion } from './useBackgroundConversion'
import styles from './ConvertPanel.module.css'

interface Props {
  /** The conversion running. */
  running: RunningConversion
  /** Stops the rip after the track being read (which is discarded). */
  onCancel: () => void
  /** Hides the dialog (Hide or Escape); the rip carries on. */
  onClose: () => void
}

/**
 * Says how far a background rip (or conversion) has got.
 *
 * @param running - The conversion running.
 * @returns E.g. "Ripping gd84-12-29: track 2 of 12…", or "Cancelling gd84-12-29…".
 */
export function describeProgress(running: RunningConversion): string {
  if (running.cancelling) return `Cancelling ${running.label}…`
  const unit = running.audioCd ? 'track' : 'file'
  const current = Math.min(running.done + 1, running.total)
  return `${running.audioCd ? 'Ripping' : 'Converting'} ${running.label}: ${unit} ${current} of ${running.total}…`
}

/**
 * The running rip's progress in a dialog. It closes by itself when the rip ends.
 *
 * @param props - The component's props.
 * @param props.running - The conversion running.
 * @param props.onCancel - Stops it.
 * @param props.onClose - Closes the dialog.
 * @returns The dialog.
 */
export function RipProgress({ running, onCancel, onClose }: Props): React.JSX.Element {
  return (
    <Modal
      title={running.audioCd ? 'Ripping the CD' : 'Converting'}
      className={styles.dialog}
      onCancel={onClose}
    >
      <div className={styles.convert}>
        <div className={styles.progress} role="status">
          <progress max={running.total} value={running.done} />
          <span>
            {describeProgress(running)}
            {running.file && !running.cancelling && (
              <span className="muted"> ({running.file})</span>
            )}
          </span>
        </div>
        <p className="hint small">
          Hide this to open other folders meanwhile; the rip carries on. It’s in the inbox at the
          top right until it’s done, and then waits there to be opened.
        </p>
        <div className="actions">
          <button type="button" className="primary" onClick={onClose}>
            Hide
          </button>
          <button type="button" disabled={running.cancelling} onClick={onCancel}>
            Cancel {running.audioCd ? 'the rip' : 'converting'}
          </button>
        </div>
      </div>
    </Modal>
  )
}
