// The Write button, what it will do, and how the last write went.

import { plural } from '../../../shared/text'
import type { AudioRenameResult, AudioWriteResult } from '../../../shared/types'

/** Where a write is up to. */
export type WriteState =
  | { kind: 'idle' }
  | { kind: 'writing'; done: number; total: number }
  | { kind: 'renaming' }
  | { kind: 'done'; results: AudioWriteResult[]; renames?: AudioRenameResult[] }
  | { kind: 'error'; message: string }

interface Props {
  /** Where the write is up to. */
  state: WriteState
  /** Fields selected to write. */
  fieldCount: number
  /** Files with at least one field selected. */
  fileCount: number
  /** Selected values that would change. */
  changedCount: number
  /** Files that will be renamed after writing (0 when not renaming). */
  renameCount: number
  /** Whether writing is allowed now. */
  canWrite: boolean
  onWrite: () => void
}

/**
 * Says what the button will do: write fields, rename files, or both.
 *
 * @param fieldCount - Fields selected to write.
 * @param fileCount - Files with at least one field selected.
 * @param renameCount - Files to rename.
 * @returns e.g. "Write 18 fields to 2 files, rename 2 files".
 */
function buttonLabel(fieldCount: number, fileCount: number, renameCount: number): string {
  const write = `Write ${plural(fieldCount, 'field')} to ${plural(fileCount, 'file')}`
  if (renameCount === 0) return write
  const renamed = plural(renameCount, 'file')
  return fieldCount > 0 ? `${write}, rename ${renamed}` : `Rename ${renamed}`
}

/**
 * Sums up the last write: files tagged and renamed, and how many failed.
 *
 * @param results - Each file's tag write.
 * @param renames - Each file's rename, if files were renamed.
 * @returns The summary, and whether anything failed.
 */
function outcome(
  results: AudioWriteResult[],
  renames: AudioRenameResult[] = []
): { text: string; failed: boolean } {
  const parts: string[] = []
  const tagFails = results.filter((result) => !result.ok).length
  const renameFails = renames.filter((rename) => !rename.ok).length
  if (results.length > 0) {
    parts.push(
      tagFails
        ? `${results.length - tagFails} tagged, ${tagFails} failed (see below).`
        : `Tagged ${plural(results.length, 'file')}.`
    )
  }
  if (renames.length > 0) {
    parts.push(
      renameFails
        ? `${renames.length - renameFails} renamed, ${renameFails} kept their names.`
        : `Renamed ${plural(renames.length, 'file')}.`
    )
  }
  return { text: parts.join(' '), failed: tagFails + renameFails > 0 }
}

/**
 * The write button, what it will do, and how the last write went.
 *
 * @param props - The component's props.
 * @param props.state - Where the write is up to.
 * @param props.fieldCount - Fields selected to write.
 * @param props.fileCount - Files with at least one field selected.
 * @param props.changedCount - Selected values that would change.
 * @param props.renameCount - Files to rename after writing.
 * @param props.canWrite - Whether writing is allowed now.
 * @param props.onWrite - Called when the button is clicked.
 * @returns The bar, and the last error if any.
 */
export function WriteBar({
  state,
  fieldCount,
  fileCount,
  changedCount,
  renameCount,
  canWrite,
  onWrite
}: Props): React.JSX.Element {
  const done = state.kind === 'done' ? outcome(state.results, state.renames) : null
  const renameErrors =
    state.kind === 'done' ? (state.renames ?? []).filter((rename) => !rename.ok) : []
  const busy = state.kind === 'writing' || state.kind === 'renaming'
  return (
    <>
      <div className="actions">
        <button className="primary" onClick={onWrite} disabled={!canWrite}>
          {state.kind === 'writing'
            ? `Writing ${state.done} of ${state.total}…`
            : state.kind === 'renaming'
              ? 'Renaming files…'
              : buttonLabel(fieldCount, fileCount, renameCount)}
        </button>
        {!busy && fieldCount > 0 && (
          <span className="notice">{plural(changedCount, 'selected value')} will change.</span>
        )}
        {done && <span className={done.failed ? 'error' : 'notice'}>{done.text}</span>}
      </div>
      {renameErrors.length > 0 && (
        <ul className="error small">
          {renameErrors.map((rename) => (
            <li key={rename.from}>
              {rename.from}: {rename.error}
            </li>
          ))}
        </ul>
      )}
      {state.kind === 'error' && <p className="error">{state.message}</p>}
    </>
  )
}
