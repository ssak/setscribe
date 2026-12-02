// IPC: setlist.fm and etree lookups, and saving the Mp3tag text file.
// Shared setup (Electron and the services mocked) is in test-utils/ipc-harness.ts.
import { ALBUM, GD, dir, invoke, m, request } from '../test-utils/ipc-harness'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

describe('setlist lookups', () => {
  it.each([
    ['setlist:find-artists', ['Phish'], 'findArtists', ['Phish', undefined]],
    ['setlist:find-artists', ['the band', 3], 'findArtists', ['the band', 3]],
    ['setlist:year-range', [GD], 'yearRange', [GD]],
    ['setlist:count-year', [GD, 1977], 'countYear', [GD, 1977]],
    ['setlist:shows', [GD, { year: 1977, month: 5 }], 'shows', [GD, { year: 1977, month: 5 }]],
    ['setlist:shows', [GD, { date: '1977-05-08' }], 'shows', [GD, { date: '1977-05-08' }]],
    ['setlist:open', ['bd60516', 'Grateful Dead'], 'open', ['bd60516', 'Grateful Dead']]
  ] as const)('%s passes its arguments to the service', async (channel, args, fn, expected) => {
    m.setlist[fn].mockResolvedValueOnce('result')
    expect(await invoke(channel, ...args)).toBe('result')
    expect(m.setlist[fn]).toHaveBeenCalledWith(...expected)
  })

  it('sends back the service’s error message, unwrapped', async () => {
    m.setlist.findArtists.mockRejectedValueOnce(
      new Error('No band found on setlist.fm matching "zz".')
    )
    await expect(invoke('setlist:find-artists', 'zz')).rejects.toThrow(
      /^No band found on setlist.fm matching "zz".$/
    )
  })

  it.each([
    ['setlist:find-artists', [42], /expected string/],
    ['setlist:find-artists', ['x', 0], /Too small/],
    ['setlist:find-artists', ['x'.repeat(201)], /Too big/],
    ['setlist:year-range', ['../../etc'], 'That isn’t a valid setlist.fm artist id.'],
    ['setlist:count-year', [GD, 1977.5], 'That isn’t a valid year.'],
    ['setlist:count-year', [GD, 99], 'That isn’t a valid year.'],
    ['setlist:count-year', [GD, '1977'], 'That isn’t a valid year.'],
    ['setlist:shows', [GD, { year: 1977, month: 13 }], 'That isn’t a valid month.'],
    ['setlist:shows', [GD, { year: 1977, month: 1.5 }], 'That isn’t a valid month.'],
    ['setlist:shows', [GD, { date: '1977-02-30' }], 'Use a real date in yyyy-mm-dd form.'],
    ['setlist:shows', [GD, { date: '1977-5-8' }], 'Use a real date in yyyy-mm-dd form.'],
    ['setlist:shows', [GD, {}], 'That isn’t a valid year.'],
    ['setlist:shows', [GD, { year: 1977, extra: 1 }], /Unrecognized key/],
    ['setlist:open', ['../x', 'GD'], 'That isn’t a valid setlist.fm setlist id.'],
    ['setlist:open', ['', 'GD'], 'That isn’t a valid setlist.fm setlist id.']
  ])('%s rejects %j before calling the service', async (channel, args, message) => {
    await expect(invoke(channel, ...args)).rejects.toThrow(message)
    for (const f of Object.values(m.setlist)) expect(f).not.toHaveBeenCalled()
  })
})

describe('etree lookups', () => {
  it.each([
    ['etree:find-artists', [' Phish '], 'findArtists', ['Phish']],
    ['etree:year-range', ['4'], 'yearRange', ['4']],
    ['etree:count-year', ['4', 1990], 'countYear', ['4', 1990]],
    ['etree:shows', ['2', { date: '1977-05-08' }], 'shows', ['2', { date: '1977-05-08' }]],
    ['etree:shows', ['4', { year: 1990, month: 6 }], 'shows', ['4', { year: 1990, month: 6 }]],
    ['etree:open', ['etree-2613', 'Phish'], 'open', ['etree-2613', 'Phish', undefined]],
    ['etree:open', ['etree-2613', 'Phish', 2453], 'open', ['etree-2613', 'Phish', 2453]],
    ['etree:open-source', [2453, 'Phish'], 'openSource', [2453, 'Phish']]
  ] as const)('%s passes its arguments to the service', async (channel, args, fn, expected) => {
    m.etree[fn].mockResolvedValueOnce('result')
    expect(await invoke(channel, ...args)).toBe('result')
    expect(m.etree[fn]).toHaveBeenCalledWith(...expected)
  })

  it.each([
    ['etree:find-artists', ['   '], /Too small/],
    ['etree:find-artists', ['x'.repeat(201)], /Too big/],
    ['etree:year-range', ['../4'], 'That isn’t a valid etreedb.org artist id.'],
    ['etree:count-year', ['4', 99], 'That isn’t a valid year.'],
    ['etree:shows', ['4', { date: '1990-6-5' }], 'Use a real date in yyyy-mm-dd form.'],
    ['etree:open', ['2613', 'Phish'], 'That isn’t a valid etreedb.org show id.'],
    ['etree:open', ['etree-x', 'Phish'], 'That isn’t a valid etreedb.org show id.'],
    ['etree:open', ['etree-2613', 'Phish', 0], /Too small/],
    ['etree:open-source', ['2453', 'Phish'], /expected number/],
    ['etree:open-source', [1.5, 'Phish'], /expected int/]
  ])('%s rejects %j before calling the service', async (channel, args, message) => {
    await expect(invoke(channel, ...args)).rejects.toThrow(message)
    for (const f of Object.values(m.etree)) expect(f).not.toHaveBeenCalled()
  })
})

