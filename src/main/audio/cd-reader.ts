// Reading audio CD tracks on Windows (and WSL), where the drive shows each
// track as a ".cda" placeholder: the sectors are read through Windows' CD
// driver from PowerShell, read twice and compared, and saved as WAV.

import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createWriteStream, type WriteStream } from 'node:fs'
import { readFile, rename, rm } from 'node:fs/promises'
import { CancelledError } from './convert'
import { isWsl } from '../platform'

/** Bytes in one audio sector: 1/75 s of 16-bit 44.1 kHz stereo. */
export const SECTOR_BYTES = 2352

/** Where a track lies on the disc, as its .cda placeholder says. */
export interface CdaTrack {
  track: number
  /** First sector (logical block address). */
  start: number
  /** Number of sectors. */
  length: number
}

/**
 * Reads a .cda placeholder: a 44-byte RIFF "CDDA" file giving the track's
 * number, first sector and length.
 *
 * @param data - The file's bytes.
 * @returns Where the track lies.
 * @throws If it isn't a .cda placeholder.
 */
export function parseCda(data: Buffer): CdaTrack {
  if (
    data.length < 44 ||
    data.toString('latin1', 0, 4) !== 'RIFF' ||
    data.toString('latin1', 8, 16) !== 'CDDAfmt '
  ) {
    throw new Error('It isn’t an audio CD track.')
  }
  const track = {
    track: data.readUInt16LE(22),
    start: data.readUInt32LE(28),
    length: data.readUInt32LE(32)
  }
  if (track.length === 0) throw new Error('The track is empty.')
  return track
}

/**
 * Finds the drive letter a path is on: "F:\\Track01.cda" on Windows,
 * "/mnt/f/Track01.cda" under WSL.
 *
 * @param path - The path.
 * @returns The drive, e.g. "F:".
 * @throws If the path isn't on a drive letter.
 */
export function driveOf(path: string): string {
  const letter = /^([a-z]):[\\/]/i.exec(path)?.[1] ?? /^\/mnt\/([a-z])\//.exec(path)?.[1]
  if (!letter) throw new Error('Audio CDs can only be read from a drive letter, such as D:.')
  return `${letter.toUpperCase()}:`
}

/**
 * Checks whether audio CDs can be read here: on Windows, and under WSL
 * through Windows' PowerShell.
 *
 * @param platform - The OS (for tests).
 * @returns True if they can.
 */
export function canReadAudioCds(platform: string = process.platform): boolean {
  return platform === 'win32' || (platform === 'linux' && isWsl())
}

/**
 * Builds the header of a WAV file holding CD audio.
 *
 * @param audioBytes - The size of the audio.
 * @returns The 44-byte header.
 */
export function wavHeader(audioBytes: number): Buffer {
  const header = Buffer.alloc(44)
  header.write('RIFF', 0, 'latin1')
  header.writeUInt32LE(36 + audioBytes, 4) // the rest of the file
  header.write('WAVEfmt ', 8, 'latin1')
  header.writeUInt32LE(16, 16) // fmt chunk size
  header.writeUInt16LE(1, 20) // PCM
  header.writeUInt16LE(2, 22) // stereo
  header.writeUInt32LE(44100, 24) // samples per second
  header.writeUInt32LE(44100 * 4, 28) // bytes per second
  header.writeUInt16LE(4, 32) // bytes per sample frame (2 channels × 16 bits)
  header.writeUInt16LE(16, 34) // bits per sample
  header.write('data', 36, 'latin1')
  header.writeUInt32LE(audioBytes, 40)
  return header
}

/**
 * The PowerShell that reads sectors of an audio CD and writes them, raw, to
 * standard output. On failure it prints "open <error>" or
 * "read <sector> <error>" (Windows error codes) and exits with 2 or 3.
 *
 * @param drive - The drive, e.g. "F:".
 * @param start - The first sector.
 * @param count - How many sectors.
 * @returns The script.
 * @throws If the drive isn't a single letter and colon, or the range isn't whole numbers.
 */
