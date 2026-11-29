import type { AudioFileInfo } from '../../../shared/types'
import type { EditableTrack } from '../album'
import { FileDetails } from './FileDetails'
import { titleMismatch } from './pairing'
import { PlayIcon } from './PlayIcon'
import styles from './FileCells.module.css'

/** The file loaded in the player, whether it's playing, and how to play another. */
export interface FilePlayback {
  file: string | null
  playing: boolean
  onToggle: (file: string) => void
}

interface Props {
  /** The file in this row's position, if the folder has that many. */
  file?: AudioFileInfo
  /** The track beside it, if any, to compare titles with. */
  track?: EditableTrack
  playback: FilePlayback
}

/**
 * The two cells on the right of a track row: the folder's file in the same
 * position (with a play button, codec and number) and its current title,
 * flagged when it names a different song from the track beside it.
 *
 * @param props - The component's props.
 * @param props.file - The file in this position, if any.
 * @param props.track - The track beside it, if any.
 * @param props.playback - What's playing, and how to play this file.
 * @returns Two table cells.
 */
export function FileCells({ file, track, playback }: Props): React.JSX.Element {
  if (!file) {
    return (
      <td colSpan={2} className={`${styles.current} muted small`}>
        No file in this position
      </td>
    )
  }
  const isPlaying = playback.file === file.name && playback.playing
  const mismatch = titleMismatch(file, track)
  return (
    <>
      <td className={styles.file}>
        <div className={styles.name}>
          <button
            type="button"
            className={styles.play}
            disabled={!!file.error}
            aria-label={`${isPlaying ? 'Pause' : 'Play'} ${file.name}`}
            aria-pressed={isPlaying}
            onClick={() => playback.onToggle(file.name)}
          >
            <PlayIcon playing={isPlaying} />
          </button>
          <span className="path">{file.name}</span>
        </div>
        <FileDetails file={file} />
      </td>
      <td
        className={`${styles.current} ${mismatch ? styles.mismatch : ''}`}
        title={
          mismatch ? 'This file’s title names a different song from the track beside it' : undefined
        }
      >
        {mismatch && (
          <>
            <span className={styles.flag} aria-hidden="true">
              ⚠{' '}
            </span>
            <span className="visually-hidden">Doesn’t match the track: </span>
          </>
        )}
        {file.title?.trim() ? file.title : <span className="muted">—</span>}
      </td>
    </>
  )
}
