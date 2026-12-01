import { describe, expect, it } from 'vitest'
import { formatMp3tagLines } from './mp3tag'
import type { Album, Track } from './types'

describe('formatMp3tagLines', () => {
  const album = (albumTitle: string, tracks: Track[]): Album => ({
    albumTitle,
    artist: 'Grateful Dead',
    albumArtist: 'Grateful Dead',
    date: '1977-05-08',
    tracks
  })
  const tracks: Track[] = [
    { title: 'Minglewood', track: 1, disc: 1 },
    { title: 'Scarlet Begonias', track: 2, disc: 2 }
  ]

  it('produces one date|album|title|track|disc row per song', () => {
    expect(formatMp3tagLines(album('Album', tracks))).toEqual([
      '1977-05-08|Album|Minglewood|1|1',
      '1977-05-08|Album|Scarlet Begonias|2|2'
    ])
  })

  it('returns no rows for no songs', () => {
    expect(formatMp3tagLines(album('Album', []))).toEqual([])
  })

  it('keeps every row at exactly five columns when a field contains "|"', () => {
    const [row] = formatMp3tagLines(
      album('Live | Loud', [{ title: 'Help!|Slipknot!', track: 1, disc: 1 }])
    )
    expect(row.split('|')).toHaveLength(5)
    expect(row).toBe('1977-05-08|Live / Loud|Help!/Slipknot!|1|1')
  })

  it('keeps each song on one line when a field contains a line break', () => {
    const lines = formatMp3tagLines(
      album('Album', [{ title: 'Jam\r\nreprise', track: 1, disc: 1 }])
    )
    expect(lines).toEqual(['1977-05-08|Album|Jam reprise|1|1'])
  })
})

describe('formatMp3tagLines with edited values', () => {
  it('uses the edited date, not the looked-up one', () => {
    expect(
      formatMp3tagLines({
        albumTitle: 'A',
        artist: 'X',
        albumArtist: 'X',
        date: '1977',
        tracks: [{ title: 'T', track: 1, disc: 1 }]
      })
    ).toEqual(['1977|A|T|1|1'])
  })

  it('uses a track’s own date and album over the album’s', () => {
    expect(
      formatMp3tagLines({
        albumTitle: 'A',
        artist: 'X',
        albumArtist: 'X',
        date: '1977',
        tracks: [
          { title: 'T', track: 1, disc: 1, fields: { DATE: '1978-01-22', ALBUM: 'Bonus' } },
          { title: 'U', track: 2, disc: 1 }
        ]
      })
    ).toEqual(['1978-01-22|Bonus|T|1|1', '1977|A|U|2|1'])
  })
})
