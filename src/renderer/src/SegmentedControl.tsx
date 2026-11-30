import styles from './SegmentedControl.module.css'

/** One choice in a {@link SegmentedControl}. */
export interface Segment<T extends string> {
  value: T
  /** What's shown. */
  content: React.ReactNode
}

interface Props<T extends string> {
  /** Names the group for screen readers, e.g. "Export as". */
  label: string
  /** The radio buttons' shared name. */
  name: string
  value: T
  options: Segment<T>[]
  onChange: (value: T) => void
}

/**
 * A pill of radio buttons, the chosen one lit amber. The radios are real (and
 * keyboard-operable) but hidden; their labels are what's drawn.
 *
 * @param props - The component's props.
 * @param props.label - Names the group.
 * @param props.name - The radios' shared name.
 * @param props.value - The chosen value.
 * @param props.options - The choices.
 * @param props.onChange - Called with the value chosen.
 * @returns The control.
 */
export function SegmentedControl<T extends string>({
  label,
  name,
  value,
  options,
  onChange
}: Props<T>): React.JSX.Element {
  return (
    <div className={styles.control} role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <label key={o.value} className={o.value === value ? styles.selected : ''}>
          <input
            type="radio"
            name={name}
            value={o.value}
            checked={o.value === value}
            onChange={() => onChange(o.value)}
          />
          {o.content}
        </label>
      ))}
    </div>
  )
}
