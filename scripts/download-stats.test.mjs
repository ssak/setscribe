// Tests for the daily download recorder (scripts/download-stats.mjs).
import { describe, expect, it } from 'vitest'
import {
  dailyDownloads,
  formatCsv,
  parseCsv,
  renderReport,
  snapshotRows,
  upsertSnapshot
} from './download-stats.mjs'

/**
 * Makes a release as the GitHub API lists it.
 *
 * @param {string} tag The tag.
 * @param {Record<string, number>} assets File name → download count.
 * @param {boolean} [draft] Whether it's a draft.
 * @returns {{ tag_name: string, draft: boolean, assets: Array<{ name: string, download_count: number }> }} The release.
 */
function release(tag, assets, draft = false) {
  return {
    tag_name: tag,
    draft,
    assets: Object.entries(assets).map(([name, download_count]) => ({ name, download_count }))
  }
}

describe('download stats', () => {
  it('turns releases into rows, skipping drafts', () => {
    const rows = snapshotRows(
      [release('v2', { 'b.exe': 3 }, true), release('v1', { 'a.exe': 2, 'a.zip': 1 })],
      '2026-12-03'
    )
    expect(rows).toEqual([
      { date: '2026-12-03', tag: 'v1', asset: 'a.exe', downloads: 2 },
      { date: '2026-12-03', tag: 'v1', asset: 'a.zip', downloads: 1 }
    ])
  })

  it('round-trips the CSV, quoting awkward names', () => {
    const rows = [
      { date: '2026-12-03', tag: 'v1', asset: 'a, "b".exe', downloads: 4 },
      { date: '2026-12-03', tag: 'v1', asset: 'c.exe', downloads: 0 }
    ]
    const text = formatCsv(rows)
    expect(text.split('\n')[0]).toBe('date,tag,asset,downloads')
    expect(parseCsv(text)).toEqual(rows)
    expect(parseCsv('')).toEqual([])
  })

  it('replaces a day’s snapshot and keeps days in order', () => {
    const day = (date, n) => ({ date, tag: 'v1', asset: 'a.exe', downloads: n })
    const rows = [day('2026-12-01', 1), day('2026-12-02', 2), day('2026-12-04', 9)]
    expect(upsertSnapshot(rows, [day('2026-12-02', 5)], '2026-12-02')).toEqual([
      day('2026-12-01', 1),
      day('2026-12-02', 5),
      day('2026-12-04', 9)
    ])
    expect(upsertSnapshot(rows, [day('2026-12-03', 3)], '2026-12-03').map((r) => r.date)).toEqual([
      '2026-12-01',
      '2026-12-02',
      '2026-12-03',
      '2026-12-04'
    ])
  })

  it('works out downloads per release per day from running totals', () => {
    const rows = [
      ...snapshotRows([release('v1', { 'a.exe': 5 })], '2026-12-01'),
      ...snapshotRows([release('v2', { 'b.exe': 2 }), release('v1', { 'a.exe': 7 })], '2026-12-02'),
      ...snapshotRows([release('v2', { 'b.exe': 6 }), release('v1', { 'a.exe': 7 })], '2026-12-03')
    ]
    const { dates, tags, daily, totals, firstDate } = dailyDownloads(rows)
    expect(dates).toEqual(['2026-12-03', '2026-12-02', '2026-12-01'])
    expect(tags).toEqual(['v2', 'v1'])
    expect(Object.fromEntries(daily.get('2026-12-03'))).toEqual({ v2: 4, v1: 0 })
    expect(Object.fromEntries(daily.get('2026-12-02'))).toEqual({ v2: 2, v1: 2 })
    expect(Object.fromEntries(daily.get('2026-12-01'))).toEqual({ v1: 5 })
    expect(Object.fromEntries(totals)).toEqual({ v2: 6, v1: 7 })
    expect(firstDate).toBe('2026-12-01')
  })

  it('renders the table, newest day first, leaving days before a release blank', () => {
    const rows = [
      ...snapshotRows([release('v1', { 'a.exe': 5 })], '2026-12-01'),
      ...snapshotRows([release('v2', { 'b.exe': 2 }), release('v1', { 'a.exe': 7 })], '2026-12-02')
    ]
    const report = renderReport(rows)
    expect(report).toContain('| Day | All | v2 | v1 |')
    expect(report).toContain('| 2026-12-02 | 4 | 2 | 2 |')
    expect(report).toContain('| 2026-12-01 | 5 |  | 5 |')
    expect(report).toContain('| **To date** | **9** | **2** | **7** |')
    expect(report).toContain('Tracked since 2026-12-01.')
    expect(report.indexOf('2026-12-02 |')).toBeLessThan(report.indexOf('2026-12-01 |'))
    expect(renderReport(rows, 1)).not.toContain('| 2026-12-01 |')
    expect(renderReport([])).toContain('Nothing recorded yet.')
  })
})
