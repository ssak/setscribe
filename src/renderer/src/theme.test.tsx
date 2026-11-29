// @vitest-environment jsdom
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { applyTheme, loadTheme, saveTheme, THEME_KEY, useTheme } from './theme'
import { ThemeSwitch } from './ThemeSwitch'

afterEach(() => {
  localStorage.clear()
  delete document.documentElement.dataset.theme
  vi.restoreAllMocks()
})

describe('theme', () => {
  it('starts dark when nothing was chosen', () => {
    expect(loadTheme()).toBe('dark')
  })

  it('remembers the chosen theme and shows it', () => {
    saveTheme('light')
    expect(localStorage.getItem(THEME_KEY)).toBe('light')
    expect(document.documentElement.dataset.theme).toBe('light')
    expect(loadTheme()).toBe('light')
  })

  it('ignores a value it doesn’t know', () => {
    localStorage.setItem(THEME_KEY, 'purple')
    expect(loadTheme()).toBe('dark')
  })

  it('still works when storage can’t be used', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('denied')
    })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('denied')
    })
    expect(loadTheme()).toBe('dark')
    saveTheme('light')
    expect(document.documentElement.dataset.theme).toBe('light')
  })

  it('applies a theme without remembering it', () => {
    applyTheme('light')
    expect(document.documentElement.dataset.theme).toBe('light')
    expect(localStorage.getItem(THEME_KEY)).toBeNull()
  })
})

/**
 * The switch wired to the real hook, as App uses it.
 *
 * @returns The switch.
 */
function Harness(): React.JSX.Element {
  const [theme, setTheme] = useTheme()
  return <ThemeSwitch theme={theme} onChange={setTheme} />
}

describe('ThemeSwitch', () => {
  it('shows the remembered theme as chosen', () => {
    localStorage.setItem(THEME_KEY, 'light')
    render(<Harness />)
    expect(screen.getByRole('radio', { name: 'Light theme' })).toBeChecked()
    expect(screen.getByRole('radio', { name: 'Dark theme' })).not.toBeChecked()
  })

  it('switches the theme and remembers it', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    expect(screen.getByRole('radio', { name: 'Dark theme' })).toBeChecked()
    await user.click(screen.getByTitle('Light theme'))
    expect(screen.getByRole('radio', { name: 'Light theme' })).toBeChecked()
    expect(document.documentElement.dataset.theme).toBe('light')
    expect(localStorage.getItem(THEME_KEY)).toBe('light')
    await user.click(screen.getByTitle('Dark theme'))
    expect(document.documentElement.dataset.theme).toBe('dark')
    expect(localStorage.getItem(THEME_KEY)).toBe('dark')
  })
})
