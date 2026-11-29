import { MoonIcon, SunIcon } from './icons'
import type { Theme } from './theme'
import styles from './ThemeSwitch.module.css'

interface Props {
  theme: Theme
  onChange: (theme: Theme) => void
}

const OPTIONS: { value: Theme; label: string; Icon: typeof SunIcon }[] = [
  { value: 'dark', label: 'Dark', Icon: MoonIcon },
  { value: 'light', label: 'Light', Icon: SunIcon }
]

/**
 * Chooses the dark or light theme: two small radio buttons shown as icons.
 *
 * @param props - The component's props.
 * @param props.theme - The current theme.
 * @param props.onChange - Called with the theme chosen.
 * @returns The switch.
 */
export function ThemeSwitch({ theme, onChange }: Props): React.JSX.Element {
  return (
    <div className={styles.switch} role="radiogroup" aria-label="Theme">
      {OPTIONS.map(({ value, label, Icon }) => (
        <label
          key={value}
          className={theme === value ? styles.selected : ''}
          title={`${label} theme`}
        >
          <input
            type="radio"
            name="theme"
            value={value}
            checked={theme === value}
            onChange={() => onChange(value)}
            aria-label={`${label} theme`}
          />
          <Icon size={14} />
        </label>
      ))}
    </div>
  )
}
