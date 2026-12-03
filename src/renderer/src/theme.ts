// The colour theme: dark ("stage") by default, or light. The choice is kept
// in this window's local storage, so it's remembered between runs.

import { useState } from 'react'

/** The two colour themes. */
export type Theme = 'dark' | 'light'

/** The local storage key that holds the chosen theme. */
export const THEME_KEY = 'setscribe.theme'

/**
 * Reads the remembered theme.
 *
 * @returns The theme chosen before, or dark if none was (or storage can't be read).
 */
export function loadTheme(): Theme {
  try {
    return localStorage.getItem(THEME_KEY) === 'light' ? 'light' : 'dark'
  } catch {
    return 'dark'
  }
}

/**
 * Shows the page in a theme.
 *
 * @param theme - The theme to show.
 */
export function applyTheme(theme: Theme): void {
  document.documentElement.dataset.theme = theme
}

/**
 * Shows the page in a theme and remembers it. If storage can't be written,
 * the theme still applies for this run.
 *
 * @param theme - The theme chosen.
 */
export function saveTheme(theme: Theme): void {
  applyTheme(theme)
  try {
    localStorage.setItem(THEME_KEY, theme)
  } catch {
    // Not remembered; nothing else to do.
  }
}

/**
 * The current theme and a way to change it (applied and remembered).
 *
 * @returns The theme, and a setter.
 */
export function useTheme(): [Theme, (theme: Theme) => void] {
  const [theme, setTheme] = useState<Theme>(loadTheme)
  return [
    theme,
    (next) => {
      saveTheme(next)
      setTheme(next)
    }
  ]
}