describe('setlist:save-text', () => {
  it('writes UTF-8 with a BOM and CRLF line endings to the chosen path', async () => {
    const target = join(dir, 'out.txt')
    m.showSaveDialog.mockResolvedValueOnce({ canceled: false, filePath: target })
    expect(await invoke('setlist:save-text', request)).toBe(target)
    const bytes = await readFile(target)
    expect([...bytes.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf])
    expect(bytes.subarray(3).toString('utf8')).toBe(
      [
        `1977-05-08|${ALBUM}|Minglewood|1|1`,
        `1977-05-08|${ALBUM}|Loser|2|1`,
        `1977-05-08|${ALBUM}|Scarlet Begonias|3|2`,
        ''
      ].join('\r\n')
    )
  })

  it('keeps a track’s own date and album (the per-row values reach the main process)', async () => {
    const target = join(dir, 'rows.txt')
    m.showSaveDialog.mockResolvedValueOnce({ canceled: false, filePath: target })
    const [first, ...rest] = request.tracks
    const tracks = [{ ...first, fields: { DATE: '1977-05-09', ALBUM: 'Bonus' } }, ...rest]
    await invoke('setlist:save-text', { ...request, tracks })
    const lines = (await readFile(target, 'utf8')).split('\r\n')
    expect(lines[0]).toBe('\ufeff1977-05-09|Bonus|Minglewood|1|1')
    expect(lines[1]).toBe(`1977-05-08|${ALBUM}|Loser|2|1`)
  })

  it('suggests Documents/<album title>.txt, made safe as renamed files are', async () => {
    m.showSaveDialog.mockResolvedValueOnce({ canceled: true })
    await invoke('setlist:save-text', { ...request, albumTitle: 'AC/DC: "Live" <1979>?' })
    const [win, options] = m.showSaveDialog.mock.calls[0]
    expect(win).toBe(m.window)
    expect(options.defaultPath).toBe(join(m.documents, "AC-DC - 'Live' 1979.txt"))
    expect(options.filters).toEqual([{ name: 'Text files', extensions: ['txt'] }])
  })

  it('falls back to a generic file name when the title has nothing usable', async () => {
    m.showSaveDialog.mockResolvedValueOnce({ canceled: true })
    await invoke('setlist:save-text', { ...request, albumTitle: ' ?*. ' })
    expect(m.showSaveDialog.mock.calls[0][1].defaultPath).toBe(join(m.documents, 'setlist.txt'))
  })

  it('opens the dialog without a parent when the window is gone', async () => {
    m.window = null
    m.showSaveDialog.mockResolvedValueOnce({ canceled: true })
    await invoke('setlist:save-text', request)
    expect(m.showSaveDialog.mock.calls[0]).toHaveLength(1)
  })

  it.each([
    ['cancelled', { canceled: true }],
    ['no path', { canceled: false, filePath: '' }]
  ])('returns null and writes nothing when %s', async (_label, result) => {
    m.showSaveDialog.mockResolvedValueOnce(result)
    expect(await invoke('setlist:save-text', request)).toBeNull()
  })

  it.each([
    ['a missing request', undefined, /expected object/],
    ['a blank album title', { ...request, albumTitle: '  ' }, /album title is required/],
    ['no songs', { ...request, tracks: [] }, /no songs/]
  ])('rejects %s', async (_label, req, message) => {
    await expect(invoke('setlist:save-text', req)).rejects.toThrow(message)
    expect(m.showSaveDialog).not.toHaveBeenCalled()
  })
})
