// Where new tags come from, other than an online search (etree or
// setlist.fm): a folder's own tags, or a setlist text file kept with the
// recording. Each is built as a LookupResult, so it opens like a show.

import { isMeaningfulTitle, isNotASongTitle } from '../../shared/audio-match'
import { buildAlbumTitle } from '../../shared/album-title'
import { commonTag, dateFromTag, showHints } from '../../shared/folder-hints'
import { SHARED_FIELDS, existingValue } from '../../shared/tag-fields'
import type {
  AudioFileInfo,
  LookupResult,
  SetlistFile,
  SharedKey,
  TextTrack,
  Track
} from '../../shared/types'

/**
 * Titles a file from its name, for a file whose title tag says nothing: the
 * name without its extension and any leading track number.
 *
 * @param name - The file name, e.g. "01 Loser.flac".
 * @returns e.g. "Loser"; the whole stem if nothing else is left ("03.flac" → "03").
 */
export function titleFromFileName(name: string): string {
  const stem = name.replace(/\.[^.]+$/, '').trim()
  return stem.replace(/^\d{1,3}(?:\s*[-._)]\s*|\s+)/, '').trim() || stem
}

/**
 * Builds a "show" from a folder's own tags, so its files can be edited and
 * written when there's no show to find online. Each file gets a track,
 * in folder order, titled from its title tag or else its name; files titled
 * tuning, crowd and the like are marked as not songs. The album, artist,
 * album artist and date are the values the files share, the artist and date
 * falling back to what the folder's name suggests.
 *
 * @param folderName - The folder's name, e.g. "gd77-05-08".
 * @param files - The folder's files, in folder order.
 * @returns A lookup result to open like a show, marked with the folder's name.
 */
export function lookupFromFiles(folderName: string, files: AudioFileInfo[]): LookupResult {
  const hints = showHints(folderName, files)
  const artist = hints.band?.value ?? ''
  const shared: Record<SharedKey, string> = {
    ALBUM: commonTag(files, ['ALBUM']) ?? '',
    ARTIST: artist,
    ALBUMARTIST: commonTag(files, ['ALBUMARTIST']) ?? artist,
    DATE: hints.date?.value ?? '',
    GENRE: commonTag(files, ['GENRE']) ?? ''
  }
  // Dates are compared as the date box reads them, so 1977/05/08 matches 1977-05-08.
  const matchesShared = (key: SharedKey, value: string): boolean =>
    key === 'DATE' ? (dateFromTag(value) ?? value) === shared.DATE : value === shared[key]
  const tracks: Track[] = files.map((file) => {
    const title = isMeaningfulTitle(file.title) ? file.title!.trim() : titleFromFileName(file.name)
    // A file whose own value differs keeps it; one without a value takes the shared one.
    const ownValues: Partial<Record<SharedKey, string>> = {}
    for (const { key } of SHARED_FIELDS) {
      const value = existingValue(file.tags, key)?.trim()
      if (value && !matchesShared(key, value)) ownValues[key] = value
    }
    return {
      title,
      track: 0, // numbered when the album is built
      disc: file.discNumber ?? 1,
      ...(isNotASongTitle(file.title) ? { notSong: true } : {}),
      ...(Object.keys(ownValues).length > 0 ? { fields: ownValues } : {})
    }
  })
  return {
    show: { artist, date: shared.DATE, venue: '', city: '' },
    tracks,
    suggestedTitle: shared.ALBUM,
    titleIssues: [],
    ...(shared.ALBUMARTIST !== artist ? { albumArtist: shared.ALBUMARTIST } : {}),
    ...(shared.GENRE ? { genre: shared.GENRE } : {}),
    fromFolder: folderName
  }
}

/**
 * Finds the disc and track a file's name gives, as "d1t03" or "s2t01" do.
 *
 * @param file - The file.
 * @returns "disc-track", or undefined if the name doesn't say.
 */
function fileKey(file: AudioFileInfo): string | undefined {
  const stem = file.name.replace(/\.[^.]+$/, '')
  const discAndTrack = /[ds](\d{1,2})[\s._-]*t(\d{1,3})(?!\d)/i.exec(stem)
  if (!discAndTrack) return undefined
  const [, disc, track] = discAndTrack
  return `${Number(disc)}-${Number(track)}`
}

/**
 * Pairs the tracks a text file lists with the folder's files. Where the text
 * names each track's disc and track ("d1t03", "s2t01", "103") and nearly all
 * of them match a file's name, each goes beside that file; the rest pair up
 * in order. Files the text has no track for keep their own title; tracks left
 * over go at the end.
 *
 * @param files - The folder's files, in folder order.
 * @param listed - The text's tracks, in the order listed.
 * @returns One track per file, in folder order, then any left over.
 */
