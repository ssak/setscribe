// Tests for reading audio CD tracks: .cda placeholders, the PowerShell reader, and ripping.

import { createHash } from 'node:crypto'
import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  canReadAudioCds,
  CdReader,
  driveOf,
  parseCda,
  readError,
  readScript,
  readSectors,
  SECTOR_BYTES,
  wavHeader,
  type ReadSectors
} from './cd-reader'
import { CancelledError, pcmMd5 } from './convert'
import { useTempDir } from '../test-utils/temp-dir'

const dir = useTempDir('setscribe-cd-')

/**
 * Builds a .cda placeholder as Windows shows it.
 *
 * @param track - The track number.
 * @param start - Its first sector.
 * @param length - Its length in sectors.
 * @returns The file's 44 bytes.
 */
function cda(track: number, start: number, length: number): Buffer {
  const b = Buffer.alloc(44)
  b.write('RIFF', 0, 'latin1')
  b.writeUInt32LE(36, 4)
  b.write('CDDAfmt ', 8, 'latin1')
  b.writeUInt32LE(24, 16)
  b.writeUInt16LE(1, 20)
  b.writeUInt16LE(track, 22)
  b.writeUInt32LE(start, 28)
  b.writeUInt32LE(length, 32)
  return b
}

const never = new AbortController().signal

describe('parseCda', () => {
  it('reads the track number, first sector and length', () => {
    expect(parseCda(cda(2, 20850, 36900))).toEqual({ track: 2, start: 20850, length: 36900 })
  })

  it('refuses other files and empty tracks', () => {
    expect(() => parseCda(Buffer.from('x'))).toThrow('It isn’t an audio CD track.')
    expect(() => parseCda(Buffer.alloc(44))).toThrow('It isn’t an audio CD track.')
    expect(() => parseCda(cda(1, 0, 0))).toThrow('The track is empty.')
  })
})

describe('driveOf', () => {
  it('finds the drive on Windows and under WSL', () => {
    expect(driveOf('F:\\Track01.cda')).toBe('F:')
    expect(driveOf('d:/Track01.cda')).toBe('D:')
    expect(driveOf('/mnt/f/Track01.cda')).toBe('F:')
  })

  it('refuses a path on no drive letter', () => {
    expect(() => driveOf('/tmp/Track01.cda')).toThrow('drive letter')
  })
})

describe('canReadAudioCds', () => {
  it('reads them on Windows only (WSL counts)', () => {
    expect(canReadAudioCds('win32')).toBe(true)
    expect(canReadAudioCds('darwin')).toBe(false)
    expect(typeof canReadAudioCds()).toBe('boolean')
  })
})

describe('wavHeader', () => {
  it('makes a WAV that ffmpeg reads as CD audio', async () => {
    const audio = Buffer.alloc(SECTOR_BYTES * 3, 7)
    const path = await dir.put('a.wav', Buffer.concat([wavHeader(audio.length), audio]))
    expect(await pcmMd5(path)).toBe(createHash('md5').update(audio).digest('hex'))
  })
})

describe('readScript', () => {
  it('reads the given sectors of the given drive', () => {
    const script = readScript('F:', 150, 300)
    expect(script).toContain("Read('F:', 150, 300)")
    expect(script).toContain('@"\\\\.\\" + drive')
    expect(script).toContain('0x2403E')
  })

  it('refuses anything that isn’t a drive and whole numbers', () => {
    expect(() => readScript("F:'; rm", 0, 1)).toThrow('Bad sector range.')
    expect(() => readScript('F:', 0.5, 1)).toThrow('Bad sector range.')
  })
})

describe('readError', () => {
  it('explains what went wrong', () => {
    expect(readError('F:', 'open 21\r\n')).toBe('There’s no disc in F:.')
    expect(readError('Q:', 'open 2')).toBe('There’s no drive Q:.')
    expect(readError('F:', 'open 5')).toBe('The CD in F: can’t be opened (Windows error 5).')
    expect(readError('F:', 'read 1500 23')).toMatch(
      /^The disc couldn’t be read at sector 1500 \(Windows error 23\); it may be scratched/
    )
    expect(readError('F:', 'Add-Type: oops\n')).toBe('The CD couldn’t be read: Add-Type: oops')
    expect(readError('F:', '')).toBe('The CD couldn’t be read.')
  })
})

