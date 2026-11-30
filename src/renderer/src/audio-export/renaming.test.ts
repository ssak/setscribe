import { describe, expect, it } from 'vitest'
import type { AudioFileInfo } from '../../../shared/types'
import type { PairedRow } from './pairing'
import { planRenames } from './renaming'

/**
 * A paired row with just what renaming needs.
 *
 * @param name - The file's name.
 * @param track - Its track number.
 * @param title - Its new title.
 * @returns The row.
 */
function row(name: string, track: string, title: string): PairedRow {
  return {
    file: { name },
    track: { id: 1, title, track: 1, disc: 1 },
    newTags: { TRACKNUMBER: track, TITLE: title, ARTIST: 'GD' } as PairedRow['newTags']
  }
}

const P = '<track number> <track name>'

describe('planRenames', () => {
  it('lists each paired file’s new name, and which ones change', () => {
    const rows = [row('a.flac', '1', 'One'), row('02 Two.flac', '2', 'Two')]
    const plan = planRenames(
      P,
      rows,
      rows.map((r) => r.file)
    )
    expect(plan.preview).toEqual([
      { from: 'a.flac', to: '01 One.flac' },
      { from: '02 Two.flac', to: '02 Two.flac' }
    ])
    expect(plan.renames).toEqual([{ from: 'a.flac', to: '01 One.flac' }])
    expect(plan.problem).toBeUndefined()
  })

  it('passes on a pattern’s problem', () => {
    expect(planRenames('<nope>', [], []).problem).toMatch(/isn’t a field/)
  })

  it('refuses an empty name', () => {
    expect(planRenames('<track name>', [row('a.flac', '1', '??')], []).problem).toBe(
      '“a.flac” would get an empty name.'
    )
  })

  it('refuses two files getting the same name, ignoring case', () => {
    const rows = [row('a.flac', '1', 'One'), row('b.flac', '1', 'ONE')]
    expect(planRenames(P, rows, []).problem).toMatch(/Two files would be named “01 ONE.flac”/)
  })

  it('refuses a name that another file in the folder already has', () => {
    const rows = [row('a.flac', '1', 'One')]
    const files: AudioFileInfo[] = [{ name: 'a.flac' }, { name: '01 one.flac' }]
    expect(planRenames(P, rows, files).problem).toBe(
      '“01 one.flac” is already in the folder, so “a.flac” can’t take its name.'
    )
  })

  it('allows a change of case, and a name freed by another rename', () => {
    const rows = [
      row('01 one.flac', '1', 'One'),
      row('01 One.flac'.replace('01 One', 'x'), '2', 'Two')
    ]
    const files = rows.map((r) => r.file)
    expect(planRenames(P, rows, files).problem).toBeUndefined()
  })
})
