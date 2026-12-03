// The Rename files option: the name pattern and a preview of the new names.

import { NAME_FIELDS } from '../../../shared/file-names'
import type { RenamePlan } from './renaming'
import styles from './RenameOptions.module.css'

interface Props {
  /** Whether files are renamed when writing. */
  on: boolean
  onToggle: (on: boolean) => void
  /** The name pattern, e.g. "<track number> <track name>". */
  pattern: string
  onPattern: (pattern: string) => void
  /** The new names and any problem with them. */
  plan: RenamePlan
  /** Locks the option (while writing). */
  disabled: boolean
}

/**
 * The "Rename files" option: a pattern made of <field> placeholders, and a
 * preview of each file's new name (or why the names can't be used).
 *
 * @param props - The component's props.
 * @param props.on - Whether files are renamed when writing.
 * @param props.onToggle - Called when the option is ticked or unticked.
 * @param props.pattern - The name pattern.
 * @param props.onPattern - Called as the pattern is edited.
 * @param props.plan - The new names and any problem with them.
 * @param props.disabled - Whether it's locked (while writing).
 * @returns The option.
 */
export function RenameOptions({
  on,
  onToggle,
  pattern,
  onPattern,
  plan,
  disabled
}: Props): React.JSX.Element {
  return (
    <section aria-label="File names" className={styles.rename}>
      <label className="checkbox">
        <input
          type="checkbox"
          checked={on}
          disabled={disabled}
          onChange={(event) => onToggle(event.target.checked)}
        />
        Rename files when writing
      </label>
      {on && (
        <>
          <label className={styles.pattern}>
            Name pattern
            <input
              value={pattern}
              disabled={disabled}
              spellCheck={false}
              className={plan.problem ? 'invalid' : undefined}
              onChange={(event) => onPattern(event.target.value)}
            />
          </label>
          <p className="hint small">
            Fields: {NAME_FIELDS.map((field) => `<${field.name}>`).join(', ')}. Each is replaced by
            the file’s new value (the brackets aren’t kept); the extension stays. Track numbers get
            two digits, and characters file systems don’t allow are left out.
          </p>
          {plan.problem && <p className="error">{plan.problem}</p>}
          {plan.preview.length > 0 && (
            <div className={styles.preview}>
              <table aria-label="New file names">
                <thead>
                  <tr>
                    <th scope="col">Current name</th>
                    <th scope="col">New name</th>
                  </tr>
                </thead>
                <tbody>
                  {plan.preview.map(({ from, to }) => (
                    <tr key={from} className={to === from ? 'muted' : undefined}>
                      <td>{from}</td>
                      <td className={to === from ? undefined : styles.changed}>{to}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </section>
  )
}
