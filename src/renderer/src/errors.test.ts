import { describe, expect, it } from 'vitest'
import { cleanError } from './errors'

describe('cleanError', () => {
  it('uses an Error’s message', () => {
    expect(cleanError(new Error('No band found on setlist.fm matching "zz".'))).toBe(
      'No band found on setlist.fm matching "zz".'
    )
  })

  it('handles thrown values that are not Errors', () => {
    expect(cleanError('plain string')).toBe('plain string')
    expect(cleanError(42)).toBe('42')
    expect(cleanError(undefined)).toBe('undefined')
  })
})
