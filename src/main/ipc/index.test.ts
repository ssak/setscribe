// IPC: Registering the channels, the API key and recent folders.
// Shared setup (Electron and the services mocked) is in test-utils/ipc-harness.ts.
import { dir, invoke, m, pickFolder } from '../test-utils/ipc-harness'
import { mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { makeFlac } from '../test-utils/flac-fixture'

describe('registerIpcHandlers', () => {
  it('registers every IPC channel', () => {
    expect([...m.handlers.keys()].sort()).toEqual([
      'audio:cancel-convert',
      'audio:convert',
      'audio:open-recent',
      'audio:output-folder',
      'audio:pick-folder',
      'audio:pick-output-folder',
      'audio:pick-setlist',
      'audio:recent-folders',
      'audio:rename',
      'audio:rescan',
      'audio:write',
      'etree:count-year',
      'etree:find-artists',
      'etree:open',
      'etree:open-source',
      'etree:shows',
      'etree:year-range',
      'key:remove',
      'key:save',
      'key:status',
      'setlist:count-year',
      'setlist:find-artists',
      'setlist:open',
      'setlist:save-text',
      'setlist:shows',
      'setlist:year-range'
    ])
  })
})

describe('API key', () => {
  const saved = { source: 'saved', encrypted: true }

  it('key:status reports where the key comes from', async () => {
    m.keys.status.mockReturnValueOnce({ source: 'environment', encrypted: false })
    await expect(invoke('key:status')).resolves.toEqual({
      source: 'environment',
      encrypted: false
    })
  })

  it('key:save checks the key (trimmed) with setlist.fm, then saves it', async () => {
    m.keys.save.mockResolvedValueOnce(saved)
    await expect(invoke('key:save', '  abc-123 ')).resolves.toEqual(saved)
    expect(m.verifyKey).toHaveBeenCalledWith('abc-123')
    expect(m.keys.save).toHaveBeenCalledWith('abc-123')
    expect(m.verifyKey.mock.invocationCallOrder[0]).toBeLessThan(
      m.keys.save.mock.invocationCallOrder[0]
    )
  })

  it('key:save doesn’t save a key setlist.fm rejects', async () => {
    m.verifyKey.mockRejectedValueOnce(new Error('setlist.fm rejected the API key.'))
    await expect(invoke('key:save', 'bad')).rejects.toThrow('setlist.fm rejected the API key.')
    expect(m.keys.save).not.toHaveBeenCalled()
  })

  it.each([
    ['', 'Enter your setlist.fm API key.'],
    ['   ', 'Enter your setlist.fm API key.'],
    ['two words', 'A setlist.fm API key has no spaces in it.'],
    ['x'.repeat(101), 'That’s too long to be a setlist.fm API key.']
  ])('key:save refuses %j', async (key, message) => {
    await expect(invoke('key:save', key)).rejects.toThrow(message)
    expect(m.verifyKey).not.toHaveBeenCalled()
  })

  it('key:remove deletes the saved key', async () => {
    m.keys.remove.mockResolvedValueOnce({ source: null, encrypted: false })
    await expect(invoke('key:remove')).resolves.toEqual({ source: null, encrypted: false })
  })
})

describe('recent folders', () => {
  it('lists folders picked before, and starts the next picker beside the last one', async () => {
    expect(await invoke('audio:recent-folders')).toEqual([])
    expect(m.showOpenDialog.mock.calls.length).toBe(0)
    await pickFolder()
    expect(m.showOpenDialog.mock.calls[0][1].defaultPath).toBeUndefined()
    expect(await invoke('audio:recent-folders')).toEqual([dir])
    await pickFolder()
    expect(m.showOpenDialog.mock.calls[1][1].defaultPath).toBe(join(dir, '..'))
  })

  it('reopens a recent folder without the picker, which can then be written to', async () => {
    await writeFile(join(dir, '01.flac'), makeFlac().file)
    await pickFolder()
    m.showOpenDialog.mockClear()
    const opened = (await invoke('audio:open-recent', dir)) as { folder: string; files: unknown[] }
    expect(opened.folder).toBe(dir)
    expect(opened.files).toHaveLength(1)
    expect(m.showOpenDialog).not.toHaveBeenCalled()
    await expect(
      invoke('audio:write', { folder: dir, files: [{ file: '01.flac', tags: { TITLE: 'T' } }] })
    ).resolves.toEqual([{ file: '01.flac', ok: true }])
  })

  it('says when a recent folder has since been removed', async () => {
    const show = join(dir, 'show')
    await mkdir(show)
    m.showOpenDialog.mockResolvedValueOnce({ canceled: false, filePaths: [show] })
    await invoke('audio:pick-folder')
    await rm(show, { recursive: true })
    expect(await invoke('audio:recent-folders')).toEqual([])
    await expect(invoke('audio:open-recent', show)).rejects.toThrow(
      `The folder “${show}” can’t be found any more.`
    )
  })

  it('refuses to open a folder that wasn’t picked before', async () => {
    await expect(invoke('audio:open-recent', tmpdir())).rejects.toThrow(
      'That folder isn’t in the recent list'
    )
    await expect(invoke('audio:open-recent', '')).rejects.toThrow()
  })
})
