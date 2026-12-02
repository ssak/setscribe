// IPC: Converting SHN and other formats to FLAC or MP3.
// Shared setup (Electron and the services mocked) is in test-utils/ipc-harness.ts.
import { dir, event, invoke, m, pickFolder } from '../test-utils/ipc-harness'
import { createHash } from 'node:crypto'
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { makeFlac } from '../test-utils/flac-fixture'
import { makeShn, makeWav, pcmBytes, tone } from '../test-utils/shn-fixture'
import { AudioFolderSession } from '../audio-folder'
import type { ApiKeyStore } from '../api-key'
import type { EtreeService } from '../etree'
import type { SetlistService } from '../setlistfm'
import { registerIpcHandlers } from '.'

describe('audio:convert', () => {
  const samples = tone(600)
  const pcm = createHash('md5').update(pcmBytes(samples)).digest('hex')
  const flac = { format: 'flac', level: 5 }
  const listing = async (path = dir): Promise<string[]> => (await readdir(path)).sort()

  /**
   * Puts SHN files in the folder and opens it.
   *
   * @param names - The SHN files.
   * @returns The folder as scanned.
   */
  async function openShn(...names: string[]): Promise<Record<string, unknown>> {
    for (const name of names) await writeFile(join(dir, name), makeShn(samples))
    return (await pickFolder()) as Record<string, unknown>
  }

  it('lists convertible files when the folder is read, with what the first one holds', async () => {
    const folder = await openShn('d1t02.shn', 'd1t01.shn')
    expect(folder.files).toEqual([])
    expect(folder.convertible).toEqual({
      files: [
        { name: 'd1t01.shn', format: 'shn' },
        { name: 'd1t02.shn', format: 'shn' }
      ],
      about: { sampleRate: 44100, channels: 2, bits: 16 }
    })
  })

  it('lists convertible files even when ffmpeg can’t read the first one', async () => {
    await writeFile(join(dir, 'a.shn'), 'not audio')
    expect(((await pickFolder()) as Record<string, unknown>).convertible).toEqual({
      files: [{ name: 'a.shn', format: 'shn' }]
    })
  })

  it('converts, reports progress, moves the originals into a subfolder with copies of the text and checksum files', async () => {
    await writeFile(join(dir, 'gd.txt'), 'setlist')
    await writeFile(join(dir, 'gd.st5'), `${pcm}  [shntool]  d1t01.shn\n`)
    await writeFile(join(dir, 'gd.ffp'), 'ffp')
    await openShn('d1t01.shn', 'd1t02.shn')
    const results = await invoke('audio:convert', {
      folder: dir,
      files: ['d1t01.shn', 'd1t02.shn'],
      output: flac,
      originals: { mode: 'subfolder', name: 'shn' }
    })
    expect(results).toEqual([
      { file: 'd1t01.shn', ok: true, output: 'd1t01.flac', checksum: 'ok', moved: true },
      { file: 'd1t02.shn', ok: true, output: 'd1t02.flac', checksum: 'none', moved: true }
    ])
    expect(await listing()).toEqual([
      'd1t01.flac',
      'd1t02.flac',
      'gd.ffp',
      'gd.st5',
      'gd.txt',
      'shn'
    ])
    expect(await listing(join(dir, 'shn'))).toEqual([
      'd1t01.shn',
      'd1t02.shn',
      'gd.ffp',
      'gd.st5',
      'gd.txt'
    ])
    expect(event.sender.send.mock.calls).toEqual([
      ['audio:convert-progress', { done: 0, total: 2, file: 'd1t01.shn' }],
      ['audio:convert-progress', { done: 1, total: 2, file: 'd1t02.shn' }],
      ['audio:convert-progress', { done: 2, total: 2 }]
    ])
    // The new files are what the folder now holds.
    const rescanned = (await invoke('audio:rescan')) as Record<string, unknown>
    expect((rescanned.files as { name: string }[]).map((f) => f.name)).toEqual([
      'd1t01.flac',
      'd1t02.flac'
    ])
    expect(rescanned).not.toHaveProperty('convertible')
  })

  it('skips a file whose checksum doesn’t match, and leaves it in place', async () => {
    await writeFile(join(dir, 'gd.md5'), `${'0'.repeat(32)} *d1t01.shn\n`)
    await openShn('d1t01.shn', 'd1t02.shn')
    const results = await invoke('audio:convert', {
      folder: dir,
      files: ['d1t01.shn', 'd1t02.shn'],
      output: { format: 'mp3', quality: 'v2' },
      originals: { mode: 'subfolder', name: 'shn' }
    })
    expect(results).toEqual([
      {
        file: 'd1t01.shn',
        ok: false,
        error: 'It doesn’t match its checksum in “gd.md5”, so the copy may be damaged.'
      },
      { file: 'd1t02.shn', ok: true, output: 'd1t02.mp3', checksum: 'none', moved: true }
    ])
    expect(await listing()).toEqual(['d1t01.shn', 'd1t02.mp3', 'gd.md5', 'shn'])
  })

  it('checks whole-file MD5s and audio MD5s, and reports an audio mismatch', async () => {
    const file = makeWav(samples)
    await writeFile(join(dir, 'a.wav'), file)
    await writeFile(join(dir, 'b.wav'), file)
    await writeFile(
      join(dir, 'x.md5'),
      `${createHash('md5').update(file).digest('hex')} *a.wav\n${'1'.repeat(32)}  [shntool]  b.wav\n`
    )
    await pickFolder()
    const results = (await invoke('audio:convert', {
      folder: dir,
      files: ['a.wav', 'b.wav'],
      output: flac,
      originals: { mode: 'keep' }
    })) as Record<string, unknown>[]
    expect(results.map((r) => [r.file, r.ok, r.checksum, r.error])).toEqual([
      ['a.wav', true, 'ok', undefined],
      [
        'b.wav',
        false,
        undefined,
        'It doesn’t match its checksum in “x.md5”, so the copy may be damaged.'
      ]
    ])
    expect(await listing()).toEqual(['a.flac', 'a.wav', 'b.wav', 'x.md5'])
  })

  it('deletes an original the subfolder already holds from an earlier conversion, but only an identical one', async () => {
    await openShn('a.shn', 'b.shn', 'c.shn')
    await mkdir(join(dir, 'shn'))
    await writeFile(join(dir, 'shn', 'a.shn'), makeShn(samples))
    await writeFile(join(dir, 'shn', 'b.shn'), 'a different file')
    await mkdir(join(dir, 'shn', 'c.shn'))
    const results = (await invoke('audio:convert', {
      folder: dir,
      files: ['a.shn', 'b.shn', 'c.shn'],
      output: flac,
      originals: { mode: 'subfolder', name: 'shn' }
    })) as Record<string, unknown>[]
    expect(results.map((r) => [r.file, r.moved])).toEqual([
      ['a.shn', true],
      ['b.shn', undefined],
      ['c.shn', undefined]
    ])
    expect(await listing()).toEqual(['a.flac', 'b.flac', 'b.shn', 'c.flac', 'c.shn', 'shn'])
    expect(await readFile(join(dir, 'shn', 'b.shn'), 'utf8')).toBe('a different file')
  })

  it('leaves originals in place when asked, and when the subfolder already has them', async () => {
    await openShn('a.shn', 'b.shn')
    await mkdir(join(dir, 'old'))
    await writeFile(join(dir, 'old', 'a.shn'), 'older copy')
    await writeFile(join(dir, 'notes.txt'), 'new notes')
    await writeFile(join(dir, 'old', 'notes.txt'), 'old notes')
    const results = (await invoke('audio:convert', {
      folder: dir,
      files: ['a.shn', 'b.shn'],
      output: flac,
      originals: { mode: 'subfolder', name: 'old' }
    })) as Record<string, unknown>[]
    expect(results.map((r) => [r.file, r.moved])).toEqual([
      ['a.shn', undefined],
      ['b.shn', true]
    ])
    expect(await readFile(join(dir, 'old', 'notes.txt'), 'utf8')).toBe('old notes')
    expect(await listing()).toEqual(['a.flac', 'a.shn', 'b.flac', 'notes.txt', 'old'])
  })

  it('moves the converted originals to the trash, leaving any it can’t in place', async () => {
    await writeFile(join(dir, 'c.shn'), 'not audio')
    await openShn('a.shn', 'b.shn')
    m.trashItem.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('No trash here'))
    const results = await invoke('audio:convert', {
      folder: dir,
      files: ['a.shn', 'b.shn', 'c.shn'],
      output: flac,
      originals: { mode: 'trash' }
    })
    expect(results).toEqual([
      { file: 'a.shn', ok: true, output: 'a.flac', checksum: 'none', trashed: true },
      { file: 'b.shn', ok: true, output: 'b.flac', checksum: 'none', notTrashed: 'No trash here' },
      { file: 'c.shn', ok: false, error: expect.any(String) }
    ])
    // Only the originals that converted go to the trash.
    expect(m.trashItem.mock.calls).toEqual([[join(dir, 'a.shn')], [join(dir, 'b.shn')]])
  })

  it('deletes the converted originals for good where there’s no real trash (WSL), and says so', async () => {
    registerIpcHandlers({
      setlist: m.setlist as unknown as SetlistService,
      etree: m.etree as unknown as EtreeService,
      folders: new AudioFolderSession(undefined, true),
      keys: m.keys as unknown as ApiKeyStore,
      verifyKey: m.verifyKey
    })
    const folder = await openShn('a.shn')
    expect(folder.convertible).toMatchObject({ deletePermanently: true })
    const results = await invoke('audio:convert', {
      folder: dir,
      files: ['a.shn'],
      output: flac,
      originals: { mode: 'trash' }
    })
    expect(results).toEqual([
      { file: 'a.shn', ok: true, output: 'a.flac', checksum: 'none', trashed: true }
    ])
    expect(m.trashItem).not.toHaveBeenCalled()
    expect(await listing()).toEqual(['a.flac'])
  })

  it('moves nothing when nothing converted', async () => {
    await writeFile(join(dir, 'a.shn'), 'not audio')
    await pickFolder()
    const [result] = (await invoke('audio:convert', {
      folder: dir,
      files: ['a.shn'],
      output: flac,
      originals: { mode: 'subfolder', name: 'shn' }
    })) as Record<string, unknown>[]
    expect(result.ok).toBe(false)
    expect(await listing()).toEqual(['a.shn'])
  })

  it('stops at the file being converted when cancelled, marking the rest cancelled', async () => {
    await openShn('a.shn', 'b.shn', 'c.shn')
    event.sender.send.mockImplementation((_channel: string, p: { done: number }) => {
      if (p.done === 1) void invoke('audio:cancel-convert')
    })
    const results = (await invoke('audio:convert', {
      folder: dir,
      files: ['a.shn', 'b.shn', 'c.shn'],
      output: flac,
      originals: { mode: 'keep' }
    })) as Record<string, unknown>[]
    expect(results.map((r) => [r.file, r.ok, r.error])).toEqual([
      ['a.shn', true, undefined],
      ['b.shn', false, 'Cancelled.'],
      ['c.shn', false, 'Cancelled.']
    ])
    expect(await listing()).toEqual(['a.flac', 'a.shn', 'b.shn', 'c.shn'])
    // Cancelling with nothing running does nothing.
    await expect(invoke('audio:cancel-convert')).resolves.toBeUndefined()
  })

  it('checks the request', async () => {
    await openShn('a.shn')
    await writeFile(join(dir, 'b.flac'), makeFlac().file)
    const ask = (patch: Record<string, unknown>): Promise<unknown> =>
      invoke('audio:convert', {
        folder: dir,
        files: ['a.shn'],
        output: flac,
        originals: { mode: 'keep' },
        ...patch
      })
    await expect(ask({ folder: tmpdir() })).rejects.toThrow('Choose the folder again')
    await expect(ask({ files: ['b.flac'] })).rejects.toThrow('isn’t a file that can be converted')
    await expect(ask({ files: ['a.shn', 'a.shn'] })).rejects.toThrow('A file is listed twice.')
    await expect(ask({ originals: { mode: 'subfolder', name: '../up' } })).rejects.toThrow(
      'can’t be used as a folder name'
    )
    await expect(ask({ files: [] })).rejects.toThrow('There are no files to convert.')
    await expect(ask({ output: { format: 'flac', level: 9 } })).rejects.toThrow()
    await expect(ask({ output: { format: 'ogg' } })).rejects.toThrow()
  })

  it('refuses a second conversion while one is running', async () => {
    await openShn('a.shn')
    const request = { folder: dir, files: ['a.shn'], output: flac, originals: { mode: 'keep' } }
    const first = invoke('audio:convert', request)
    await expect(invoke('audio:convert', request)).rejects.toThrow('already being converted')
    await first
  })

  it('needs a folder', async () => {
    await expect(
      invoke('audio:convert', {
        folder: dir,
        files: ['a.shn'],
        output: flac,
        originals: { mode: 'keep' }
      })
    ).rejects.toThrow('Choose the folder again')
  })
})