export function pairTextTracks(files: AudioFileInfo[], listed: TextTrack[]): Track[] {
  /** A listed track's "disc-track" key, when the text gives both. */
  const listedKey = (textTrack: TextTrack): string | undefined =>
    textTrack.disc !== undefined && textTrack.track !== undefined
      ? `${textTrack.disc}-${textTrack.track}`
      : undefined
  const fileKeys = files.map(fileKey)

  /**
   * Maps each key to its position, leaving out keys that appear more than once.
   *
   * @param keys - One key (or undefined) per item.
   * @returns Key → index of the only item with that key.
   */
  const indexUniqueKeys = (keys: (string | undefined)[]): Map<string, number> => {
    const indexByKey = new Map<string, number>()
    const repeated = new Set<string>()
    keys.forEach((key, index) => {
      if (key === undefined) return
      if (indexByKey.has(key)) repeated.add(key)
      else indexByKey.set(key, index)
    })
    for (const key of repeated) indexByKey.delete(key)
    return indexByKey
  }
  const fileIndexByKey = indexUniqueKeys(fileKeys)
  const listedIndexByKey = indexUniqueKeys(listed.map(listedKey))
  const keyMatches = [...listedIndexByKey].filter(([key]) => fileIndexByKey.has(key))
  // Use the ids only if they clearly match the files (not, say, set numbers against disc numbers).
  const pairByKey = keyMatches.length >= Math.max(2, listed.length * 0.8)

  // File index → index of the listed track that goes beside it.
  const listedIndexForFile = new Map<number, number>()
  if (pairByKey) {
    for (const [key, listedIndex] of keyMatches) {
      listedIndexForFile.set(fileIndexByKey.get(key)!, listedIndex)
    }
  }
  // The listed tracks not yet paired go beside the remaining files, in order.
  const pairedListed = new Set(listedIndexForFile.values())
  const unpairedListed = listed
    .map((_track, listedIndex) => listedIndex)
    .filter((listedIndex) => !pairedListed.has(listedIndex))
  for (let fileIndex = 0; fileIndex < files.length && unpairedListed.length > 0; fileIndex++) {
    if (!listedIndexForFile.has(fileIndex)) {
      listedIndexForFile.set(fileIndex, unpairedListed.shift()!)
    }
  }

  /**
   * Makes a track from a listed one.
   *
   * @param textTrack - The listed track.
   * @param disc - The disc to use instead of the text's, if known.
   * @returns The track (numbered later).
   */
  const fromText = (textTrack: TextTrack, disc: number | undefined): Track => ({
    title: textTrack.title,
    track: 0,
    disc: disc ?? textTrack.disc ?? 1,
    ...(isNotASongTitle(textTrack.title) ? { notSong: true } : {})
  })
  const paired = files.map((file, fileIndex): Track => {
    const listedIndex = listedIndexForFile.get(fileIndex)
    // The file's own disc (from its tags or name) beats the text's, which may have typos.
    const nameKey = fileKeys[fileIndex]
    const disc = file.discNumber ?? (nameKey ? Number(nameKey.split('-')[0]) : undefined)
    if (listedIndex !== undefined) return fromText(listed[listedIndex], disc)
    const title = isMeaningfulTitle(file.title) ? file.title!.trim() : titleFromFileName(file.name)
    return {
      title,
      track: 0,
      disc: file.discNumber ?? 1,
      ...(isNotASongTitle(title) ? { notSong: true } : {})
    }
  })
  // Whatever's still unpaired (more tracks than files) goes at the end.
  return [
    ...paired,
    ...unpairedListed.map((listedIndex) => fromText(listed[listedIndex], undefined))
  ]
}

/**
 * Orders a folder's setlist files, best first: the one whose track count is
 * closest to the number of audio files, then the one listing more tracks.
 *
 * @param setlists - The folder's setlist files.
 * @param fileCount - How many audio files the folder has.
 * @returns The files, best first.
 */
export function rankSetlistFiles(setlists: SetlistFile[], fileCount: number): SetlistFile[] {
  const gap = (file: SetlistFile): number => Math.abs(file.setlist.tracks.length - fileCount)
  return [...setlists].sort(
    (a, b) => gap(a) - gap(b) || b.setlist.tracks.length - a.setlist.tracks.length
  )
}

/**
 * Builds a "show" from a setlist text file kept with the recording. The
 * tracks are paired with the files (see pairTextTracks); the artist, date,
 * venue and place come from the file's header, the artist and date falling
 * back to the files' tags or the folder's name. The album title is built as
 * for a setlist.fm show, and asked for if it doesn't fit.
 *
 * @param folderName - The folder's name, e.g. "gd77-05-08".
 * @param files - The folder's files, in folder order.
 * @param text - The setlist file.
 * @returns A lookup result to open like a show, marked with the folder and file.
 */
export function lookupFromText(
  folderName: string,
  files: AudioFileInfo[],
  { name, setlist }: SetlistFile
): LookupResult {
  const hints = showHints(folderName, files)
  const show = {
    artist: setlist.artist ?? hints.band?.value ?? '',
    date: setlist.date ?? hints.date?.value ?? '',
    venue: setlist.venue ?? '',
    city: setlist.city ?? '',
    ...(setlist.state ? { state: setlist.state } : {})
  }
  const { title, issues } = buildAlbumTitle(show, 'The text file')
  return {
    show,
    tracks: pairTextTracks(files, setlist.tracks),
    suggestedTitle: title,
    titleIssues: issues,
    fromFolder: folderName,
    fromText: name
  }
}
