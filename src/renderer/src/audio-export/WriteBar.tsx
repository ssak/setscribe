import { plural } from '../../../shared/text'
import type { AudioWriteResult } from '../../../shared/types'

/** Where a write is up to. */
export type WriteState =
  | { kind: 'idle' }
  | { kind: 'writing'; done: number; total: number }
  | { kind: 'done'; results: AudioWriteResult[] }
  | { kind: 'error'; message: string }

interface Props {
  state: WriteState
  fieldCount: number
  fileCount: number
  changedCount: number
  canWrite: boolean
  onWrite: () => void
}

/**
 * The write button, what it will do, and how the last write went.
 *
 * @param props - The component's props.
 * @param props.state - Where the write is up to.
 * @param props.fieldCount - Fields selected to write.
 * @param props.fileCount - Files with at least one field selected.
 * @param props.changedCount - Selected values that would change.
 * @param props.canWrite - Whether writing is allowed now.
 * @param props.onWrite - Called when the button is clicked.
 * @returns The bar, and the last error if any.
 */
export function WriteBar({
  state,
  fieldCount,
  fileCount,
  changedCount,
  canWrite,
  onWrite
}: Props): React.JSX.Element {
  const failed = state.kind === 'done' ? state.results.filter((r) => !r.ok).length : 0
  return (
    <>
      <div className="actions">
        <button className="primary" onClick={onWrite} disabled={!canWrite}>
          {state.kind === 'writing'
            ? `Writing ${state.done} of ${state.total}…`
            : `Write ${plural(fieldCount, 'field')} to ${plural(fileCount, 'file')}`}
        </button>
        {state.kind !== 'writing' && fieldCount > 0 && (
          <span className="notice">{plural(changedCount, 'selected value')} will change.</span>
        )}
        {state.kind === 'done' && (
          <span className={failed ? 'error' : 'notice'}>
            {failed
              ? `${state.results.length - failed} tagged, ${failed} failed (see below).`
              : `Tagged ${plural(state.results.length, 'file')}.`}
          </span>
        )}
      </div>
      {state.kind === 'error' && <p className="error">{state.message}</p>}
    </>
  )
}
