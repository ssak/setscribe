// The Columns menu above the tag table: which fields show as columns, and in what order.

import { COLUMN_FIELDS, type Columns } from './columns'
import styles from './ColumnsMenu.module.css'

/**
 * The Columns button: a menu of the fields that can show as columns, ticked
 * when shown, with the shown ones in order and buttons to move them. The
 * choice is remembered.
 *
 * @param props - The component's props.
 * @param props.columns - The shown columns and how to change them.
 * @returns The button and its menu.
 */
export function ColumnsMenu({ columns }: { columns: Columns }): React.JSX.Element {
  const { shown } = columns
  const hidden = COLUMN_FIELDS.filter((field) => !shown.includes(field.key))
  /**
   * Finds a column's label.
   *
   * @param key - The column's field key.
   * @returns e.g. "Track number".
   */
  const label = (key: string): string => COLUMN_FIELDS.find((field) => field.key === key)!.label
  return (
    <details className={styles.menu}>
      <summary>Columns · {shown.length}</summary>
      <div className={styles.panel} role="group" aria-label="Columns">
        <p className="muted small">
          Tick a field to show it. Your files and the title always show. Remembered for next time.
        </p>
        <ul className={styles.list} aria-label="Shown columns">
          {shown.map((key, position) => (
            <li key={key}>
              <label>
                <input type="checkbox" checked onChange={() => columns.toggle(key, false)} />
                {label(key)}
              </label>
              <span className={styles.moves}>
                <button
                  type="button"
                  aria-label={`Move ${label(key)} left`}
                  disabled={position === 0}
                  onClick={() => columns.move(key, -1)}
                >
                  ↑
                </button>
                <button
                  type="button"
                  aria-label={`Move ${label(key)} right`}
                  disabled={position === shown.length - 1}
                  onClick={() => columns.move(key, 1)}
                >
                  ↓
                </button>
              </span>
            </li>
          ))}
        </ul>
        {hidden.length > 0 && (
          <ul className={styles.list} aria-label="Hidden columns">
            {hidden.map(({ key, label: name }) => (
              <li key={key}>
                <label>
                  <input
                    type="checkbox"
                    checked={false}
                    onChange={() => columns.toggle(key, true)}
                  />
                  {name}
                </label>
              </li>
            ))}
          </ul>
        )}
        <button type="button" className={styles.reset} onClick={columns.reset}>
          Reset to defaults
        </button>
      </div>
    </details>
  )
}
