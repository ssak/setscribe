import { describe, expect, it } from 'vitest'
import type { AudioFileInfo } from '../../../shared/types'
import type { EditableAlbum } from '../album'
import { autoPair, buildRows, differs, filesToWrite, type PairedRow } from './pairing'

const album: EditableAlbum = {
  albumTitle: 'A',
  artist: 'Grateful Dead',
  albumArtist: 'Grateful Dead',
  date: '1977-05-08',
  tracks: [
    { id: 7, title: 'Minglewood', track: 1, disc: 1 },
    { id: 3, title: 'Loser', track: 2, disc: 1 }
  ]
}
const files: AudioFileInfo[] = [
  { name: '01.flac', trackNumber: 1, tags: { TITLE: ['Minglewood'] } },
  { name: '02.flac', trackNumber: 2, tags: {} },
  { name: 'extra.flac' }
]

describe('autoPair', () => {
  it('pairs by track number and returns track ids, the method and a count', () => {
    expect(autoPair(files, album.tracks)).toEqual({
      assignment: { '01.flac': 7, '02.flac': 3, 'extra.flac': null },
      source: 'files',
      count: 2
    })
  })
})

describe('buildRows', () => {
  it('gives each paired file its track and new values, and leaves others bare', () => {
    const rows = buildRows(files, { '01.flac': 7, '02.flac': null, gone: 9 }, album)
    expect(rows.map((r) => [r.file.name, r.track?.id, r.newTags?.TITLE])).toEqual([
      ['01.flac', 7, 'Minglewood'],
      ['02.flac', undefined, undefined],
      ['extra.flac', undefined, undefined]
    ])
  })

  it('treats a pairing to a deleted track as unpaired', () => {
    expect(buildRows(files, { '01.flac': 99 }, album)[0].track).toBeUndefined()
  })
})

describe('differs and filesToWrite', () => {
  const paired = buildRows(files, { '01.flac': 7, '02.flac': 3 }, album).filter(
    (r): r is PairedRow => !!r.newTags
  )

  it('compares new values with the file’s current ones', () => {
    expect(differs(paired[0], 'TITLE')).toBe(false)
    expect(differs(paired[0], 'ARTIST')).toBe(true)
  })

  it('lists only selected fields, and leaves out files with none', () => {
    const selected = new Set(['01.flac|TITLE', '01.flac|DATE'])
    expect(filesToWrite(paired, (f, k) => selected.has(`${f}|${k}`))).toEqual([
      { file: '01.flac', tags: { TITLE: 'Minglewood', DATE: '1977-05-08' } }
    ])
  })
})
