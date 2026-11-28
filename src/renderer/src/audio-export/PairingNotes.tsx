import { plural } from '../../../shared/text'
import type { AudioFileInfo } from '../../../shared/types'
import type { EditableTrack } from '../album'
import type { AutoPairing } from './pairing'
import styles from './AudioExport.module.css'

interface Props {
  files: AudioFileInfo[]
  tracks: EditableTrack[]
  auto: AutoPairing
  dupes: Set<number>
  unmatchedSongs: EditableTrack[]
  trackById: Map<number, EditableTrack>
}

const HOW: Record<AutoPairing['source'], string> = {
  titles: ' in order, using the files’ existing titles to place tuning tracks and split songs',
  names:
    ' by track number (using the file names; the files’ track-number tags didn’t line up with the setlist)',
  files: ' by track number'
}

/**
 * What the user should know about the pairing: a track-count mismatch, how
 * the automatic pairing was made, and songs paired twice or not at all.
 *
 * @param props - The component's props.
 * @param props.files - The folder's files.
 * @param props.tracks - The album's tracks.
 * @param props.auto - The automatic pairing.
 * @param props.dupes - Track ids given to more than one file.
 * @param props.unmatchedSongs - Tracks no file is paired with.
 * @param props.trackById - Tracks by id, for naming duplicates.
 * @returns The notes.
 */
export function PairingNotes({
  files,
  tracks,
  auto,
  dupes,
  unmatchedSongs,
  trackById
}: Props): React.JSX.Element {
  const unreadable = files.filter((f) => f.error).length
  return (
    <>
      {files.length !== tracks.length && (
        <div
          className={`warning ${styles.countMismatch}`}
          role="alert"
          aria-label="Track count mismatch"
        >
          <p>
            <strong>Track count doesn’t match:</strong> the setlist has{' '}
            {plural(tracks.length, 'track')} but the folder has {plural(files.length, 'audio file')}
            {unreadable > 0 && ` (${unreadable} can’t be read)`}.
          </p>
          <p>
            {files.length > tracks.length
              ? 'Add the missing tracks above, or set the extra files to “don’t tag”.'
              : 'Delete the extra tracks above, or check whether files are missing from the folder.'}{' '}
            Check the pairing below before writing.
          </p>
        </div>
      )}

      <p className="hint">
        {auto.count === files.length && auto.count === tracks.length
          ? `All ${plural(auto.count, 'file')} matched${HOW[auto.source]}. Compare the current values before writing.`
          : `${auto.count} of ${plural(files.length, 'file')} matched${HOW[auto.source]}. Choose songs for the rest, or leave them untagged.`}
      </p>

      {(dupes.size > 0 || unmatchedSongs.length > 0) && (
        <div className="warning" role="alert" aria-label="Pairing problems">
          {dupes.size > 0 && (
            <p>
              More than one file is set to the same song (
              {[...dupes].map((id) => `#${trackById.get(id)?.track ?? '?'}`).join(', ')}). Fix that
              before writing.
            </p>
          )}
          {unmatchedSongs.length > 0 && (
            <p>
              {plural(unmatchedSongs.length, 'song')} not paired with any file:{' '}
              {unmatchedSongs.map((t) => `${t.track}. ${t.title || '(untitled)'}`).join(' · ')}
            </p>
          )}
        </div>
      )}
    </>
  )
}
