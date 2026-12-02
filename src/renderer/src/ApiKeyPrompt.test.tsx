// @vitest-environment jsdom
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ApiKeyStatus } from '../../shared/types'
import { ApiKeyPrompt, type KeyPromptReason } from './ApiKeyPrompt'
import { deferred, mockApi } from './test-utils/api-mock'

let mock: ReturnType<typeof mockApi>
beforeEach(() => {
  mock = mockApi()
})

const none: ApiKeyStatus = { source: null, encrypted: false }
const saved: ApiKeyStatus = { source: 'saved', encrypted: true }

function show(reason: KeyPromptReason, status: ApiKeyStatus | null = none) {
  const onDone = vi.fn()
  const onCancel = vi.fn()
  render(<ApiKeyPrompt reason={reason} status={status} onDone={onDone} onCancel={onCancel} />)
  return { onDone, onCancel, user: userEvent.setup() }
}

describe('ApiKeyPrompt', () => {
  it('explains that a key is needed, with a link to apply for one', () => {
    show('missing')
    expect(screen.getByRole('dialog', { name: 'setlist.fm API key' })).toBeInTheDocument()
    expect(screen.getByText(/Searching setlist.fm needs your own API key/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'apply for one on setlist.fm' })).toHaveAttribute(
      'href',
      'https://www.setlist.fm/settings/api'
    )
    expect(screen.getByRole('button', { name: 'Not now' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Remove saved key' })).toBeNull()
  })

  it('says when the saved key was rejected', () => {
    show('rejected', saved)
    expect(screen.getByText(/rejected the saved API key/)).toBeInTheDocument()
  })

  it('says when the key comes from the environment', () => {
    show('change', { source: 'environment', encrypted: false })
    expect(screen.getByText(/environment variable/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument()
  })

  it.each([
    [true, /encrypted with your system’s protection/],
    [false, /no keyring to encrypt it with/]
  ])('describes a saved key (encrypted: %s)', (encrypted, text) => {
    show('change', { source: 'saved', encrypted })
    expect(screen.getByText(text)).toBeInTheDocument()
  })

  it('asks for a key when changing with none in use, or before the status is known', () => {
    show('change', null)
    expect(screen.getByText(/Searching setlist.fm needs your own API key/)).toBeInTheDocument()
  })

  it('checks and saves the key, trimmed, then reports the new status', async () => {
    const pending = deferred<ApiKeyStatus>()
    mock.api.key.save.mockReturnValueOnce(pending.promise)
    const { onDone, user } = show('missing')
    const save = screen.getByRole('button', { name: 'Check and save' })
    expect(save).toBeDisabled()

    await user.type(screen.getByLabelText('API key'), '  abc-123 ')
    await user.click(save)
    expect(mock.api.key.save).toHaveBeenCalledWith('abc-123')
    expect(screen.getByRole('button', { name: 'Checking…' })).toBeDisabled()
    expect(screen.getByLabelText('API key')).toBeDisabled()

    pending.resolve(saved)
    await vi.waitFor(() => expect(onDone).toHaveBeenCalledWith(saved))
  })

  it('shows why a key wasn’t saved, and lets you try again', async () => {
    mock.api.key.save.mockRejectedValueOnce(new Error('setlist.fm rejected the API key.'))
    const { onDone, user } = show('missing')
    await user.type(screen.getByLabelText('API key'), 'bad')
    await user.keyboard('{Enter}')
    expect(await screen.findByRole('alert')).toHaveTextContent('setlist.fm rejected the API key.')
    expect(onDone).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Check and save' })).toBeEnabled()
  })

  it('doesn’t submit a blank key', async () => {
    const { user } = show('missing')
    await user.type(screen.getByLabelText('API key'), '   {Enter}')
    expect(mock.api.key.save).not.toHaveBeenCalled()
  })

  it('removes a saved key', async () => {
    mock.api.key.remove.mockResolvedValueOnce(none)
    const { onDone, user } = show('change', saved)
    await user.click(screen.getByRole('button', { name: 'Remove saved key' }))
    await vi.waitFor(() => expect(onDone).toHaveBeenCalledWith(none))
  })

  it('cancels without saving', async () => {
    const { onCancel, user } = show('missing')
    await user.click(screen.getByRole('button', { name: 'Not now' }))
    expect(onCancel).toHaveBeenCalledOnce()
  })
})
