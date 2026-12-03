import { describe, expect, it } from 'vitest'
import { checkRequestedFiles } from './requested-files'

describe('checkRequestedFiles', () => {
  const available = new Set(['a.flac', 'b.flac'])
  const notThere = (name: string): string => `"${name}" isn’t here.`

  it('accepts files that are available, each named once', () => {
    expect(() => checkRequestedFiles(['b.flac', 'a.flac'], available, notThere)).not.toThrow()
  })

  it('refuses a file that isn’t available, with the caller’s message', () => {
    expect(() => checkRequestedFiles(['a.flac', 'c.flac'], available, notThere)).toThrow(
      '"c.flac" isn’t here.'
    )
  })

  it('refuses a file named twice', () => {
    expect(() => checkRequestedFiles(['a.flac', 'a.flac'], available, notThere)).toThrow(
      'A file is listed twice.'
    )
  })
})
