// @vitest-environment jsdom
// The inbox on its own: its label and badge, and the running rip (the rest is
// tested through the app in App.convert.test.tsx).
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { RipInbox } from './RipInbox'
import type { ConversionNotice, RunningConversion } from './useBackgroundConversion'

/**
 * Makes finished rips.
 *
 * @param count - How many.
 * @returns The notices.
 */
function notices(count: number): ConversionNotice[] {
  return Array.from({ length: count }, (_, i) => ({
    id: i + 1,
    folder: '/cd',
    label: `cd${i + 1}`,
    audioCd: true,
    kind: 'done' as const,
    outcome: { results: [], savedIn: `/music/cd${i + 1}` }
  }))
}

const running: RunningConversion = {
  folder: '/cd',
  label: 'gd84',
  audioCd: true,
  done: 1,
  total: 3,
  file: 'Track02.cda',
  cancelling: false
}

/**
 * Renders the inbox.
 *
 * @param props - Overrides.
 * @returns How to re-render it and the callbacks.
 */
function show(props: Partial<Parameters<typeof RipInbox>[0]> = {}) {
  const onShowRunning = vi.fn()
  const all = {
    running: null,
    onShowRunning,
    notices: [],
    onOpen: vi.fn(),
    onDismiss: vi.fn(),
    ...props
  }
  const { rerender } = render(<RipInbox {...all} />)
  return {
    onShowRunning,
    rerender: (more: Partial<Parameters<typeof RipInbox>[0]>) =>
      rerender(<RipInbox {...all} {...more} />)
  }
}

describe('RipInbox', () => {
  it.each([
    [0, 'Rips', ''],
    [3, 'Rips: 3 waiting', '3'],
    [99, 'Rips: 99 waiting', '99'],
    [100, 'Rips: 100 waiting', '99+']
  ])('with %i waiting, is labelled “%s” and shows “%s”', (count, label, badge) => {
    show({ notices: notices(count) })
    const button = screen.getByRole('button', { name: label })
    expect(button).toHaveTextContent(badge === '' ? /^$/ : badge)
  })

  it('opens by itself when a rip starts, and shows it first; a click shows its progress', async () => {
    const view = show({ notices: notices(1) })
    expect(screen.queryByRole('region', { name: 'Rips' })).toBeNull()
    view.rerender({ running })
    const button = screen.getByRole('button', { name: 'Rips: 1 waiting, 1 in progress' })
    // The badge counts only finished rips.
    expect(button).toHaveTextContent('1')
    const list = screen.getByRole('region', { name: 'Rips' })
    expect(list).toHaveTextContent('Ripping gd84: track 2 of 3…')
    await userEvent.setup().click(screen.getByRole('button', { name: /^Ripping gd84/ }))
    expect(view.onShowRunning).toHaveBeenCalled()
    expect(screen.queryByRole('region', { name: 'Rips' })).toBeNull()
    // It doesn't reopen while the same rip goes on.
    view.rerender({ running: { ...running, done: 2 } })
    expect(screen.queryByRole('region', { name: 'Rips' })).toBeNull()
  })

  it('says when the running rip is being cancelled', () => {
    const view = show()
    view.rerender({ running: { ...running, cancelling: true } })
    expect(screen.getByRole('region', { name: 'Rips' })).toHaveTextContent('Cancelling gd84…')
    expect(screen.getByRole('region', { name: 'Rips' })).not.toHaveTextContent('Nothing waiting')
  })

  it('speaks of files for a conversion that isn’t an audio CD', async () => {
    show({
      notices: [
        {
          id: 1,
          folder: '/cd',
          label: 'gd84',
          audioCd: false,
          kind: 'done',
          outcome: {
            results: [{ file: 'a.shn', ok: true, output: 'a.flac' }],
            savedIn: '/music/gd84'
          }
        }
      ]
    })
    await userEvent.setup().click(screen.getByRole('button', { name: /^Rips/ }))
    expect(screen.getByRole('region', { name: 'Rips' })).toHaveTextContent(
      'Converted 1 file. Saved in gd84/.'
    )
  })
})
