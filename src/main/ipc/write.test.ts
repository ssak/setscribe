// IPC: Writing tags into the folder's files.
// Shared setup (Electron and the services mocked) is in test-utils/ipc-harness.ts.
import { ALBUM, dir, event, invoke, pickFolder } from '../test-utils/ipc-harness'
import { readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { beforeEach, describe, expect, it } from 'vitest'
import type { AudioWriteRequest } from '../../shared/types'
import { readAudioTags } from '../audio'
import { readFlacTags } from '../audio/flac'
import { makeAdts } from '../test-utils/aac-fixture'
import { makeMp3 } from '../test-utils/mp3-fixture'
import { makeMp4 } from '../test-utils/mp4-fixture'
import { makeFlac } from '../test-utils/flac-fixture'

describe('audio:write with mixed formats', () => {
  it('writes each file in its own format', async () => {
    const tags = {
      TITLE: 'Loser',
      TRACKNUMBER: '2',
      DATE: '1977-05-08',
      ARTIST: 'AC/DC',
      GENRE: 'Rock'
    }
    await writeFile(join(dir, 'a.flac'), makeFlac().file)
    await writeFile(join(dir, 'b.mp3'), makeMp3().file)
    await writeFile(join(dir, 'c.aac'), makeAdts().file)
    await writeFile(join(dir, 'd.m4a'), makeMp4().file)
    await writeFile(join(dir, 'e.m4a'), makeMp4({ codec: 'alac' }).file)
    await pickFolder()
    const names = ['a.flac', 'b.mp3', 'c.aac', 'd.m4a', 'e.m4a']
    const results = await invoke('audio:write', {
      folder: dir,
      files: names.map((file) => ({ file, tags }))
    })
    expect(results).toEqual(names.map((file) => ({ file, ok: true })))
    const formats = ['flac', 'mp3', 'aac', 'mp4', 'mp4'] as const
    for (const [i, name] of names.entries()) {
      const { tags: read } = await readAudioTags(join(dir, name), formats[i])
      expect(read).toMatchObject({
        TITLE: ['Loser'],
        TRACKNUMBER: ['2'],
        DATE: ['1977-05-08'],
        ARTIST: ['AC/DC'],
        GENRE: ['Rock']
      })
    }
  })

  it('reports a file it can’t identify without stopping the others', async () => {
    await writeFile(join(dir, 'a.mp3'), makeMp3().file)
    await writeFile(join(dir, 'b.mp3'), 'not audio at all')
    await pickFolder()
    const results = await invoke('audio:write', {
      folder: dir,
      files: [
        { file: 'b.mp3', tags: { TITLE: 'x' } },
        { file: 'a.mp3', tags: { TITLE: 'y' } }
      ]
    })
    expect(results).toEqual([
      { file: 'b.mp3', ok: false, error: expect.any(String) },
      { file: 'a.mp3', ok: true }
    ])
  })
})

describe('audio:write', () => {
  const write = (files: AudioWriteRequest['files'], folder = dir): Promise<unknown> =>
    invoke('audio:write', { folder, files })

  const ALL = {
    TITLE: 'Scarlet Begonias',
    TRACKNUMBER: '3',
    TRACKTOTAL: '3',
    DISCNUMBER: '2',
    DISCTOTAL: '2',
    ALBUM,
    ARTIST: 'Grateful Dead',
    ALBUMARTIST: 'Grateful Dead',
    DATE: '1977-05-08'
  }

  beforeEach(async () => {
    for (const name of ['a.flac', 'b.flac', 'c.flac']) {
      await writeFile(
        join(dir, name),
        makeFlac({ comments: ['TITLE=Old', 'COMMENT=keep', 'DATE=1977'] }).file
      )
    }
  })

  it('writes exactly the fields sent for each file and leaves other files alone', async () => {
    await pickFolder()
    const before = await readFile(join(dir, 'c.flac'))
    const results = await write([
      { file: 'b.flac', tags: ALL },
      { file: 'a.flac', tags: { TITLE: 'Minglewood' } }
    ])
    expect(results).toEqual([
      { file: 'b.flac', ok: true },
      { file: 'a.flac', ok: true }
    ])
    expect((await readFlacTags(join(dir, 'b.flac')))?.comments).toEqual([
      'COMMENT=keep',
      ...Object.entries(ALL).map(([k, v]) => `${k}=${v}`)
    ])
    expect((await readFlacTags(join(dir, 'a.flac')))?.comments).toEqual([
      'COMMENT=keep',
      'DATE=1977',
      'TITLE=Minglewood'
    ])
    expect((await readFile(join(dir, 'c.flac'))).equals(before)).toBe(true)
  })

  it('removes a field sent with an empty value', async () => {
    await pickFolder()
    await write([{ file: 'a.flac', tags: { DATE: '' } }])
    expect((await readFlacTags(join(dir, 'a.flac')))?.comments).toEqual([
      'TITLE=Old',
      'COMMENT=keep'
    ])
  })

  it('reports progress after each file', async () => {
    await pickFolder()
    await write([
      { file: 'a.flac', tags: { TITLE: 'x' } },
      { file: 'b.flac', tags: { TITLE: 'y' } }
    ])
    expect(event.sender.send.mock.calls).toEqual([
      ['audio:progress', { done: 1, total: 2 }],
      ['audio:progress', { done: 2, total: 2 }]
    ])
  })

  it('keeps going when one file fails and reports which one', async () => {
    await writeFile(join(dir, 'b.flac'), 'corrupt')
    await pickFolder()
    const results = await write([
      { file: 'a.flac', tags: { TITLE: 'x' } },
      { file: 'b.flac', tags: { TITLE: 'y' } },
      { file: 'c.flac', tags: { TITLE: 'z' } }
    ])
    expect(results).toEqual([
      { file: 'a.flac', ok: true },
      { file: 'b.flac', ok: false, error: 'Not a FLAC file (no "fLaC" marker).' },
      { file: 'c.flac', ok: true }
    ])
  })

  it('refuses to write before a folder has been chosen in the dialog', async () => {
    await expect(write([{ file: 'a.flac', tags: { TITLE: 'x' } }])).rejects.toThrow(
      /Choose the folder again/
    )
  })

  it('refuses a folder other than the one chosen', async () => {
    await pickFolder()
    await expect(write([{ file: 'a.flac', tags: { TITLE: 'x' } }], tmpdir())).rejects.toThrow(
      /Choose the folder again/
    )
  })

  it('refuses a missing request', async () => {
    await pickFolder()
    await expect(invoke('audio:write')).rejects.toThrow(/Too small/)
  })

  it.each([
    ['nothing to write', [], /Nothing is selected/],
    [
      'a file outside the folder',
      [{ file: '../a.flac', tags: { TITLE: 'x' } }],
      /isn’t an audio file in the chosen folder/
    ],
    [
      'a file that does not exist',
      [{ file: 'z.flac', tags: { TITLE: 'x' } }],
      /isn’t an audio file in the chosen folder/
    ],
    ['a file name that is not text', [{ file: 1, tags: { TITLE: 'x' } }], /expected string/],
    ['a file with no fields', [{ file: 'a.flac', tags: {} }], /No fields are selected/],
    ['a file with no tags object', [{ file: 'a.flac' }], /expected record/],
    ['a field the app does not manage', [{ file: 'a.flac', tags: { COMMENT: 'x' } }], /"COMMENT"/],
    ['a lower-case field name', [{ file: 'a.flac', tags: { title: 'x' } }], /"title"/],
    ['a value that is not text', [{ file: 'a.flac', tags: { TITLE: 3 } }], /expected string/],
    [
      'the same file twice',
      [
        { file: 'a.flac', tags: { TITLE: 'x' } },
        { file: 'a.flac', tags: { TITLE: 'y' } }
      ],
      /listed twice/
    ]
  ])('rejects %s without touching any file', async (_label, files, message) => {
    await pickFolder()
    const before = await readFile(join(dir, 'a.flac'))
    await expect(write(files as AudioWriteRequest['files'])).rejects.toThrow(message)
    expect((await readFile(join(dir, 'a.flac'))).equals(before)).toBe(true)
  })
})
