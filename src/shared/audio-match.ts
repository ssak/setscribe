// Pairing audio files with setlist songs.
//
// Files are kept in order and paired using their existing titles as
// evidence when those clearly resemble the setlist (this copes with tuning
// tracks and songs split across files); otherwise by track number.
// Nothing is ever paired out of order, and doubtful files are left for the
// user to choose.

import type { AudioFileInfo, Assignment, Track } from './types'

/**
 * Reads a number from a TRACKNUMBER or DISCNUMBER value.
 *
 * @param value - e.g. "3", "03" or "3/12".
 * @returns The leading number (3), or undefined if there isn't one or it's 0.
 */
export function parseNumberTag(value: string | undefined): number | undefined {
  const m = value ? /^\s*0*(\d+)/.exec(value) : null
  const n = m ? Number(m[1]) : NaN
  return Number.isInteger(n) && n > 0 ? n : undefined
}

/**
 * Reads track and disc numbers from tags. Many tapers (and Roon) put both in
 * one number, disc × 100 + track ("101" = disc 1, track 1; "302" = disc 3,
 * track 2); that's decoded when there's no DISCNUMBER.
 *
 * @param trackValue - The TRACKNUMBER value.
 * @param discValue - The DISCNUMBER value.
 * @returns The track and disc numbers (either may be undefined).
 */
export function parseTrackTags(
  trackValue: string | undefined,
  discValue: string | undefined
): { track?: number; disc?: number } {
  const track = parseNumberTag(trackValue)
  const disc = parseNumberTag(discValue)
  if (track !== undefined && disc === undefined && track >= 100 && track % 100 > 0) {
    return { disc: Math.floor(track / 100), track: track % 100 }
  }
  return { track, disc }
}

/**
 * Reads track (and disc) numbers from a file name, in common taper styles:
 * "gd77-05-08d1t03", "d2 t01 Song", "1-03 Song", "03 Song", "t03".
 *
 * @param name - File name, with or without an audio extension.
 * @returns The track and disc numbers found; empty if the name has none.
 */
