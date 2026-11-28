// The editable album the UI works on, built from a setlist.fm lookup.

import type { ExportRequest, LookupResult, Track } from '../../shared/setlist-types'
import { renumber } from '../../shared/tag-fields'

/** A track with a stable id, so file pairings survive reordering and deletes. */
export interface EditableTrack extends Track {
  id: number
}

export interface EditableAlbum extends ExportRequest {
  tracks: EditableTrack[]
}

export function albumFromLookup(result: LookupResult, albumTitle: string): EditableAlbum {
  return {
    albumTitle,
    artist: result.show.artist,
    albumArtist: result.show.artist,
    date: result.show.date,
    tracks: renumber(result.tracks.map((t, i) => ({ ...t, id: i + 1 })))
  }
}

/** Why the album can't be exported yet; empty when it can. */
export function albumProblems(album: EditableAlbum): string[] {
  const problems: string[] = []
  if (!album.albumTitle.trim()) problems.push('Set an album title to export this show.')
  if (album.tracks.length === 0) problems.push('Add at least one track.')
  const untitled = album.tracks.filter((t) => !t.title.trim()).map((t) => t.track)
  if (untitled.length > 0) {
    problems.push(
      `Track${untitled.length === 1 ? '' : 's'} ${untitled.join(', ')} ${untitled.length === 1 ? 'has' : 'have'} no title.`
    )
  }
  return problems
}

export function nextTrackId(tracks: EditableTrack[]): number {
  return Math.max(0, ...tracks.map((t) => t.id)) + 1
}
