import styles from './SegmentedControl.module.css'

/** One choice in a {@link SegmentedControl}. */
export interface Segment<T extends string> {
  value: T
  /** What's shown: text, or an icon. */
  content: React.ReactNode
  /** The choice's name for screen readers, when `content` is only an icon. */
  label?: string
  /** A tooltip. */
  title?: string
}

interface Props<T extends string> {
  /** Names the group for screen readers, e.g. "Export as". */
  label: string
  /** The radio buttons' shared name. */
  name: string
  value: T
  options: Segment<T>[]
  onChange: (value: T) => void
  /** `text` pills, or small round `icon` buttons. */
  variant?: 'text' | 'icon'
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
 * @param props.variant - Text pills or round icon buttons.
 * @returns The control.
 */
export function SegmentedControl<T extends string>({
  label,
  name,
  value,
  options,
  onChange,
  variant = 'text'
}: Props<T>): React.JSX.Element {
  return (
    <div className={`${styles.control} ${styles[variant]}`} role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <label key={o.value} className={o.value === value ? styles.selected : ''} title={o.title}>
          <input
            type="radio"
            name={name}
            value={o.value}
            checked={o.value === value}
            aria-label={o.label}
            onChange={() => onChange(o.value)}
          />
          {o.content}
        </label>
      ))}
    </div>
  )
}