export function parseNumbersFromName(name: string): { track?: number; disc?: number } {
  const stem = name.replace(/\.(flac|mp3|aac|m4a|mp4|alac)$/i, '')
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

interface Numbered {
  name: string
  track?: number
  disc?: number
  error?: string
}

/**
 * Pairs files with songs by number. Setlist numbers run 1…N across sets; if
 * the files restart at 1 on each disc, each disc is offset by the highest
 * track number on the discs before it. Files with no number, a number past
 * the setlist, a read error, or ambiguous numbers (repeats with no disc) are
 * left unpaired.
 *
 * @param files - Each file's name, track and disc numbers, and read error if any.
 * @param tracks - The setlist's songs.
 * @returns For each file name, the song's track number or null.
 */
function matchNumbers(files: Numbered[], tracks: Track[]): Assignment {
  const assignment: Assignment = Object.fromEntries(files.map((f) => [f.name, null]))
  const numbered = files.filter((f) => f.track !== undefined && !f.error)
  const setlistNumbers = new Set(tracks.map((t) => t.track))

  const continuous = new Map<string, number>()
  const trackNums = numbered.map((f) => f.track!)
  if (new Set(trackNums).size === trackNums.length) {
    for (const f of numbered) continuous.set(f.name, f.track!)
  } else {
    const keys = numbered.map((f) => `${f.disc ?? 0}:${f.track}`)
    if (new Set(keys).size === keys.length) {
      const discs = [...new Set(numbered.map((f) => f.disc ?? 0))].sort((a, b) => a - b)
      let offset = 0
      for (const disc of discs) {
        const onDisc = numbered.filter((f) => (f.disc ?? 0) === disc)
        for (const f of onDisc) continuous.set(f.name, offset + f.track!)
        offset += Math.max(...onDisc.map((f) => f.track!))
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

/**
 * Counts paired files.
 *
 * @param a - A pairing.
 * @returns How many files have a song.
 */
const countAssigned = (a: Assignment): number => Object.values(a).filter((n) => n !== null).length

// ---------------------------------------------------------------------------
// Matching by existing titles
// ---------------------------------------------------------------------------

const FILLER_WORDS = new Set(['the', 'a', 'an', 'and', 'of', 'to'])

/** Files that are never songs (tuning, crowd noise…), so gap-filling skips them. */
const NOT_A_SONG =
  /^\s*(tuning|crowd|crowd noise|intro|introduction|banter|applause|encore break|set ?break|stage announcements?|announcements?|dead air|filler|tape flip|noise)\b/i

/**
 * Splits a title into the words that identify it.
 *
 * @param title - A song title.
 * @returns Lower-case words without accents, apostrophes, punctuation, filler words (the, a, an, and, of, to) or repeats.
 */
export function titleWords(title: string | undefined): string[] {
  if (!title) return []
  const words = title
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/['’]/g, '')
    .split(/[^a-z0-9]+/)
    .filter((w) => w && !FILLER_WORDS.has(w))
  return [...new Set(words)]
}

/**
 * Compares two words, allowing one typo (an insertion, deletion or
 * substitution) in words of five or more letters.
 *
 * @param a - A word.
 * @param b - Another word.
 * @returns True if they're the same word.
 */
function sameWord(a: string, b: string): boolean {
  if (a === b) return true
  if (Math.min(a.length, b.length) < 5 || Math.abs(a.length - b.length) > 1) return false
  // At most one insertion, deletion or substitution.
  let i = 0
  let j = 0
  let edits = 0
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      i++
      j++
      continue
    }
    if (++edits > 1) return false
    if (a.length > b.length) i++
    else if (b.length > a.length) j++
    else {
      i++
      j++
    }
  }
  return edits + (a.length - i) + (b.length - j) <= 1
}

/**
 * Measures how much two titles look like the same song: the share of the
 * shorter title's words found in the other ("You Ain't Woman Enough" fully
 * matches "You Ain't Woman Enough (to Take My Man)").
 *
 * @param a - A title.
 * @param b - Another title.
 * @returns 0 (nothing in common, or a title missing) to 1 (all of the shorter title's words match).
 */
export function titleSimilarity(a: string | undefined, b: string | undefined): number {
  const A = titleWords(a)
  const B = titleWords(b)
  if (A.length === 0 || B.length === 0) return 0
  const [short, long] = A.length <= B.length ? [A, B] : [B, A]
  const found = short.filter((w) => long.some((v) => sameWord(w, v))).length
  return found / short.length
}

/** Matches below this are treated as "no evidence". */
export const TITLE_MATCH_THRESHOLD = 0.6

/**
 * Pairs files with songs using the files' existing titles, keeping both in
 * order: an alignment, like a diff, that maximises total title similarity
 * (matches below {@link TITLE_MATCH_THRESHOLD} don't count). Extra files and
 * missing songs are skipped. Between confident matches, leftover files and
 * songs are paired in order if their counts are equal (never tuning, crowd
 * and similar files).
 *
 * @param files - The folder's files, in order.
 * @param tracks - The setlist's songs, in order.
 * @returns The pairing, and how many pairs came from confident title matches (gap-filled pairs not counted).
 */
function matchTitles(
  files: AudioFileInfo[],
  tracks: Track[]
): { assignment: Assignment; confident: number } {
  const assignment: Assignment = Object.fromEntries(files.map((f) => [f.name, null]))
  const F = files.length
  const T = tracks.length
  const sim = files.map((f) =>
    tracks.map((t) => {
      const s = f.error ? 0 : titleSimilarity(f.title, t.title)
      return s >= TITLE_MATCH_THRESHOLD ? s : 0
    })
  )

  // best[i][j]: best total similarity using the first i files and j songs.
  const best = Array.from({ length: F + 1 }, () => new Array<number>(T + 1).fill(0))
  for (let i = 1; i <= F; i++) {
    for (let j = 1; j <= T; j++) {
      const pair = sim[i - 1][j - 1] > 0 ? best[i - 1][j - 1] + sim[i - 1][j - 1] : -Infinity
      best[i][j] = Math.max(pair, best[i - 1][j], best[i][j - 1])
    }
  }
  const anchors: [number, number][] = []
  for (let i = F, j = T; i > 0 && j > 0;) {
    if (sim[i - 1][j - 1] > 0 && best[i][j] === best[i - 1][j - 1] + sim[i - 1][j - 1]) {
      anchors.unshift([i - 1, j - 1])
      i--
      j--
    } else if (best[i][j] === best[i - 1][j]) i--
    else j--
  }
  for (const [fi, tj] of anchors) assignment[files[fi].name] = tracks[tj].track
  if (anchors.length === 0) return { assignment, confident: 0 }

  // Fill the gaps around anchors when files and songs line up one-to-one.
  const bounds: [number, number][] = [[-1, -1], ...anchors, [F, T]]
  for (let k = 0; k < bounds.length - 1; k++) {
    const gapFiles = files
      .slice(bounds[k][0] + 1, bounds[k + 1][0])
      .filter((f) => !f.error && !NOT_A_SONG.test(f.title ?? ''))
    const gapSongs = tracks.slice(bounds[k][1] + 1, bounds[k + 1][1])
    if (gapFiles.length > 0 && gapFiles.length === gapSongs.length) {
      gapFiles.forEach((f, n) => (assignment[f.name] = gapSongs[n].track))
    }
  }
  return { assignment, confident: anchors.length }
}

// ---------------------------------------------------------------------------
// Choosing a pairing
// ---------------------------------------------------------------------------

export interface AutoMatch {
  assignment: Assignment
  /**
   * How it was paired: by the files' existing titles (in order), by each
   * file's track number (tag, else name), or by numbers in the file names.
   */
  source: 'titles' | 'files' | 'names'
}

/**
 * Makes the default pairing. If the files' existing titles confidently place
 * at least half the songs, the in-order title pairing is used. Otherwise files
 * are paired by track number (from tags, else names), or by file-name numbers
 * alone when those pair more files.
 *
 * @param files - The folder's files, in order.
 * @param tracks - The setlist's songs.
 * @returns The pairing (file name → track number or null) and which method produced it.
 */
export function autoMatchWithSource(files: AudioFileInfo[], tracks: Track[]): AutoMatch {
  // Only confident title matches count as evidence, not gap-filled ones.
  const byTitle = matchTitles(files, tracks)
  if (tracks.length > 0 && byTitle.confident >= tracks.length / 2) {
    return { assignment: byTitle.assignment, source: 'titles' }
  }
  const primary = matchNumbers(
    files.map((f) => ({ name: f.name, track: f.trackNumber, disc: f.discNumber, error: f.error })),
    tracks
  )
  const byName = matchNumbers(
    files.map((f) => ({ name: f.name, ...parseNumbersFromName(f.name), error: f.error })),
    tracks
  )
  return countAssigned(byName) > countAssigned(primary)
    ? { assignment: byName, source: 'names' }
    : { assignment: primary, source: 'files' }
}

/**
 * Makes the default pairing (see {@link autoMatchWithSource}).
 *
 * @param files - The folder's files, in order.
 * @param tracks - The setlist's songs.
 * @returns For each file name, the paired song's track number or null.
 */
export function autoMatch(files: AudioFileInfo[], tracks: Track[]): Assignment {
  return autoMatchWithSource(files, tracks).assignment
}

/**
 * Finds songs paired with more than one file (writing is blocked until fixed).
 *
 * @param assignment - File name → song (track number or id), or null.
 * @returns The songs that appear more than once.
 */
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
