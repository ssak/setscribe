import { chmod, mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { decodeText, readSetlistFiles } from './setlist-files'
import { useTempDir } from './test-utils/temp-dir'

const dir = useTempDir()

describe('decodeText', () => {
  it('reads UTF-8, and Windows-1252 when it isn’t valid UTF-8', () => {
    expect(decodeText(Buffer.from('Café – ’77', 'utf8'))).toBe('Café – ’77')
    // "Café ’77" in Windows-1252: é is 0xE9, ’ is 0x92.
    expect(decodeText(Buffer.from([0x43, 0x61, 0x66, 0xe9, 0x20, 0x92, 0x37, 0x37]))).toBe(
      'Café ’77'
    )
  })
})

describe('readSetlistFiles', () => {
  it('keeps the text files that list tracks, in name order', async () => {
    await dir.put(
      'b.txt',
      'Grateful Dead\n5/8/77\nBarton Hall\nIthaca, NY\nd1t01 - Minglewood\nd1t02 - Loser'
    )
    await dir.put('a.TXT', '1. Bertha\n2. Sugaree')
    await dir.put('a.shntool.txt', '6:10.08   65286860 B   ---   --   ---xx   flac  gd77d1t01.flac')
    await dir.put('.hidden.txt', '1. Bertha\n2. Sugaree')
    await dir.put('notes.md', '1. Bertha\n2. Sugaree')
    await mkdir(join(dir.path, 'sub.txt'))
    const found = await readSetlistFiles(dir.path)
    expect(found.map((f) => f.name)).toEqual(['a.TXT', 'b.txt'])
    expect(found[1].setlist).toMatchObject({
      date: '1977-05-08',
      venue: 'Barton Hall',
      tracks: [{ title: 'Minglewood' }, { title: 'Loser' }]
    })
  })

  it('skips files too large to be a setlist, and ones it can’t read', async () => {
    await dir.put('big.txt', `1. Bertha\n2. Sugaree\n${'x'.repeat(600 * 1024)}`)
    const locked = await dir.put('locked.txt', '1. Bertha\n2. Sugaree')
    await chmod(locked, 0)
    // Root can read anything; elsewhere the locked file is skipped too.
    const names = (await readSetlistFiles(dir.path)).map((f) => f.name)
    expect(names).not.toContain('big.txt')
    expect(names.length).toBeLessThanOrEqual(1)
  })

  it('finds nothing in a folder that can’t be read', async () => {
    expect(await readSetlistFiles(join(dir.path, 'missing'))).toEqual([])
  })
})