export function readScript(drive: string, start: number, count: number): string {
  if (!/^[A-Z]:$/.test(drive) || !Number.isSafeInteger(start) || !Number.isSafeInteger(count)) {
    throw new Error('Bad sector range.')
  }
  return `$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
using Microsoft.Win32.SafeHandles;
public static class SetScribeCd {
  [StructLayout(LayoutKind.Sequential)]
  struct RawReadInfo { public long DiskOffset; public uint SectorCount; public int TrackMode; }
  [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
  static extern SafeFileHandle CreateFile(string name, uint access, uint share, IntPtr sa, uint disposition, uint flags, IntPtr template);
  [DllImport("kernel32.dll", SetLastError = true)]
  static extern bool DeviceIoControl(SafeFileHandle device, uint code, ref RawReadInfo input, int inputSize, byte[] output, int outputSize, out int returned, IntPtr overlapped);
  public static int Read(string drive, long start, long count) {
    using (SafeFileHandle device = CreateFile(@"\\\\.\\" + drive, 0x80000000, 3, IntPtr.Zero, 3, 0, IntPtr.Zero)) {
      if (device.IsInvalid) { Console.Error.WriteLine("open " + Marshal.GetLastWin32Error()); return 2; }
      System.IO.Stream output = Console.OpenStandardOutput();
      byte[] buffer = new byte[20 * ${SECTOR_BYTES}];
      for (long sector = start; sector < start + count; ) {
        int sectors = (int)Math.Min(20, start + count - sector);
        RawReadInfo info = new RawReadInfo { DiskOffset = sector * 2048, SectorCount = (uint)sectors, TrackMode = 2 };
        int bytesRead = 0, error = 0;
        bool ok = false;
        for (int attempt = 0; attempt < 5 && !ok; attempt++) {
          ok = DeviceIoControl(device, 0x2403E, ref info, Marshal.SizeOf(info), buffer, sectors * ${SECTOR_BYTES}, out bytesRead, IntPtr.Zero) && bytesRead == sectors * ${SECTOR_BYTES};
          if (!ok) error = Marshal.GetLastWin32Error();
        }
        if (!ok) { Console.Error.WriteLine("read " + sector + " " + error); return 3; }
        output.Write(buffer, 0, bytesRead);
        sector += sectors;
      }
      output.Flush();
      return 0;
    }
  }
}
'@
exit [SetScribeCd]::Read('${drive}', ${start}, ${count})
`
}

/**
 * Turns the reader's error line into a plain message.
 *
 * @param drive - The drive.
 * @param stderr - What the reader printed.
 * @returns The message.
 */
export function readError(drive: string, stderr: string): string {
  const openFailed = /open (\d+)/.exec(stderr)
  if (openFailed) {
    const code = Number(openFailed[1])
    if (code === 21) return `There’s no disc in ${drive}.` // ERROR_NOT_READY
    if (code === 2 || code === 3) return `There’s no drive ${drive}.` // file or path not found
    return `The CD in ${drive} can’t be opened (Windows error ${code}).`
  }
  const readFailed = /read (\d+) (\d+)/.exec(stderr)
  if (readFailed) {
    const [, sector, code] = readFailed
    return `The disc couldn’t be read at sector ${sector} (Windows error ${code}); it may be scratched or dirty.`
  }
  const lastLine = stderr.trim().split(/\r?\n/).pop()
  return lastLine ? `The CD couldn’t be read: ${lastLine}` : 'The CD couldn’t be read.'
}

/**
 * Reads sectors from an audio CD, passing on the raw audio as it arrives.
 *
 * @param drive - The drive, e.g. "F:".
 * @param start - The first sector.
 * @param count - How many sectors.
 * @param sink - Given each piece of audio, in order.
 * @param signal - Stops the reading when aborted.
 */
export type ReadSectors = (
  drive: string,
  start: number,
  count: number,
  sink: (chunk: Buffer) => void,
  signal: AbortSignal
) => Promise<void>

/**
 * Reads sectors with Windows' PowerShell (also reached from WSL).
 *
 * @param drive - The drive, e.g. "F:".
 * @param start - The first sector.
 * @param count - How many sectors.
 * @param sink - Given each piece of audio, in order.
 * @param signal - Stops the reading (killing PowerShell) when aborted.
 * @param bin - The program to run (for tests).
 * @param args - Its arguments (for tests).
 * @returns When all the sectors have been read.
 * @throws CancelledError if aborted; an Error saying what went wrong otherwise.
 */
