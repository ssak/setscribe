import { TAG_FIELDS, existingValue, otherTags, type TagKey } from '../../../shared/tag-fields'
import { plural } from '../../../shared/text'
import type { AudioWriteResult } from '../../../shared/types'
import { CompareCell } from './CompareCell'
import { FileDetails } from './FileDetails'
import type { PairedRow, Row } from './pairing'
import { TriStateCheckbox } from './TriStateCheckbox'
import type { Cell, FieldSelection } from './useFieldSelection'
import styles from './CompareGrid.module.css'

interface Props {
  rows: Row[]
  paired: PairedRow[]
  selection: FieldSelection
  writing: boolean
  resultFor: (file: string) => AudioWriteResult | undefined
}

/**
 * The comparison grid: one row per file (the track it gets, its details and
 * other tags) and one column per field, each column with a "select all" box.
 *
 * @param props - The component's props.
 * @param props.rows - Every file's row.
 * @param props.paired - The rows paired with a song.
 * @param props.selection - Which fields are ticked.
 * @param props.writing - Whether a write is in progress (everything is locked).
 * @param props.resultFor - The last write's result for a file.
 * @returns The grid.
 */
export function CompareGrid({
  rows,
  paired,
  selection,
  writing,
  resultFor
}: Props): React.JSX.Element {
  /**
   * Lists one field's cells across every paired file.
   *
   * @param key - Field key.
   * @returns The cells.
   */
  const column = (key: TagKey): Cell[] => paired.map((r) => ({ file: r.file.name, key }))

  return (
    <div className={styles.gridScroll}>
      <table className={styles.compare} aria-label="Compare tags">
        <thead>
          <tr>
            <th className={styles.fileCol}>File → track</th>
            {TAG_FIELDS.map(({ key, label }) => {
              const cells = column(key)
              const n = selection.count(cells)
              return (
                <th key={key}>
                  <label className="checkbox">
                    <TriStateCheckbox
                      label={`Select all ${label}`}
                      checked={cells.length > 0 && n === cells.length}
                      indeterminate={n > 0}
                      disabled={writing || cells.length === 0}
                      onChange={(on) => selection.set(cells, on)}
                    />
                    {label}
                  </label>
                </th>
              )
            })}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const { file } = r
            const result = resultFor(file.name)
            const others = otherTags(file.tags)
            return (
              <tr key={file.name} className={r.newTags ? '' : styles.unpaired}>
                <td className={styles.fileCol}>
                  <div className="path">{file.name}</div>
                  <FileDetails file={file} />
                  {file.note && <div className={`${styles.warnText} small`}>{file.note}</div>}
                  <div className={styles.target}>
                    {r.track ? (
                      <>
                        → {r.track.track}. {r.track.title || '(untitled)'}
                        {file.error && <span className="muted"> (not written)</span>}
                      </>
                    ) : (
                      <span className="muted">Not tagged (no track for it)</span>
                    )}
                  </div>
                  {others.length > 0 && (
                    <details className="small">
                      <summary>{plural(others.length, 'other tag')}</summary>
                      <dl>
                        {others.map(([k, v]) => (
                          <div key={k}>
                            <dt>{k}</dt>
                            <dd>{v}</dd>
                          </div>
                        ))}
                      </dl>
                    </details>
                  )}
                  {result &&
                    (result.ok ? (
                      <div className="ok small">✓ Written</div>
                    ) : (
                      <div className="error small">{result.error}</div>
                    ))}
                </td>
                {TAG_FIELDS.map(({ key, label }) => (
                  <CompareCell
                    key={key}
                    file={file.name}
                    label={label}
                    existing={existingValue(file.tags, key)}
                    next={r.newTags?.[key]}
                    selected={selection.isSelected(file.name, key)}
                    disabled={writing}
                    onToggle={(on) => selection.set([{ file: file.name, key }], on)}
                  />
                ))}
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
