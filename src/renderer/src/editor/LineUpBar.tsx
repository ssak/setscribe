// The Line up by titles button and its undo.

import { plural } from '../../../shared/text'
import type { LineUp } from './lineup'

interface Props {
  /** The suggestion, or null when the files' titles don't give one. */
  suggestion: LineUp | null
  /** Whether the last line-up can still be undone. */
  canUndo: boolean
  /** Locks the buttons (while writing). */
  disabled: boolean
  /** Applies the suggestion. */
  onLineUp: () => void
  /** Puts the tracks back as they were. */
  onUndo: () => void
}

/**
 * Offers to line the tracks up with the files using the files' titles, when
 * those titles match the setlist, and to undo it afterwards.
 *
 * @param props - The component's props.
 * @param props.suggestion - The suggestion, if the titles give one.
 * @param props.canUndo - Whether the last line-up can be undone.
 * @param props.disabled - Whether the buttons are locked (while writing).
 * @param props.onLineUp - Called to apply the suggestion.
 * @param props.onUndo - Called to put the tracks back as they were.
 * @returns The bar, or nothing when there's nothing to offer.
 */
export function LineUpBar({
  suggestion,
  canUndo,
  disabled,
  onLineUp,
  onUndo
}: Props): React.JSX.Element | null {
  if (canUndo) {
    return (
      <div className="actions">
        <span className="notice">Tracks lined up by the files’ titles.</span>
        <button type="button" disabled={disabled} onClick={onUndo}>
          Undo line-up
        </button>
      </div>
    )
  }
  if (!suggestion) return null
  return (
    <div className="actions">
      <button type="button" disabled={disabled} onClick={onLineUp}>
        Line up by titles
      </button>
      <span className="hint">
        The files’ titles match {plural(suggestion.matched, 'song')} on the setlist. Lining up moves
        each song beside its file and adds rows for tuning and other files. You can undo it.
      </span>
    </div>
  )
}
