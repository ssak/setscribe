import type { AudioFileInfo } from '../../../shared/types'
import { FileDetails } from './FileDetails'
import { PlayIcon } from './PlayIcon'
import styles from './FileSummary.module.css'

/** The file loaded in the player, whether it's playing, and how to play another. */
export interface FilePlayback {
  file: string | null
  playing: boolean
  onToggle: (file: string) => void
}

interface Props {
  file: AudioFileInfo
  playback: FilePlayback
  /** Flags the current title as naming a different song from the track beside it. */
  mismatch?: boolean
}

/**
 * A folder file at a glance: a play button, its name, its current title
 * (flagged when it doesn't match), and its format and number.
 *
 * @param props - The component's props.
 * @param props.file - The file.
 * @param props.playback - What's playing, and how to play this file.
 * @param props.mismatch - Whether its title names a different song from its track.
 * @returns The summary.
 */
export function FileSummary({ file, playback, mismatch = false }: Props): React.JSX.Element {
  const loaded = playback.file === file.name
  const isPlaying = loaded && playback.playing
  return (
    <div className={`${styles.summary} ${loaded ? styles.loaded : ''}`}>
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
      <div className={styles.text}>
        <span className={`path ${styles.name}`}>{file.name}</span>
        <span
          className={`${styles.current} ${mismatch ? styles.mismatch : ''}`}
          title={
            mismatch
              ? 'This file’s title names a different song from the track beside it'
              : undefined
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
        </span>
        <FileDetails file={file} />
      </div>
    </div>
  )
}
