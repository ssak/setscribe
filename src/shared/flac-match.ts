// Pairing FLAC files with setlist songs by track number.
//
// Existing titles in the files are never used for matching (tapes are often
// mislabeled); they're only shown so the user can sanity-check the pairing.

import type { Track } from './setlist-types'

export type NumberSource = 'tag' | 'filename'

export interface FlacFileInfo {
  name: string
  /** Existing TITLE tag, shown for reference only. */
  title?: string
  /** Track number from the TRACKNUMBER tag, or failing that the file name. */
  trackNumber?: number
  discNumber?: number
  numberSource?: NumberSource
  /** Set when the file couldn't be read as FLAC. */
  error?: string
}

/** file name → setlist track number, or null for "don't tag this file". */
export type Assignment = Record<string, number | null>

/** "3", "03", "3/12" → 3. */
export function parseNumberTag(value: string | undefined): number | undefined {
  const m = value ? /^\s*0*(\d+)/.exec(value) : null
  const n = m ? Number(m[1]) : NaN
  return Number.isInteger(n) && n > 0 ? n : undefined
}

/**
 * Track (and disc) number from common file-naming styles:
 *   "gd77-05-08d1t03.flac", "d2 t01 Scarlet.flac" → disc + track
 *   "1-03 Loser.flac"                             → disc 1, track 3
 *   "03 Loser.flac", "03. Loser.flac", "t03.flac" → track 3
 */
export function parseNumbersFromName(name: string): { track?: number; disc?: number } {
  const stem = name.replace(/\.flac$/i, '')
  let m = /d(\d{1,2})[\s._-]*t(\d{1,3})(?!\d)/i.exec(stem)
  if (m) return { disc: Number(m[1]), track: Number(m[2]) }
  m = /^(\d)-(\d{2,3})(?!\d)/.exec(stem)
  if (m) return { disc: Number(m[1]), track: Number(m[2]) }
  m = /(?:^|[\s._-])t(\d{1,3})(?!\d)/i.exec(stem)
  if (m) return { track: Number(m[1]) }
  m = /^(\d{1,3})(?!\d)/.exec(stem)
  if (m) return { track: Number(m[1]) }
  return {}
}

/**
 * Default pairing: a file goes to the setlist song with the same track number.
 *
 * Setlist numbers run continuously across sets (1…N). If the files instead
 * restart at 1 on each disc (d1t01…, d2t01…), numbers are made continuous by
 * offsetting each disc by the highest track number on the discs before it.
 * Files whose number is missing, ambiguous or past the end of the setlist are
 * left unassigned for the user to choose.
 */
export function autoMatch(files: FlacFileInfo[], tracks: Track[]): Assignment {
  const assignment: Assignment = Object.fromEntries(files.map((f) => [f.name, null]))
  const numbered = files.filter((f) => f.trackNumber !== undefined && !f.error)
  const setlistNumbers = new Set(tracks.map((t) => t.track))

  const continuous = new Map<string, number>()
  const trackNums = numbered.map((f) => f.trackNumber!)
  if (new Set(trackNums).size === trackNums.length) {
    for (const f of numbered) continuous.set(f.name, f.trackNumber!)
  } else {
    const keys = numbered.map((f) => `${f.discNumber ?? 0}:${f.trackNumber}`)
    if (new Set(keys).size === keys.length) {
      const discs = [...new Set(numbered.map((f) => f.discNumber ?? 0))].sort((a, b) => a - b)
      let offset = 0
      for (const disc of discs) {
        const onDisc = numbered.filter((f) => (f.discNumber ?? 0) === disc)
        for (const f of onDisc) continuous.set(f.name, offset + f.trackNumber!)
        offset += Math.max(...onDisc.map((f) => f.trackNumber!))
      }
    }
    // Otherwise the numbers are ambiguous (duplicates with no disc to tell
    // them apart), so nothing is auto-assigned.
  }

  for (const [name, n] of continuous) {
    if (setlistNumbers.has(n)) assignment[name] = n
  }
  return assignment
}

/** Setlist track numbers assigned to more than one file. */
export function duplicateAssignments(assignment: Assignment): Set<number> {
  const seen = new Set<number>()
  const dupes = new Set<number>()
  for (const n of Object.values(assignment)) {
    if (n === null) continue
    if (seen.has(n)) dupes.add(n)
    seen.add(n)
  }
  return dupes
}
