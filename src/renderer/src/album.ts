// The editable album the UI works on, built from a setlist.fm lookup (or
// from a folder's own tags, when there's no show to look up).

import { isMeaningfulTitle, isNotASongTitle } from '../../shared/audio-match'
import { buildAlbumTitle } from '../../shared/album-title'
import { commonTag, showHints } from '../../shared/folder-hints'
import type {
  Album,
  AudioFileInfo,
  LookupResult,
  SetlistFile,
  TextTrack,
  Track
} from '../../shared/types'
import { renumber } from '../../shared/tag-fields'
import { noun, plural } from '../../shared/text'

/** A track with a stable id, so rows stay steady while tracks are reordered and deleted. */
export interface EditableTrack extends Track {
  id: number
}

export interface EditableAlbum extends Album {
  tracks: EditableTrack[]
}

/**
 * Builds the editable album from a show. Album artist starts as the artist,
 * and each track gets a stable id.
 *
 * @param result - The show's details and songs.
 * @param albumTitle - The title to start with (empty if the user must choose one).
 * @returns The editable album.
 */
export function albumFromLookup(result: LookupResult, albumTitle: string): EditableAlbum {
  return {
    albumTitle,
    artist: result.show.artist,
    albumArtist: result.albumArtist ?? result.show.artist,
    date: result.show.date,
    tracks: renumber(result.tracks.map((t, i) => ({ ...t, id: i + 1 })))
  }
}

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
 * written when there's no show to find on setlist.fm. Each file gets a track,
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
  const tracks: Track[] = files.map((f) => {
    const title = isMeaningfulTitle(f.title) ? f.title!.trim() : titleFromFileName(f.name)
    return {
      title,
      track: 0,
      disc: f.discNumber ?? 1,
      ...(isNotASongTitle(f.title) ? { notSong: true } : {})
    }
  })
  const albumArtist = commonTag(files, ['ALBUMARTIST'])
  return {
    show: { artist: hints.band?.value ?? '', date: hints.date?.value ?? '', venue: '', city: '' },
    tracks,
    suggestedTitle: commonTag(files, ['ALBUM']) ?? '',
    titleIssues: [],
    ...(albumArtist ? { albumArtist } : {}),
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
  const m = /[ds](\d{1,2})[\s._-]*t(\d{1,3})(?!\d)/i.exec(file.name.replace(/\.[^.]+$/, ''))
  return m ? `${Number(m[1])}-${Number(m[2])}` : undefined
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
  const keyOf = (t: TextTrack): string | undefined =>
    t.disc !== undefined && t.track !== undefined ? `${t.disc}-${t.track}` : undefined
  const fileKeys = files.map(fileKey)
  const unique = (keys: (string | undefined)[]): Map<string, number> => {
    const at = new Map<string, number>()
    const repeated = new Set<string>()
    keys.forEach((k, i) => {
      if (k === undefined) return
      if (at.has(k)) repeated.add(k)
      else at.set(k, i)
    })
    for (const k of repeated) at.delete(k)
    return at
  }
  const fileAt = unique(fileKeys)
  const listedAt = unique(listed.map(keyOf))
  const matches = [...listedAt].filter(([k]) => fileAt.has(k))
  // Use the ids only if they clearly match the files (not, say, set numbers against disc numbers).
  const byKey = matches.length >= Math.max(2, listed.length * 0.8)

  const forFile = new Map<number, number>()
  if (byKey) for (const [k, i] of matches) forFile.set(fileAt.get(k)!, i)
  const used = new Set(forFile.values())
  const rest = listed.map((_, i) => i).filter((i) => !used.has(i))
  for (let f = 0; f < files.length && rest.length > 0; f++) {
    if (!forFile.has(f)) forFile.set(f, rest.shift()!)
  }

  const track = (t: TextTrack, disc: number | undefined): Track => ({
    title: t.title,
    track: 0,
    disc: disc ?? t.disc ?? 1,
    ...(isNotASongTitle(t.title) ? { notSong: true } : {})
  })
  const paired = files.map((f, i): Track => {
    const at = forFile.get(i)
    // The file's own disc (from its tags or name) beats the text's, which may have typos.
    const disc = f.discNumber ?? (fileKeys[i] ? Number(fileKeys[i]!.split('-')[0]) : undefined)
    if (at !== undefined) return track(listed[at], disc)
    const title = isMeaningfulTitle(f.title) ? f.title!.trim() : titleFromFileName(f.name)
    return {
      title,
      track: 0,
      disc: f.discNumber ?? 1,
      ...(isNotASongTitle(title) ? { notSong: true } : {})
    }
  })
  return [...paired, ...rest.map((i) => track(listed[i], undefined))]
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
  const gap = (s: SetlistFile): number => Math.abs(s.setlist.tracks.length - fileCount)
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

/**
 * Lists why the album can't be exported yet.
 *
 * @param album - The album.
 * @returns Messages for a missing title, no tracks, or untitled tracks; empty when it can be exported.
 */
export function albumProblems(album: EditableAlbum): string[] {
  const problems: string[] = []
  if (!album.albumTitle.trim()) problems.push('Set an album title to export this show.')
  if (album.tracks.length === 0) problems.push('Add at least one track.')
  const untitled = album.tracks.filter((t) => !t.title.trim()).map((t) => t.track)
  if (untitled.length > 0) {
    problems.push(
      `${noun(untitled.length, 'Track')} ${untitled.join(', ')} ${noun(untitled.length, 'has', 'have')} no title.`
    )
  }
  return problems
}

/**
 * Picks an id for a new track.
 *
 * @param tracks - The current tracks.
 * @returns One more than the highest id (1 for an empty list).
 */
export function nextTrackId(tracks: EditableTrack[]): number {
  return Math.max(0, ...tracks.map((t) => t.id)) + 1
}

/** Title given to a track marked as not a song when its file has no title. */
export const NOT_A_SONG_TITLE = 'Tuning'

/**
 * Inserts an empty track at a position, on the same disc as the track it goes
 * before (or the last track's disc when added at the end).
 *
 * @param tracks - The tracks.
 * @param index - Where to insert it (0…length).
 * @returns The tracks with the new one, and its id.
 */
export function insertTrack(
  tracks: EditableTrack[],
  index: number
): { tracks: EditableTrack[]; id: number } {
  const id = nextTrackId(tracks)
  const disc = (tracks[index] ?? tracks.at(-1))?.disc ?? 1
  const next = [...tracks]
  next.splice(index, 0, { id, title: '', track: 0, disc })
  return { tracks: next, id }
}

/**
 * Copies a track to just after itself, e.g. for a song split across two files.
 *
 * @param tracks - The tracks.
 * @param index - The track to copy.
 * @returns The tracks with the copy, and its id.
 */
export function duplicateTrack(
  tracks: EditableTrack[],
  index: number
): { tracks: EditableTrack[]; id: number } {
  const id = nextTrackId(tracks)
  const next = [...tracks]
  next.splice(index + 1, 0, { ...tracks[index], id })
  return { tracks: next, id }
}

/**
 * Marks a track as not a song (or a song again). A track marked as not a
 * song takes its file's title, or {@link NOT_A_SONG_TITLE} if the file has
 * none; unmarking keeps whatever title it has.
 *
 * @param track - The track.
 * @param notSong - True to mark it as not a song.
 * @param fileTitle - The current title of the file beside it, if any.
 * @returns The updated track.
 */
export function markNotSong(
  track: EditableTrack,
  notSong: boolean,
  fileTitle?: string
): EditableTrack {
  if (!notSong) return { ...track, notSong: false }
  return { ...track, notSong: true, title: fileTitle?.trim() || NOT_A_SONG_TITLE }
}

/**
 * Describes how many songs (and other tracks) the album has.
 *
 * @param tracks - The tracks.
 * @returns e.g. "19 songs" or "19 songs · 2 other tracks".
 */
export function describeTrackCount(tracks: EditableTrack[]): string {
  const others = tracks.filter((t) => t.notSong).length
  const songs = plural(tracks.length - others, 'song')
  return others > 0 ? `${songs} · ${plural(others, 'other track')}` : songs
}

/**
 * Checks whether inserting an item at a point would actually move it.
 * Inserting just before or just after itself leaves it where it is.
 *
 * @param from - The item's current index.
 * @param to - The insertion index (0…length).
 * @returns True if the item would change place.
 */
export function movesItem(from: number, to: number): boolean {
  return to !== from && to !== from + 1
}

/**
 * Moves an item to an insertion point.
 *
 * @param items - The list.
 * @param from - The item's current index.
 * @param to - Where to insert it, as an index into the original list (0 = before the first item, `items.length` = after the last).
 * @returns A new list with the item moved, or the same list if `to` leaves it where it is.
 */
export function moveItem<T>(items: T[], from: number, to: number): T[] {
  if (!movesItem(from, to)) return items
  const next = [...items]
  const [item] = next.splice(from, 1)
  next.splice(to > from ? to - 1 : to, 0, item)
  return next
}

/**
 * Works out where a dragged row would be inserted.
 *
 * @param midpoints - The vertical middle of each row, top to bottom (page or viewport coordinates, matching `y`).
 * @param y - The pointer's vertical position.
 * @returns The insertion index: before the first row whose middle is below the pointer, or after the last row.
 */
export function insertionIndex(midpoints: number[], y: number): number {
  const i = midpoints.findIndex((m) => y < m)
  return i === -1 ? midpoints.length : i
}
