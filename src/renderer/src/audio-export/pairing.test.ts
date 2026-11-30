import { describe, expect, it } from 'vitest'
import type { AudioFileInfo } from '../../../shared/types'
import type { EditableAlbum } from '../album'
import {
  buildRows,
  cellsFor,
  defaultCells,
  describeNumber,
  differs,
  filesToWrite,
  nextPlayable,
  titleMismatch,
  writeSummary,
  type PairedRow
} from './pairing'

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

describe('buildRows', () => {
  it('pairs files with tracks by position, leaving extra files bare', () => {
    const rows = buildRows(files, album)
    expect(rows.map((r) => [r.file.name, r.track?.id, r.newTags?.TITLE])).toEqual([
      ['01.flac', 7, 'Minglewood'],
      ['02.flac', 3, 'Loser'],
      ['extra.flac', undefined, undefined]
    ])
  })

  it('ignores the files’ own track numbers', () => {
    const swapped = [files[1], files[0]]
    expect(buildRows(swapped, album).map((r) => [r.file.name, r.newTags?.TRACKNUMBER])).toEqual([
      ['02.flac', '1'],
      ['01.flac', '2']
    ])
  })

  it('keeps an unreadable file’s place but doesn’t write it', () => {
    const rows = buildRows([{ name: 'bad.flac', error: 'boom' }, files[1]], album)
    expect(rows[0]).toEqual({ file: { name: 'bad.flac', error: 'boom' }, track: album.tracks[0] })
    expect(rows[1].track?.id).toBe(3)
  })

  it('pairs nothing when there are no tracks', () => {
    expect(buildRows(files, { ...album, tracks: [] }).every((r) => !r.track)).toBe(true)
  })
})

describe('titleMismatch', () => {
  const track = album.tracks[0]

  it('flags a file titled as a different song', () => {
    expect(titleMismatch({ name: 'a', title: 'Loser' }, track)).toBe(true)
  })

  it('accepts a similar title', () => {
    expect(titleMismatch({ name: 'a', title: 'minglewood blues' }, track)).toBe(false)
  })

  it('never flags a track marked as not a song', () => {
    expect(titleMismatch({ name: 'a', title: 'tuning' }, { ...track, notSong: true })).toBe(false)
  })

  it('doesn’t flag files with no title, unreadable files, or no track', () => {
    expect(titleMismatch({ name: 'a' }, track)).toBe(false)
    expect(titleMismatch({ name: 'a', title: '  ' }, track)).toBe(false)
    expect(titleMismatch({ name: 'a', title: 'Loser', error: 'x' }, track)).toBe(false)
    expect(titleMismatch({ name: 'a', title: 'Loser' }, undefined)).toBe(false)
  })
})

describe('describeNumber', () => {
  it('shows the disc and track, the track alone, or a dash', () => {
    expect(describeNumber({ name: 'a', trackNumber: 3, discNumber: 1 })).toBe('d1 t3')
    expect(describeNumber({ name: 'a', trackNumber: 3 })).toBe('t3')
    expect(describeNumber({ name: 'a' })).toBe('—')
  })
})

describe('differs and filesToWrite', () => {
  const paired = buildRows(files, album).filter((r): r is PairedRow => !!r.newTags)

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

describe('cellsFor', () => {
  it('lists every field of every file, file by file', () => {
    const cells = cellsFor(['a.flac', 'b.flac'])
    expect(cells).toHaveLength(18)
    expect(cells[0]).toEqual({ file: 'a.flac', key: 'TITLE' })
    expect(cells[9].file).toBe('b.flac')
  })
})

describe('defaultCells', () => {
  const keys = (cells: { file: string; key: string }[], file: string): string[] =>
    cells.filter((c) => c.file === file).map((c) => c.key)

  it('ticks every field, except the album and date of a file that already has them', () => {
    const cells = defaultCells([
      { name: 'set.flac', tags: { ALBUM: ['My title'], DATE: ['1977-05-08'] } },
      { name: 'blank.flac', tags: { ALBUM: ['  '], DATE: [''] } },
      { name: 'none.flac', tags: {} },
      { name: 'unread.flac' }
    ])
    expect(keys(cells, 'set.flac')).toHaveLength(7)
    expect(keys(cells, 'set.flac')).not.toContain('ALBUM')
    expect(keys(cells, 'set.flac')).not.toContain('DATE')
    for (const f of ['blank.flac', 'none.flac', 'unread.flac']) {
      expect(keys(cells, f)).toEqual(expect.arrayContaining(['ALBUM', 'DATE']))
    }
  })
})

describe('writeSummary', () => {
  const paired = buildRows(files, album).filter((r): r is PairedRow => !!r.newTags)

  it('counts the selected fields and those whose value would change', () => {
    const selected = new Set(['01.flac|TITLE', '01.flac|ARTIST', '02.flac|TITLE'])
    const summary = writeSummary(paired, (f, k) => selected.has(`${f}|${k}`))
    expect(summary.files.map((w) => w.file)).toEqual(['01.flac', '02.flac'])
    expect(summary.fieldCount).toBe(3)
    // 01.flac's title is already "Minglewood"; its artist and 02.flac's title change.
    expect(summary.changedCount).toBe(2)
  })

  it('is empty when nothing is selected', () => {
    expect(writeSummary(paired, () => false)).toEqual({ files: [], fieldCount: 0, changedCount: 0 })
  })
})

describe('nextPlayable', () => {
  const folder = [{ name: 'a.flac' }, { name: 'bad.flac', error: 'x' }, { name: 'c.flac' }]

  it('finds the next file that can be read', () => {
    expect(nextPlayable(folder, 'a.flac')).toBe('c.flac')
  })

  it('returns null after the last file, or for a file that isn’t listed', () => {
    expect(nextPlayable(folder, 'c.flac')).toBeNull()
    expect(nextPlayable(folder, 'gone.flac')).toBeNull()
  })
})
