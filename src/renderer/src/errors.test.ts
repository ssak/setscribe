import { describe, expect, it } from 'vitest'
import { cleanError } from './errors'

describe('cleanError', () => {
  it('strips Electron’s IPC wrapper from error messages', () => {
    const err = new Error("Error invoking remote method 'setlist:lookup': Error: No setlist found")
    expect(cleanError(err)).toBe('No setlist found')
  })

  it('strips the wrapper when the inner error has no "Error:" prefix', () => {
    const err = new Error("Error invoking remote method 'audio:write': boom")
    expect(cleanError(err)).toBe('boom')
  })

  it('leaves ordinary error messages alone', () => {
    expect(cleanError(new Error('Permission denied'))).toBe('Permission denied')
  })

  it('handles thrown values that are not Errors', () => {
    expect(cleanError('plain string')).toBe('plain string')
    expect(cleanError(42)).toBe('42')
    expect(cleanError(undefined)).toBe('undefined')
  })
})
