// Reading audio files' track numbers, and comparing their existing titles
// with the setlist's.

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

// ---------------------------------------------------------------------------
// Comparing titles
// ---------------------------------------------------------------------------

const FILLER_WORDS = new Set(['the', 'a', 'an', 'and', 'of', 'to'])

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

/** Titles less similar than this are treated as different songs. */
export const TITLE_MATCH_THRESHOLD = 0.6

/** Titles of files that are never songs (tuning, crowd noise, banter…). */
const NOT_A_SONG =
  /^\s*(tuning|crowd|crowd noise|intro|introduction|banter|applause|encore break|set ?break|stage announcements?|announcements?|dead air|filler|tape flip|noise)\b/i

/**
 * Checks whether a file's title says it isn't a song.
 *
 * @param title - The file's title.
 * @returns True for titles such as "tuning", "Crowd" or "set break".
 */
export function isNotASongTitle(title: string | undefined): boolean {
  return NOT_A_SONG.test(title ?? '')
}

/**
 * Checks whether a title says anything about the song, as opposed to being
 * empty or a placeholder such as "Track 01" or "03".
 *
 * @param title - A file's title.
 * @returns True if it has words that could identify a song.
 */
export function isMeaningfulTitle(title: string | undefined): boolean {
  if (!title || /^\s*(track|title|untitled)?\s*\d*\s*$/i.test(title)) return false
  return titleWords(title).length > 0
}

/**
 * Lines files up with songs by their titles, keeping both in order: an
 * alignment, like a diff, that maximises total title similarity. Only pairs
 * at least {@link TITLE_MATCH_THRESHOLD} similar count; files and songs
 * between them are left out.
 *
 * @param fileTitles - Each file's title (undefined if it has none), in folder order.
 * @param songTitles - Each song's title, in setlist order.
 * @returns Matched [file index, song index] pairs, in order.
 */
export function alignByTitles(
  fileTitles: (string | undefined)[],
  songTitles: string[]
): [number, number][] {
  const F = fileTitles.length
  const T = songTitles.length
  const sim = fileTitles.map((f) =>
    songTitles.map((t) => {
      const s = titleSimilarity(f, t)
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
  const pairs: [number, number][] = []
  for (let i = F, j = T; i > 0 && j > 0;) {
    if (sim[i - 1][j - 1] > 0 && best[i][j] === best[i - 1][j - 1] + sim[i - 1][j - 1]) {
      pairs.unshift([i - 1, j - 1])
      i--
      j--
    } else if (best[i][j] === best[i - 1][j]) i--
    else j--
  }
  return pairs
}
