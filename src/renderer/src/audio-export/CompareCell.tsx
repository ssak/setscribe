import { TriStateCheckbox } from './TriStateCheckbox'
import styles from './CompareGrid.module.css'

interface Props {
  file: string
  label: string
  /** The file's current value, if any. */
  existing?: string
  /** The value to write; undefined when the file isn't paired with a song. */
  next?: string
  selected: boolean
  disabled: boolean
  onToggle: (on: boolean) => void
}

/**
 * One field of one file: the new value (ticked to write it) with the current
 * value under it when they differ. Unpaired files just show the current value.
 *
 * @param props - The component's props.
 * @param props.file - File name, for the checkbox's label.
 * @param props.label - Field name, e.g. "Title".
 * @param props.existing - The file's current value.
 * @param props.next - The value to write ("" removes the tag); undefined when unpaired.
 * @param props.selected - Whether the field is ticked.
 * @param props.disabled - Whether the checkbox can be changed.
 * @param props.onToggle - Called with the new ticked state.
 * @returns The table cell.
 */
export function CompareCell({
  file,
  label,
  existing,
  next,
  selected,
  disabled,
  onToggle
}: Props): React.JSX.Element {
  if (next === undefined) {
    return <td className={styles.cellExisting}>{existing ?? <span className="muted">—</span>}</td>
  }
  const same = (existing ?? '') === next
  return (
    <td className={same ? styles.same : styles.changed}>
      <label className={styles.cell}>
        <TriStateCheckbox
          label={`Write ${label} for ${file}`}
          checked={selected}
          disabled={disabled}
          onChange={onToggle}
        />
        <span className={styles.new}>{next === '' ? <em>(remove)</em> : next}</span>
      </label>
      {!same && (
        <div className={styles.old}>was {existing === undefined ? <em>none</em> : existing}</div>
      )}
    </td>
  )
}
