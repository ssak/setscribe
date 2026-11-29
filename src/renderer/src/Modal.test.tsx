// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { Modal } from './Modal'

describe('Modal', () => {
  it('opens as a modal named by its heading', () => {
    const showModal = vi.spyOn(HTMLDialogElement.prototype, 'showModal')
    render(
      <Modal title="Album title" onCancel={vi.fn()}>
        <p>Body</p>
      </Modal>
    )
    expect(showModal).toHaveBeenCalledOnce()
    expect(screen.getByRole('dialog', { name: 'Album title' })).toHaveTextContent('Body')
    showModal.mockRestore()
  })

  it('leaves closing to its owner on Escape', () => {
    const onCancel = vi.fn()
    render(
      <Modal title="t" onCancel={onCancel}>
        x
      </Modal>
    )
    const dialog = screen.getByRole('dialog')
    const cancel = new Event('cancel', { cancelable: true })
    fireEvent(dialog, cancel)
    expect(onCancel).toHaveBeenCalledOnce()
    expect(cancel.defaultPrevented).toBe(true)
    expect(dialog).toHaveAttribute('open')
  })
})
