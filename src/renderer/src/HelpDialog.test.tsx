// @vitest-environment jsdom
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { HELP_TOPICS, versionText } from './help'
import { HelpDialog } from './HelpDialog'
import { HelpTip } from './HelpTip'
import { HelpContext } from './help'

describe('HelpDialog', () => {
  it('shows every topic, with contents links', () => {
    render(<HelpDialog onClose={() => {}} />)
    const dialog = screen.getByRole('dialog', { name: 'Help' })
    const nav = within(dialog).getByRole('navigation', { name: 'Help topics' })
    for (const t of HELP_TOPICS) {
      expect(within(nav).getByRole('button', { name: t.title })).toBeInTheDocument()
      expect(within(dialog).getByRole('region', { name: t.title })).toBeInTheDocument()
    }
    expect(screen.getByRole('link', { name: 'apply for one on setlist.fm' })).toHaveAttribute(
      'href',
      'https://www.setlist.fm/settings/api'
    )
  })

  it('starts with the app’s name, version, license and copyright', () => {
    render(<HelpDialog onClose={() => {}} />)
    const about = screen.getByRole('banner', { name: 'About SetScribe' })
    const lines = within(about).getAllByRole('paragraph')
    expect(lines[0]).toHaveTextContent('SetScribe')
    expect(lines[1]).toHaveTextContent(`Version ${__APP_VERSION__}`)
    expect(
      within(about).getByRole('link', { name: 'GNU General Public License v3 or later' })
    ).toHaveAttribute('href', 'https://www.gnu.org/licenses/gpl-3.0.html')
    expect(about).toHaveTextContent('Copyright © 2026 Steve Sak')
  })

  it('opens at a topic, marked as current, and scrolls to topics from the contents', async () => {
    const scroll = vi.fn()
    Element.prototype.scrollIntoView = scroll
    try {
      render(<HelpDialog topic="lineup" onClose={() => {}} />)
      const lineup = screen.getByRole('region', { name: 'Editing tags' })
      expect(scroll.mock.contexts[0]).toBe(lineup)
      expect(lineup).toHaveClass('current')

      await userEvent.setup().click(screen.getByRole('button', { name: 'Troubleshooting' }))
      expect(scroll.mock.contexts[1]).toBe(screen.getByRole('region', { name: 'Troubleshooting' }))
    } finally {
      delete (Element.prototype as Partial<Element>).scrollIntoView
    }
  })

  it('closes with the Close button', async () => {
    const onClose = vi.fn()
    render(<HelpDialog onClose={onClose} />)
    await userEvent.setup().click(screen.getByRole('button', { name: 'Close' }))
    expect(onClose).toHaveBeenCalledOnce()
  })
})

describe('versionText', () => {
  it('adds the commit in brackets when it’s known', () => {
    expect(versionText('0.4.0', 'b542720')).toBe('Version 0.4.0 (b542720)')
    expect(versionText('0.4.0', '')).toBe('Version 0.4.0')
  })
})

describe('HelpTip', () => {
  it('opens help at its topic without triggering what it sits in', async () => {
    const openHelp = vi.fn()
    const toggled = vi.fn()
    render(
      <HelpContext.Provider value={openHelp}>
        <div onClick={toggled}>
          <HelpTip topic="writing" />
        </div>
      </HelpContext.Provider>
    )
    await userEvent
      .setup()
      .click(screen.getByRole('button', { name: 'Help: Reviewing and writing tags' }))
    expect(openHelp).toHaveBeenCalledWith('writing')
    expect(toggled).not.toHaveBeenCalled()
  })

  it('does nothing outside the app', async () => {
    render(<HelpTip topic="key" />)
    await userEvent.setup().click(screen.getByRole('button', { name: 'Help: setlist.fm API key' }))
  })
})
