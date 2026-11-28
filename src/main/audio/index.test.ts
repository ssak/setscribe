// Behaviour every format shares, run against all of them through the public API.

import { chmod, readdir, readFile, stat } from 'node:fs/promises'
import { describe, expect, it } from 'vitest'
import type { AudioFormat } from '../../shared/audio-match'
import { makeAdts } from '../test-utils/aac-fixture'
import { makeFlac } from '../test-utils/flac-fixture'
import { makeMp3 } from '../test-utils/mp3-fixture'
import { firstChunkOffset, makeMp4 } from '../test-utils/mp4-fixture'
import { useTempDir } from '../test-utils/temp-dir'
import * as audio from '.'

const dir = useTempDir()

const ALL = {
  TITLE: 'Scarlet Begonias – “live”',
  TRACKNUMBER: '3',
  TRACKTOTAL: '12',
  DISCNUMBER: '2',
  DISCTOTAL: '3',
  ALBUM: '1977-05-08 Barton Hall - Ithaca, NY',
  ARTIST: 'Grateful Dead',
  ALBUMARTIST: 'Grateful Dead',
  DATE: '1977-05-08'
}
const asExisting = (tags: Record<string, string>): Record<string, string[]> =>
  Object.fromEntries(Object.entries(tags).map(([k, v]) => [k, [v]]))

type Maker = () => { file: Buffer; audio: Buffer }
const FORMATS: { label: string; name: string; format: AudioFormat; make: Maker; codec: string }[] =
  [
    { label: 'FLAC', name: 'a.flac', format: 'flac', make: () => makeFlac(), codec: 'FLAC' },
    { label: 'MP3', name: 'a.mp3', format: 'mp3', make: () => makeMp3(), codec: 'MP3' },
    { label: 'AAC', name: 'a.aac', format: 'aac', make: () => makeAdts(), codec: 'AAC' },
    {
      label: 'AAC in M4A',
      name: 'a.m4a',
      format: 'mp4',
      make: () => makeMp4(),
      codec: 'AAC (M4A)'
    },
    {
      label: 'ALAC in M4A',
      name: 'a.m4a',
      format: 'mp4',
      make: () => makeMp4({ codec: 'alac' }),
      codec: 'ALAC (M4A)'
    }
  ]

/** The audio is still where the file says it is. */
function audioIntact(format: AudioFormat, after: Buffer, data: Buffer): boolean {
  if (format !== 'mp4') return after.includes(data)
  const at = firstChunkOffset(after)
  return after.subarray(at, at + data.length).equals(data)
}

describe('public API', () => {
  it('exposes detection, listing, reading and writing', () => {
    expect(Object.keys(audio).sort()).toEqual([
      'AUDIO_EXTENSIONS',
      'FORMAT_LABELS',
      'detectFormat',
      'listAudioFiles',
      'readAudioTags',
      'sniffFormat',
      'writeAudioTags'
    ])
  })
})

describe.each(FORMATS)('$label', ({ name, format, make, codec }) => {
  it('reads an untagged file as having no tags', async () => {
    const path = await dir.put(name, make().file)
    expect(await audio.readAudioTags(path, format)).toEqual({ tags: {}, codec })
  })

  it('writes every field and reads them back, keeping the audio intact', async () => {
    const { file, audio: data } = make()
    const path = await dir.put(name, file)
    await audio.writeAudioTags(path, format, ALL)
    expect((await audio.readAudioTags(path, format)).tags).toEqual(asExisting(ALL))
    expect(audioIntact(format, await readFile(path), data)).toBe(true)
  })

  it('updates values on a second write without duplicating them', async () => {
    const path = await dir.put(name, make().file)
    await audio.writeAudioTags(path, format, ALL)
    await audio.writeAudioTags(path, format, { TITLE: 'Fire on the Mountain', TRACKNUMBER: '4' })
    expect((await audio.readAudioTags(path, format)).tags).toEqual(
      asExisting({ ...ALL, TITLE: 'Fire on the Mountain', TRACKNUMBER: '4' })
    )
  })

  it('removes fields written with an empty value and keeps the rest', async () => {
    const path = await dir.put(name, make().file)
    await audio.writeAudioTags(path, format, ALL)
    await audio.writeAudioTags(path, format, { ALBUMARTIST: '', DATE: '', DISCTOTAL: '' })
    const { tags } = await audio.readAudioTags(path, format)
    expect(tags.ALBUMARTIST).toBeUndefined()
    expect(tags.DATE).toBeUndefined()
    expect(tags.DISCTOTAL).toBeUndefined()
    expect(tags.TITLE).toEqual([ALL.TITLE])
  })

  it('keeps a "/" in names (e.g. AC/DC)', async () => {
    const path = await dir.put(name, make().file)
    await audio.writeAudioTags(path, format, { ARTIST: 'AC/DC' })
    expect((await audio.readAudioTags(path, format)).tags.ARTIST).toEqual(['AC/DC'])
  })

  it('keeps the file permissions and leaves no temp files', async () => {
    const path = await dir.put(name, make().file)
    await chmod(path, 0o640)
    await audio.writeAudioTags(path, format, { TITLE: 'x' })
    expect((await stat(path)).mode & 0o777).toBe(0o640)
    expect(await readdir(dir.path)).toEqual([name])
  })

  it('is detected as its own format', async () => {
    const path = await dir.put(name, make().file)
    expect(await audio.detectFormat(path)).toEqual({ format })
  })
})
