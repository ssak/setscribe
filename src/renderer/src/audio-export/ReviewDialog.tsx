import { useState } from 'react'
import { plural } from '../../../shared/text'
import { TAG_FIELDS, existingValue } from '../../../shared/tag-fields'
import type { EditableAlbum } from '../album'
import { HelpTip } from '../HelpTip'
import { Modal } from '../Modal'
import { ProblemsNote } from '../ProblemsNote'
import { TextExport } from '../TextExport'
import { RenameOptions } from './RenameOptions'
import { TriStateCheckbox } from './TriStateCheckbox'
import type { TagWriter } from './useTagWriter'
import { WriteBar } from './WriteBar'
import styles from './ReviewDialog.module.css'

interface Props {
  album: EditableAlbum
  writer: TagWriter
  /** What must be fixed before writing. */
  problems: string[]
  onClose: () => void
}

/**
 * Review & write: which fields will be written (with how many files each
 * changes), each file's changes (new value, then the current one), renaming
 * the files, and the write itself. The Mp3tag text file is offered instead,
 * for when the tags are written elsewhere.
 *
 * @param props - The component's props.
 * @param props.album - The album being written.
 * @param props.writer - What will be written, and how to write it.
 * @param props.problems - What must be fixed before writing.
 * @param props.onClose - Closes the sheet (Back to editing, or Escape).
 * @returns The sheet.
 */
export function ReviewDialog({ album, writer, problems, onClose }: Props): React.JSX.Element {
  const { paired, selection, allCells, summary, writing } = writer
  const [onlyChanged, setOnlyChanged] = useState(true)
  const files = paired.filter(
    (r) => !onlyChanged || TAG_FIELDS.some(({ key }) => writer.changes(r.file.name, key))
  )

  return (
    <Modal title="Review & write" onCancel={onClose} className={styles.dialog}>
      <p className="muted">
        {plural(summary.changedCount, 'ticked value')} will change in{' '}
        {plural(summary.files.length, 'file')}. Tags not listed here, and cover art, are kept.
        <HelpTip topic="writing" />
      </p>
      <ProblemsNote problems={problems} />

      <div className={styles.body}>
        <section aria-label="Fields to write" className={styles.fields}>
          <h3>Fields to write</h3>
          <ul>
            {TAG_FIELDS.map(({ key, label }) => {
              const cells = allCells.filter((c) => c.key === key)
              const selected = selection.count(cells)
              const changing = cells.filter((c) => writer.changes(c.file, key)).length
              return (
                <li key={key}>
                  <label className="checkbox">
                    <TriStateCheckbox
                      label={`Write ${label}`}
                      checked={cells.length > 0 && selected === cells.length}
                      indeterminate={selected > 0}
                      disabled={writing || cells.length === 0}
                      onChange={(on) => selection.set(cells, on)}
                    />
                    {label}
                  </label>
                  <span className={changing > 0 ? styles.count : 'muted small'}>
                    {changing > 0 ? plural(changing, 'file') : 'no change'}
                  </span>
                </li>
              )
            })}
          </ul>
          <div className="actions">
            <button
              type="button"
              disabled={writing || allCells.length === 0}
              onClick={() => selection.set(allCells, true)}
            >
              Tick all
            </button>
            <button
              type="button"
              disabled={writing || allCells.length === 0}
              onClick={() => selection.only(allCells.filter((c) => writer.changes(c.file, c.key)))}
            >
              Only changed
            </button>
          </div>
        </section>

        <section aria-label="Changes by file" className={styles.files}>
          <div className={styles.filesHead}>
            <h3>Changes by file</h3>
            <label className="checkbox">
              <input
                type="checkbox"
                checked={onlyChanged}
                onChange={(e) => setOnlyChanged(e.target.checked)}
              />
              Only files with changes
            </label>
          </div>
          {files.length === 0 && <p className="muted">Nothing would change.</p>}
          <ul className={styles.fileList}>
            {files.map((r) => {
              const name = r.file.name
              const cells = allCells.filter((c) => c.file === name)
              const selected = selection.count(cells)
              const result = writer.resultFor(name)
              const changed = TAG_FIELDS.filter(({ key }) => writer.changes(name, key))
              return (
                <li key={name}>
                  <label className={`checkbox ${styles.fileName}`}>
                    <TriStateCheckbox
                      label={`Write ${name}`}
                      checked={selected === cells.length}
                      indeterminate={selected > 0}
                      disabled={writing}
                      onChange={(on) => selection.set(cells, on)}
                    />
                    <span className="path">{name}</span>
                  </label>
                  {result && (
                    <span className={result.ok ? styles.ok : 'error small'}>
                      {result.ok ? 'Written' : result.error}
                    </span>
                  )}
                  <ul className={styles.changes}>
                    {changed.map(({ key, label }) => (
                      <li key={key}>
                        <label className="checkbox">
                          <input
                            type="checkbox"
                            aria-label={`Write ${label} to ${name}`}
                            checked={selection.isSelected(name, key)}
                            disabled={writing}
                            onChange={(e) => selection.set([{ file: name, key }], e.target.checked)}
                          />
                          <span className={styles.field}>{label}</span>
                        </label>
                        <span className={styles.now}>{r.newTags[key] || 'removed'}</span>
                        <span className={styles.was}>
                          {existingValue(r.file.tags, key) ?? 'empty'}
                        </span>
                      </li>
                    ))}
                  </ul>
                </li>
              )
            })}
          </ul>
        </section>
      </div>

      <RenameOptions
        on={writer.renameOn}
        onToggle={writer.setRenameOn}
        pattern={writer.pattern}
        onPattern={writer.setPattern}
        plan={writer.plan}
        disabled={writing}
      />

      <details className={styles.text}>
        <summary>Or save a text file for Mp3tag instead</summary>
        <fieldset className="plain" disabled={problems.length > 0}>
          <TextExport request={album} />
        </fieldset>
      </details>

      <div className={styles.footer}>
        <WriteBar
          state={writer.state}
          fieldCount={summary.fieldCount}
          fileCount={summary.files.length}
          changedCount={summary.changedCount}
          renameCount={writer.renameCount}
          canWrite={writer.canWrite}
          onWrite={writer.requestWrite}
        />
        <button type="button" onClick={onClose} disabled={writing}>
          Back to editing
        </button>
      </div>
    </Modal>
  )
}