describe('readSectors', () => {
  const node = process.execPath

  /**
   * Runs a Node script in place of PowerShell.
   *
   * @param code - The script.
   * @param signal - Cancels it.
   * @returns The bytes it wrote.
   */
  async function run(code: string, signal = never): Promise<Buffer> {
    const chunks: Buffer[] = []
    await readSectors('F:', 0, 1, (c) => chunks.push(c), signal, node, ['-e', code])
    return Buffer.concat(chunks)
  }

  it('passes on what the reader writes', async () => {
    expect(await run('process.stdout.write(Buffer.alloc(5000, 3))')).toEqual(Buffer.alloc(5000, 3))
  })

  it('explains the reader’s error', async () => {
    await expect(run('process.stderr.write("open 21\\n"); process.exit(2)')).rejects.toThrow(
      'There’s no disc in F:.'
    )
  })

  it('stops the reader when cancelled', async () => {
    const controller = new AbortController()
    const reading = run('process.stdout.write("x"); setInterval(() => {}, 1000)', controller.signal)
    setTimeout(() => controller.abort(), 200)
    await expect(reading).rejects.toBeInstanceOf(CancelledError)
    controller.abort()
    await expect(run('', controller.signal)).rejects.toBeInstanceOf(CancelledError)
  })

  it('says when PowerShell can’t be found or run', async () => {
    const read = (bin: string): Promise<void> =>
      readSectors('F:', 0, 1, () => undefined, never, bin, [])
    await expect(read(join(dir.path, 'missing'))).rejects.toThrow(
      'Reading audio CDs needs Windows PowerShell'
    )
    const notProgram = await dir.put('not-a-program', 'x')
    await expect(read(notProgram)).rejects.toThrow(/EACCES/)
  })
})

describe('CdReader.rip', () => {
  const track = cda(1, 10, 2)
  const bytes = 2 * SECTOR_BYTES
  const audio = (fill: number): Buffer => Buffer.alloc(bytes, fill)
  const md5 = (b: Buffer): string => createHash('md5').update(b).digest('hex')

  /**
   * Fakes the disc: each read gives the next of the given audio, in two pieces.
   *
   * @param reads - What each read gives (or an error to throw).
   * @returns The reader and the drive and sectors asked for.
   */
  function disc(...reads: (Buffer | Error)[]): { reader: CdReader; asked: unknown[][] } {
    const asked: unknown[][] = []
    const read: ReadSectors = async (drive, start, count, sink) => {
      asked.push([drive, start, count])
      const next = reads.shift()!
      if (next instanceof Error) throw next
      sink(next.subarray(0, 100))
      sink(next.subarray(100))
    }
    return { reader: new CdReader(read, () => 'F:'), asked }
  }

  /**
   * Rips the track.
   *
   * @param reader - The reader.
   * @param name - The WAV file to write.
   * @returns The MD5 it gave.
   */
  async function rip(reader: CdReader, name = 't.wav'): Promise<string> {
    const placeholder = await dir.put('Track01.cda', track)
    return reader.rip(placeholder, join(dir.path, name), never)
  }

  const saved = async (name = 't.wav'): Promise<Buffer> =>
    (await readFile(join(dir.path, name))).subarray(44)

  it('reads the track twice and keeps it when both reads match', async () => {
    const { reader, asked } = disc(audio(1), audio(1))
    expect(await rip(reader)).toBe(md5(audio(1)))
    expect(asked).toEqual([
      ['F:', 10, 2],
      ['F:', 10, 2]
    ])
    expect(await saved()).toEqual(audio(1))
    expect(await pcmMd5(join(dir.path, 't.wav'))).toBe(md5(audio(1)))
  })

  it('reads a third time when the two differ, keeping the read it matches', async () => {
    const first = disc(audio(1), audio(2), audio(1))
    expect(await rip(first.reader)).toBe(md5(audio(1)))
    expect(await saved()).toEqual(audio(1))
    const second = disc(audio(1), audio(2), audio(2))
    expect(await rip(second.reader, 'u.wav')).toBe(md5(audio(2)))
    expect(await saved('u.wav')).toEqual(audio(2))
    expect((await readdir(dir.path)).sort()).toEqual(['Track01.cda', 't.wav', 'u.wav'])
  })

  it('keeps nothing when no two reads agree', async () => {
    const { reader } = disc(audio(1), audio(2), audio(3))
    await expect(rip(reader)).rejects.toThrow('different audio each time')
    expect(await readdir(dir.path)).toEqual(['Track01.cda'])
  })

  it('keeps nothing when the disc can’t be read or sends too little', async () => {
    await expect(rip(disc(new Error('There’s no disc in F:.')).reader)).rejects.toThrow(
      'There’s no disc in F:.'
    )
    await expect(rip(disc(audio(1).subarray(0, 500)).reader)).rejects.toThrow(
      'stopped sending audio partway'
    )
    expect(await readdir(dir.path)).toEqual(['Track01.cda'])
  })

  it('finds the drive from the path by default', async () => {
    const placeholder = await dir.put('Track01.cda', track)
    await expect(
      new CdReader(async () => undefined).rip(placeholder, join(dir.path, 't.wav'), never)
    ).rejects.toThrow('drive letter')
  })
})
