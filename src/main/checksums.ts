// Checksum files that come with traded recordings: whole-file MD5s (.md5,
// as md5sum writes them) and audio MD5s (.st5, or "[shntool]" lines, the MD5
// of the decoded PCM, which stays the same when the file is converted).

import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { readdir, readFile } from 'node:fs/promises'
import { extname, join } from 'node:path'

/** The checksums listed in a folder, by lower-cased file name. */
export interface Checksums {
  /** MD5 of the whole file, and the checksum file that lists it. */
  file: Map<string, { md5: string; from: string }>
  /** MD5 of the decoded audio (as 16- or 24-bit little-endian PCM). */
  pcm: Map<string, { md5: string; from: string }>
}

/** Extensions of checksum files. */
export const CHECKSUM_EXTENSIONS = new Set(['.md5', '.st5'])

/**
 * Reads the entries of one checksum file. Comment lines (";" or "#") and
 * anything else that isn't an entry are skipped; paths are reduced to the
 * file name.
 *
 * @param text - The file's contents.
 * @param audioOnly - True for .st5 files, whose every entry is an audio MD5.
 * @returns Whole-file and audio MD5 entries, as [file name, md5] pairs.
 */
export function parseChecksumFile(
  text: string,
  audioOnly = false
): { file: [string, string][]; pcm: [string, string][] } {
  const file: [string, string][] = []
  const pcm: [string, string][] = []
  const baseName = (path: string): string => path.trim().split(/[\\/]/).pop()!
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim()
    let m = /^([0-9a-f]{32})\s+\[shntool\]\s+(.+)$/i.exec(line)
    if (m) {
      pcm.push([baseName(m[2]), m[1].toLowerCase()])
      continue
    }
    m = /^([0-9a-f]{32}) [ *](.+)$/i.exec(line) ?? /^MD5 \((.+)\) = ([0-9a-f]{32})$/i.exec(line)
    if (!m) continue
    const [md5, name] = /^[0-9a-f]{32}$/i.test(m[1]) ? [m[1], m[2]] : [m[2], m[1]]
    ;(audioOnly ? pcm : file).push([baseName(name), md5.toLowerCase()])
  }
  return { file, pcm }
}

/**
 * Collects the checksums listed in a folder's .md5 and .st5 files. A file
 * that can't be read is skipped.
 *
 * @param folder - The folder.
 * @param read - Reads a file as text (for tests).
 * @returns The checksums by lower-cased file name (the first listing wins).
 */
export async function readChecksums(
  folder: string,
  read = (path: string): Promise<string> => readFile(path, 'latin1')
): Promise<Checksums> {
  const sums: Checksums = { file: new Map(), pcm: new Map() }
  const names = (await readdir(folder, { withFileTypes: true }))
    .filter((e) => e.isFile() && CHECKSUM_EXTENSIONS.has(extname(e.name).toLowerCase()))
    .map((e) => e.name)
    .sort()
  for (const from of names) {
    const text = await read(join(folder, from)).catch(() => '')
    const parsed = parseChecksumFile(text, extname(from).toLowerCase() === '.st5')
    for (const [kind, list] of [
      ['file', parsed.file],
      ['pcm', parsed.pcm]
    ] as const) {
      for (const [name, md5] of list) {
        if (!sums[kind].has(name.toLowerCase())) sums[kind].set(name.toLowerCase(), { md5, from })
      }
    }
  }
  return sums
}

/**
 * Hashes a whole file.
 *
 * @param path - The file.
 * @returns Its MD5, in lower-case hex.
 */
export function fileMd5(path: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = createHash('md5')
    createReadStream(path)
      .on('data', (chunk) => hash.update(chunk))
      .on('error', reject)
      .on('end', () => resolve(hash.digest('hex')))
  })
}