export function readSectors(
  drive: string,
  start: number,
  count: number,
  sink: (chunk: Buffer) => void,
  signal: AbortSignal,
  bin = 'powershell.exe',
  args = [
    '-NoProfile',
    '-NonInteractive',
    '-ExecutionPolicy',
    'Bypass',
    '-EncodedCommand',
    Buffer.from(readScript(drive, start, count), 'utf16le').toString('base64')
  ]
): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(new CancelledError())
    const child = spawn(bin, args, { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] })
    let stderr = ''
    const abort = (): void => {
      child.kill()
    }
    signal.addEventListener('abort', abort, { once: true })
    child.stdout.on('data', sink)
    child.stderr.on('data', (chunk: Buffer) => (stderr += chunk.toString()))
    child.on('error', (err: NodeJS.ErrnoException) => {
      signal.removeEventListener('abort', abort)
      reject(
        err.code === 'ENOENT'
          ? new Error('Reading audio CDs needs Windows PowerShell, which wasn’t found.')
          : err
      )
    })
    child.on('close', (code) => {
      signal.removeEventListener('abort', abort)
      if (signal.aborted) return reject(new CancelledError())
      if (code === 0) return resolve()
      reject(new Error(readError(drive, stderr)))
    })
  })
}

/**
 * Waits for a file being written to be closed.
 *
 * @param stream - The file.
 * @returns When it's closed.
 */
function close(stream: WriteStream): Promise<void> {
  return new Promise((resolve, reject) => {
    stream.on('error', reject)
    stream.end(resolve)
  })
}

/** Reads audio CD tracks from their .cda placeholders. */
export class CdReader {
  /**
   * @param read - Reads sectors from the disc.
   * @param drive - Finds the drive a .cda file is on (for tests).
   */
  constructor(
    private readonly read: ReadSectors = readSectors,
    private readonly drive: (path: string) => string = driveOf
  ) {}

  /**
   * Reads a track once, hashing its audio and, if asked, saving it as WAV.
   *
   * @param drive - The drive.
   * @param track - Where the track lies.
   * @param dest - The WAV file to write, or null to only hash it.
   * @param signal - Cancels it.
   * @returns The audio's MD5.
   * @throws If it can't be read, or less audio came back than the track holds.
   */
  private async readOnce(
    drive: string,
    track: CdaTrack,
    dest: string | null,
    signal: AbortSignal
  ): Promise<string> {
    const expectedBytes = track.length * SECTOR_BYTES
    const hash = createHash('md5')
    const wavFile = dest ? createWriteStream(dest, { flags: 'wx' }) : null
    wavFile?.write(wavHeader(expectedBytes))
    let receivedBytes = 0
    try {
      await this.read(
        drive,
        track.start,
        track.length,
        (chunk) => {
          receivedBytes += chunk.length
          hash.update(chunk)
          wavFile?.write(chunk)
        },
        signal
      )
    } finally {
      if (wavFile) await close(wavFile)
    }
    if (receivedBytes !== expectedBytes) {
      throw new Error('The CD stopped sending audio partway through the track.')
    }
    return hash.digest('hex')
  }

  /**
   * Rips a track to a WAV file. It's read twice, and kept only when both
   * reads give the same audio; if they differ, a third read must match one.
   *
   * @param cda - The track's .cda placeholder.
   * @param dest - The WAV file to write (it mustn't exist).
   * @param signal - Cancels it.
   * @returns The MD5 of its audio (as 16-bit little-endian samples).
   * @throws If it can't be read, or no two reads agree (then nothing is left at `dest`).
   */
  async rip(cda: string, dest: string, signal: AbortSignal): Promise<string> {
    const drive = this.drive(cda)
    const track = parseCda(await readFile(cda))
    // The third read is saved separately, in case it matches the second rather than the first.
    const thirdReadPath = `${dest}.again`
    try {
      const first = await this.readOnce(drive, track, dest, signal)
      const second = await this.readOnce(drive, track, null, signal)
      if (first === second) return first
      const third = await this.readOnce(drive, track, thirdReadPath, signal)
      if (third === first) return first
      if (third === second) {
        await rename(thirdReadPath, dest)
        return third
      }
      throw new Error(
        'The disc gave different audio each time it was read; it may be scratched or dirty.'
      )
    } catch (err) {
      await rm(dest, { force: true })
      throw err
    } finally {
      await rm(thirdReadPath, { force: true })
    }
  }
}
