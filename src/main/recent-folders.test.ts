import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { copyLegacyFile, MAX_RECENT, RecentFolders } from './recent-folders'
import { useTempDir } from './test-utils/temp-dir'

const dir = useTempDir()

/**
 * Makes folders inside the test's temp folder.
 *
 * @param names - Folder names.
 * @returns Their full paths.
 */
async function folders(...names: string[]): Promise<string[]> {
  return Promise.all(
    names.map(async (n) => {
      const path = join(dir.path, n)
      await mkdir(path, { recursive: true })
      return path
    })
  )
}

describe('RecentFolders', () => {
  it('starts empty when nothing is saved', async () => {
    expect(await new RecentFolders(join(dir.path, 'recent.json')).list()).toEqual([])
    expect(await new RecentFolders(null).list()).toEqual([])
  })

  it('puts the latest folder first, without repeats', async () => {
    const [a, b] = await folders('a', 'b')
    const recent = new RecentFolders(null)
    await recent.add(a)
    await recent.add(b)
    await recent.add(a)
    expect(await recent.list()).toEqual([a, b])
    expect(await recent.status(b)).toBe('listed')
    expect(await recent.status(join(dir.path, 'c'))).toBe('unknown')
  })

  it('remembers folders between runs', async () => {
    const file = join(dir.path, 'state', 'recent.json')
    const [a, b] = await folders('a', 'b')
    const first = new RecentFolders(file)
    await first.add(a)
    await first.add(b)
    expect(JSON.parse(await readFile(file, 'utf8'))).toEqual([b, a])
    expect(await new RecentFolders(file).list()).toEqual([b, a])
  })

  it(`keeps only the ${MAX_RECENT} most recent`, async () => {
    const paths = await folders(...Array.from({ length: MAX_RECENT + 2 }, (_, i) => `f${i}`))
    const recent = new RecentFolders(null)
    for (const p of paths) await recent.add(p)
    const listed = await recent.list()
    expect(listed).toHaveLength(MAX_RECENT)
    expect(listed[0]).toBe(paths.at(-1))
  })

  it('leaves out folders that no longer exist, but still knows them', async () => {
    const [a] = await folders('a')
    const gone = join(dir.path, 'gone')
    const recent = new RecentFolders(null)
    await recent.add(gone)
    await recent.add(a)
    expect(await recent.list()).toEqual([a])
    expect(await recent.status(gone)).toBe('gone')
  })

  it('treats a damaged file as empty, and ignores entries that aren’t paths', async () => {
    const [a] = await folders('a')
    const file = await dir.put('recent.json', '{not json')
    expect(await new RecentFolders(file).list()).toEqual([])
    await writeFile(file, JSON.stringify([a, 42, '', null]))
    expect(await new RecentFolders(file).list()).toEqual([a])
    await writeFile(file, JSON.stringify({ a }))
    expect(await new RecentFolders(file).list()).toEqual([])
  })

  it('still remembers folders for this run when saving fails', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const blocker = await dir.put('blocker', 'a file, not a folder')
    const [a] = await folders('a')
    const recent = new RecentFolders(join(blocker, 'recent.json'))
    await recent.add(a)
    expect(await recent.list()).toEqual([a])
    expect(warn).toHaveBeenCalled()
  })
})

describe('copyLegacyFile', () => {
  it('copies the old file when there is no new one', async () => {
    const old = await dir.put('old.json', '["/a"]')
    const file = join(dir.path, 'new', 'recent.json')
    await copyLegacyFile(file, old)
    expect(await readFile(file, 'utf8')).toBe('["/a"]')
  })

  it('leaves an existing new file alone', async () => {
    const old = await dir.put('old.json', '["/a"]')
    const file = await dir.put('recent.json', '["/b"]')
    await copyLegacyFile(file, old)
    expect(await readFile(file, 'utf8')).toBe('["/b"]')
  })

  it('does nothing when there is no old file', async () => {
    const file = join(dir.path, 'recent.json')
    await copyLegacyFile(file, join(dir.path, 'missing.json'))
    await expect(readFile(file, 'utf8')).rejects.toThrow()
  })
})
