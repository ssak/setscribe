// The Line up by titles offer for the open folder, and its undo.

import { useMemo, useState } from 'react'
import { renumber } from '../../../shared/tag-fields'
import type { AudioFileInfo } from '../../../shared/types'
import type { EditableAlbum, EditableTrack } from '../album'
import { suggestLineUp, type LineUp } from './lineup'

/** The line-up offer and its undo. */
export interface LineUpOffer {
  /** How the files' titles line up with the setlist, if they do. */
  suggestion: LineUp | null
  /** Whether the last line-up can still be undone. */
  canUndo: boolean
  /** Applies the suggestion, remembering the tracks so it can be undone. */
  apply: () => void
  /** Puts the tracks back as they were before the last line-up. */
  undo: () => void
}

/**
 * "Line up by titles" and its undo. Undo is offered only until the tracks
 * change again.
 *
 * @param files - The folder's files, in folder order.
 * @param album - The (edited) album.
 * @param onChange - Called with the album as the tracks change.
 * @returns The suggestion, whether it can be undone, and ways to apply and undo it.
 */
export function useLineUp(
  files: AudioFileInfo[],
  album: EditableAlbum,
  onChange: (album: EditableAlbum) => void
): LineUpOffer {
  const suggestion = useMemo(() => suggestLineUp(files, album.tracks), [files, album.tracks])
  /** The tracks before and after the last line-up, while it can be undone. */
  const [lastLineUp, setLastLineUp] = useState<{
    before: EditableTrack[]
    after: EditableTrack[]
  } | null>(null)
  // Once the tracks change after a line-up, it can no longer be undone.
  const canUndo = lastLineUp !== null && lastLineUp.after === album.tracks

  return {
    suggestion,
    canUndo,
    apply() {
      if (!suggestion) return
      const after = renumber(suggestion.tracks)
      setLastLineUp({ before: album.tracks, after })
      onChange({ ...album, tracks: after })
    },
    undo() {
      if (!canUndo) return
      onChange({ ...album, tracks: lastLineUp.before })
      setLastLineUp(null)
    }
  }
}
