// Works out the new file names for a pattern, and whether they can be used.

import { fileNameFor, parsePattern } from '../../../shared/file-names'
import type { AudioFileInfo } from '../../../shared/types'
import type { PairedRow } from './pairing'

/** What renaming with a pattern would do. */
export interface RenamePlan {
  /** Every paired file with its new name (unchanged ones too), in folder order. */
  preview: { from: string; to: string }[]
  /** The files whose name would change. */
  renames: { from: string; to: string }[]
  /** Why the names can't be used, if they can't (then nothing is renamed). */
  problem?: string
}

/**
 * Works out each paired file's new name from the pattern and its new tags,
 * and checks that no two files would get the same name and that no other
 * file in the folder already has one of the new names (ignoring case, as
 * Windows and macOS do).
 *
 * @param pattern - e.g. "<track number> <artist> <track name>".
 * @param paired - The files that have a track beside them.
 * @param files - Every file in the folder.
 * @returns The new names and any problem with them.
 */
export function planRenames(
  pattern: string,
  paired: PairedRow[],
  files: AudioFileInfo[]
): RenamePlan {
  const parsed = parsePattern(pattern)
  if (!parsed.ok) return { preview: [], renames: [], problem: parsed.message }
  const preview: RenamePlan['preview'] = []
  for (const row of paired) {
    const to = fileNameFor(parsed.parts, row.newTags, row.file.name)
    if (!to) {
      return { preview: [], renames: [], problem: `“${row.file.name}” would get an empty name.` }
    }
    preview.push({ from: row.file.name, to })
  }
  const renames = preview.filter((rename) => rename.to !== rename.from)
  const plan = { preview, renames }

  const newNamesSeen = new Set<string>()
  for (const { to } of preview) {
    const caseless = to.toLowerCase()
    if (newNamesSeen.has(caseless)) {
      return {
        ...plan,
        problem: `Two files would be named “${to}”. Add a field such as <track number>.`
      }
    }
    newNamesSeen.add(caseless)
  }
  // Files that keep their name, keyed by their name in lower case.
  const moving = new Set(renames.map((rename) => rename.from))
  const staying = new Map(
    files
      .filter((file) => !moving.has(file.name))
      .map((file) => [file.name.toLowerCase(), file.name])
  )
  for (const { from, to } of renames) {
    const other = staying.get(to.toLowerCase())
    if (other && other !== from) {
      return {
        ...plan,
        problem: `“${other}” is already in the folder, so “${from}” can’t take its name.`
      }
    }
  }
  return plan
}
