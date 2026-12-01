// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { TitlePrompt } from './TitlePrompt'

function setup(issues: string[] = ['There’s no state for this venue.']): {
  onConfirm: ReturnType<typeof vi.fn>
  onCancel: ReturnType<typeof vi.fn>
} {
  const onConfirm = vi.fn()
  const onCancel = vi.fn()
  render(
    <TitlePrompt
      initial="1972-04-07 Wembley - London"
      issues={issues}
      onConfirm={onConfirm}
      onCancel={onCancel}
    />
  )
  return { onConfirm, onCancel }
}

describe('TitlePrompt', () => {
  it('opens as a modal dialog', () => {
    const showModal = vi.spyOn(HTMLDialogElement.prototype, 'showModal')
    setup()
    expect(showModal).toHaveBeenCalledOnce()
    expect(screen.getByRole('dialog')).toHaveAttribute('open')
  })

  it('explains why the title needs checking and prefills the suggestion', () => {
    setup(['No state.', 'Unknown venue.'])
    expect(screen.getByText(/doesn’t fit the format/)).toBeInTheDocument()
    expect(screen.getAllByRole('listitem').map((li) => li.textContent)).toEqual([
      'No state.',
      'Unknown venue.'
    ])
    expect(screen.getByRole('textbox', { name: 'Album title' })).toHaveValue(
      '1972-04-07 Wembley - London'
    )
  })

  it('shows just the format when there are no issues (plain edit)', () => {
    setup([])
    expect(screen.queryByRole('list')).not.toBeInTheDocument()
    expect(screen.getByText(/^Format:/)).toBeInTheDocument()
  })

  it('confirms the trimmed title', async () => {
    const user = userEvent.setup()
    const { onConfirm } = setup()
    const input = screen.getByRole('textbox', { name: 'Album title' })
    await user.clear(input)
    await user.type(input, '  1972-04-07 Wembley Empire Pool - London, England  ')
    await user.click(screen.getByRole('button', { name: 'Use this title' }))
    expect(onConfirm).toHaveBeenCalledWith('1972-04-07 Wembley Empire Pool - London, England')
  })

  it('confirms with the Enter key', async () => {
    const user = userEvent.setup()
    const { onConfirm } = setup()
    await user.type(screen.getByRole('textbox', { name: 'Album title' }), '{Enter}')
    expect(onConfirm).toHaveBeenCalledWith('1972-04-07 Wembley - London')
  })

  it('will not confirm a blank title', async () => {
    const user = userEvent.setup()
    const { onConfirm } = setup()
    const input = screen.getByRole('textbox', { name: 'Album title' })
    await user.clear(input)
    await user.type(input, '   ')
    expect(screen.getByRole('button', { name: 'Use this title' })).toBeDisabled()
    fireEvent.submit(input.closest('form')!)
    expect(onConfirm).not.toHaveBeenCalled()
  })

  it('cancels with the Cancel button', async () => {
    const user = userEvent.setup()
    const { onCancel, onConfirm } = setup()
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(onCancel).toHaveBeenCalledOnce()
    expect(onConfirm).not.toHaveBeenCalled()
  })

  it('cancels with Escape (the dialog’s cancel event) and keeps itself open for React to close', () => {
    const { onCancel } = setup()
    const dialog = screen.getByRole('dialog')
    const cancel = new Event('cancel', { cancelable: true })
    fireEvent(dialog, cancel)
    expect(onCancel).toHaveBeenCalledOnce()
    expect(cancel.defaultPrevented).toBe(true)
  })
})
