import type { IpcMainInvokeEvent } from 'electron'
import { describe, expect, it, vi } from 'vitest'
import { DEFAULT_BAND } from '../../shared/defaults'

const handlers = vi.hoisted(() => new Map<string, (...args: unknown[]) => unknown>())
vi.mock('electron', () => ({
  ipcMain: {
    handle: (channel: string, fn: (...args: unknown[]) => unknown) => handlers.set(channel, fn)
  }
}))

const { handle, runHandler } = await import('./handle')
const event = {} as IpcMainInvokeEvent

describe('runHandler', () => {
  it('wraps the handler’s value', async () => {
    expect(
      await runHandler('setlist:count-year', async () => 60, event, [DEFAULT_BAND.mbid, 1977])
    ).toEqual({
      ok: true,
      value: 60
    })
  })

  it('passes the checked arguments to the handler', async () => {
    const handler = vi.fn(() => 1)
    await runHandler('setlist:count-year', handler, event, [DEFAULT_BAND.mbid, 1977])
    expect(handler).toHaveBeenCalledWith(event, DEFAULT_BAND.mbid, 1977)
  })

  it('turns invalid arguments into a message without calling the handler', async () => {
    const handler = vi.fn()
    expect(
      await runHandler('setlist:count-year', handler, event, [DEFAULT_BAND.mbid, 'x'])
    ).toEqual({
      ok: false,
      message: 'That isn’t a valid year.'
    })
    expect(handler).not.toHaveBeenCalled()
  })

  it('turns a thrown Error into its message', async () => {
    const result = await runHandler(
      'audio:rescan',
      () => {
        throw new Error('EACCES: permission denied')
      },
      event,
      []
    )
    expect(result).toEqual({ ok: false, message: 'EACCES: permission denied' })
  })

  it('turns anything else thrown into text', async () => {
    const result = await runHandler('audio:rescan', () => Promise.reject('plain string'), event, [])
    expect(result).toEqual({ ok: false, message: 'plain string' })
  })
})

describe('handle', () => {
  it('registers a handler that returns results instead of throwing', async () => {
    handle('audio:rescan', () => {
      throw new Error('boom')
    })
    expect(await handlers.get('audio:rescan')!(event)).toEqual({ ok: false, message: 'boom' })
  })
})
