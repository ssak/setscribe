// The header button that switches between the dark and light themes.

import { MoonIcon, SunIcon } from './icons'
import type { Theme } from './theme'

interface Props {
  /** The current theme. */
  theme: Theme
  /** Called with the other theme. */
  onChange: (theme: Theme) => void
}

/**
 * Switches between the dark and light themes: one quiet header button that
 * shows the theme it switches to (a sun in the dark theme, a moon in the
 * light one).
 *
 * @param props - The component's props.
 * @param props.theme - The current theme.
 * @param props.onChange - Called with the other theme.
 * @returns The button.
 */
export function ThemeSwitch({ theme, onChange }: Props): React.JSX.Element {
  const next: Theme = theme === 'dark' ? 'light' : 'dark'
  const label = `Switch to ${next} theme`
  return (
    <button
      type="button"
      className="header-control"
      aria-label={label}
      title={label}
      onClick={() => onChange(next)}
    >
      {next === 'light' ? <SunIcon size={16} /> : <MoonIcon size={16} />}
    </button>
  )
}
