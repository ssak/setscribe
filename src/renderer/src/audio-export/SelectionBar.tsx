import { TriStateCheckbox } from './TriStateCheckbox'
import styles from './AudioExport.module.css'

interface Props {
  /** How many cells can be selected, and how many are. */
  total: number
  selected: number
  disabled: boolean
  onSelectAll: (on: boolean) => void
  onSelectChanged: () => void
  onResetPairing: () => void
}

/**
 * Bulk selection and pairing controls above the grid.
 *
 * @param props - The component's props.
 * @param props.total - Number of selectable cells.
 * @param props.selected - Number of ticked cells.
 * @param props.disabled - Whether the controls are locked (while writing).
 * @param props.onSelectAll - Called to tick (true) or untick (false) everything.
 * @param props.onSelectChanged - Called to tick only values that would change.
 * @param props.onResetPairing - Called to go back to the automatic pairing.
 * @returns The bar.
 */
export function SelectionBar({
  total,
  selected,
  disabled,
  onSelectAll,
  onSelectChanged,
  onResetPairing
}: Props): React.JSX.Element {
  return (
    <div className={`actions ${styles.toolbar}`}>
      <label className="checkbox">
        <TriStateCheckbox
          label="Select all"
          checked={total > 0 && selected === total}
          indeterminate={selected > 0}
          disabled={disabled || total === 0}
          onChange={onSelectAll}
        />
        Select all
      </label>
      <button onClick={onSelectChanged} disabled={disabled || total === 0}>
        Select changed only
      </button>
      <button onClick={onResetPairing} disabled={disabled}>
        Reset to automatic matching
      </button>
    </div>
  )
}
