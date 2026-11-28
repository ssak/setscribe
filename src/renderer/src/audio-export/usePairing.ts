import { useMemo, useState } from 'react'
import { duplicateAssignments } from '../../../shared/audio-match'
import type { Assignment, AudioFileInfo } from '../../../shared/types'
import type { EditableAlbum, EditableTrack } from '../album'
import { autoPair, buildRows, type AutoPairing, type PairedRow, type Row } from './pairing'

export interface Pairing {
  rows: Row[]
  paired: PairedRow[]
  /** Track ids given to more than one file. */
  dupes: Set<number>
  /** Tracks no file is paired with. */
  unmatchedSongs: EditableTrack[]
  trackById: Map<number, EditableTrack>
  /** The automatic pairing for the current files and tracks. */
  auto: AutoPairing
  /**
   * Pairs a file with a song, or with nothing.
   *
   * @param file - File name.
   * @param trackId - The track's id, or null for "don't tag".
   */
  choose(file: string, trackId: number | null): void
  /**
   * Replaces every pairing with the automatic one.
   *
   * @param files - The files to pair (defaults to the current folder's).
   */
  reset(files?: AudioFileInfo[]): void
}

/**
 * Keeps track of which file is paired with which song.
 *
 * @param album - The (edited) album.
 * @param files - The folder's files.
 * @returns The rows, problems, the automatic pairing, and ways to change the pairing.
 */
export function usePairing(album: EditableAlbum, files: AudioFileInfo[]): Pairing {
  const [assignment, setAssignment] = useState<Assignment>({})
  const auto = useMemo(() => autoPair(files, album.tracks), [files, album.tracks])
  const rows = useMemo(() => buildRows(files, assignment, album), [files, assignment, album])
  const paired = rows.filter((r): r is PairedRow => r.newTags !== undefined)
  const pairedIds = new Set(paired.map((r) => r.track.id))
  return {
    rows,
    paired,
    dupes: duplicateAssignments(
      Object.fromEntries(rows.map((r) => [r.file.name, r.track?.id ?? null]))
    ),
    unmatchedSongs: album.tracks.filter((t) => !pairedIds.has(t.id)),
    trackById: new Map(album.tracks.map((t) => [t.id, t])),
    auto,
    /**
     * Pairs a file with a song, or with nothing.
     *
     * @param file - File name.
     * @param trackId - The track's id, or null for "don't tag".
     */
    choose(file, trackId) {
      setAssignment((a) => ({ ...a, [file]: trackId }))
    },
    /**
     * Replaces every pairing with the automatic one.
     *
     * @param newFiles - The files to pair (defaults to the current folder's).
     */
    reset(newFiles) {
      setAssignment(newFiles ? autoPair(newFiles, album.tracks).assignment : auto.assignment)
    }
  }
}
