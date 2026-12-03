// Reading the setlist text files kept beside a recording (a taper's info file).

import { readdir, readFile, stat } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { parseSetlistText } from '../shared/setlist-text'
import type { SetlistFile } from '../shared/types'

/** Text files larger than this aren't setlists. */
const MAX_BYTES = 512 * 1024
/** At most this many text files are read from a folder. */
const MAX_FILES = 40

/**
 * Windows-1252's characters for bytes 0x80–0x9F, where it differs from
 * Latin-1 (curly quotes, dashes, "…"); unused bytes stay as they are.
 */
const CP1252_HIGH =
  '\u20ac\u0081\u201a\u0192\u201e\u2026\u2020\u2021\u02c6\u2030\u0160\u2039\u0152\u008d\u017d\u008f' +
  '\u0090\u2018\u2019\u201c\u201d\u2022\u2013\u2014\u02dc\u2122\u0161\u203a\u0153\u009d\u017e\u0178'

/**
 * Decodes a text file: UTF-8 if it is valid UTF-8, otherwise Windows-1252,
 * which older info files were written in.
 *
 * @param bytes - The file's contents.
 * @returns Its text.
 */
export function decodeText(bytes: Uint8Array): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    let text = ''
    for (const byte of bytes) {
      text += byte >= 0x80 && byte <= 0x9f ? CP1252_HIGH[byte - 0x80] : String.fromCharCode(byte)
    }
    return text
  }
}

/**
 * Reads one text file as a setlist.
 *
 * @param path - The file's path.
 * @returns The file's name and the setlist read from it; a file too large to
 * be a setlist lists no tracks.
 * @throws If the file can't be read.
 */
export async function readSetlistFile(path: string): Promise<SetlistFile> {
  const name = basename(path)
  if ((await stat(path)).size > MAX_BYTES) return { name, setlist: { tracks: [] } }
  return { name, setlist: parseSetlistText(decodeText(await readFile(path))) }
}

/**
 * Reads the folder's .txt files and keeps those that list a setlist.
 * Checksum and length listings list no tracks, so they're left out.
 *
 * @param folder - Absolute path of the folder.
 * @returns Each file with a setlist, in name order; empty if none (or the folder can't be read).
 */
export async function readSetlistFiles(folder: string): Promise<SetlistFile[]> {
  let names: string[]
  try {
    names = (await readdir(folder, { withFileTypes: true }))
      .filter(
        (entry) => entry.isFile() && !entry.name.startsWith('.') && /\.txt$/i.test(entry.name)
      )
      .map((entry) => entry.name)
      .sort()
      .slice(0, MAX_FILES)
  } catch {
    return []
  }
  const found: SetlistFile[] = []
  for (const name of names) {
    try {
      const file = await readSetlistFile(join(folder, name))
      if (file.setlist.tracks.length > 0) found.push(file)
    } catch {
      // An unreadable text file just isn't offered.
    }
  }
  return found
}
