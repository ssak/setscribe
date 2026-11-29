import { MoonIcon, SunIcon } from './icons'
import { SegmentedControl } from './SegmentedControl'
import type { Theme } from './theme'

interface Props {
  theme: Theme
  onChange: (theme: Theme) => void
}

/**
 * Chooses the dark or light theme: two small round icon buttons.
 *
 * @param props - The component's props.
 * @param props.theme - The current theme.
 * @param props.onChange - Called with the theme chosen.
 * @returns The switch.
 */
export function ThemeSwitch({ theme, onChange }: Props): React.JSX.Element {
  return (
    <SegmentedControl
      label="Theme"
      name="theme"
      variant="icon"
      value={theme}
      onChange={onChange}
      options={[
        {
          value: 'dark',
          content: <MoonIcon size={14} />,
          label: 'Dark theme',
          title: 'Dark theme'
        },
        {
          value: 'light',
          content: <SunIcon size={14} />,
          label: 'Light theme',
          title: 'Light theme'
        }
      ]}
    />
  )
}
