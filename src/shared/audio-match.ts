// Reading audio files' track numbers, and comparing their existing titles
// with the setlist's.

/**
 * Reads a number from a TRACKNUMBER or DISCNUMBER value.
 *
 * @param value - e.g. "3", "03" or "3/12".
 * @returns The leading number (3), or undefined if there isn't one or it's 0.
 */
export function parseNumberTag(value: string | undefined): number | undefined {
  const leadingDigits = value ? /^\s*0*(\d+)/.exec(value) : null
  const number = leadingDigits ? Number(leadingDigits[1]) : NaN
  return Number.isInteger(number) && number > 0 ? number : undefined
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

  // "d1t03", "d2 t01"
  const discAndTrack = /d(\d{1,2})[\s._-]*t(\d{1,3})(?!\d)/i.exec(stem)
  if (discAndTrack) return { disc: Number(discAndTrack[1]), track: Number(discAndTrack[2]) }

  // "1-03 Song"
  const discDashTrack = /^(\d)-(\d{2,3})(?!\d)/.exec(stem)
  if (discDashTrack) return { disc: Number(discDashTrack[1]), track: Number(discDashTrack[2]) }

  // "t03", "gd77-05-08.t03"
  const trackOnly = /(?:^|[\s._-])t(\d{1,3})(?!\d)/i.exec(stem)
  if (trackOnly) return { track: Number(trackOnly[1]) }

  // "03 Song"
  const leadingNumber = /^(\d{1,3})(?!\d)/.exec(stem)
  if (leadingNumber) return { track: Number(leadingNumber[1]) }
  return {}
}

// ---------------------------------------------------------------------------
// Comparing titles
// ---------------------------------------------------------------------------

/** Words too common to tell titles apart. */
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
    .filter((word) => word && !FILLER_WORDS.has(word))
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
  // Walk both words together. At a mismatch, count one edit and skip the
  // extra letter in the longer word (an insertion or deletion), or a letter in
  // each when they're the same length (a substitution).
  let positionInA = 0
  let positionInB = 0
  let edits = 0
  while (positionInA < a.length && positionInB < b.length) {
    if (a[positionInA] === b[positionInB]) {
      positionInA++
      positionInB++
      continue
    }
    edits++
    if (edits > 1) return false
    if (a.length > b.length) positionInA++
    else if (b.length > a.length) positionInB++
    else {
      positionInA++
      positionInB++
    }
  }
  // A letter left over at the end of either word is one more edit.
  const lettersLeft = a.length - positionInA + (b.length - positionInB)
  return edits + lettersLeft <= 1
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
  const wordsA = titleWords(a)
  const wordsB = titleWords(b)
  if (wordsA.length === 0 || wordsB.length === 0) return 0
  const [shorter, longer] = wordsA.length <= wordsB.length ? [wordsA, wordsB] : [wordsB, wordsA]
  const found = shorter.filter((word) => longer.some((other) => sameWord(word, other))).length
  return found / shorter.length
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
  const fileCount = fileTitles.length
  const songCount = songTitles.length
  // similarity[file][song], with pairs below the threshold counted as 0.
  const similarity = fileTitles.map((fileTitle) =>
    songTitles.map((songTitle) => {
      const score = titleSimilarity(fileTitle, songTitle)
      return score >= TITLE_MATCH_THRESHOLD ? score : 0
    })
  )

  // best[files][songs]: the best total similarity from lining up only the
  // first `files` files with the first `songs` songs.
  const best = Array.from({ length: fileCount + 1 }, () => new Array<number>(songCount + 1).fill(0))
  for (let files = 1; files <= fileCount; files++) {
    for (let songs = 1; songs <= songCount; songs++) {
      const pairScore = similarity[files - 1][songs - 1]
      const withPair = pairScore > 0 ? best[files - 1][songs - 1] + pairScore : -Infinity
      const skipFile = best[files - 1][songs]
      const skipSong = best[files][songs - 1]
      best[files][songs] = Math.max(withPair, skipFile, skipSong)
    }
  }

  // Walk back from the full lists, collecting the pairs that gave each best total.
  const pairs: [number, number][] = []
  let files = fileCount
  let songs = songCount
  while (files > 0 && songs > 0) {
    const pairScore = similarity[files - 1][songs - 1]
    if (pairScore > 0 && best[files][songs] === best[files - 1][songs - 1] + pairScore) {
      pairs.unshift([files - 1, songs - 1])
      files--
      songs--
    } else if (best[files][songs] === best[files - 1][songs]) files--
    else songs--
  }
  return pairs
}
