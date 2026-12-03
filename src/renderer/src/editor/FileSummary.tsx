// A folder file in the tag table: play button, name, current title and details.

import type { AudioFileInfo } from '../../../shared/types'
import { PlayIcon } from '../icons'
import { FileDetails } from './FileDetails'
import styles from './FileSummary.module.css'

/** The file loaded in the player, whether it's playing, and how to play another. */
export interface FilePlayback {
  /** The file loaded in the player, if any. */
  file: string | null
  /** Whether that file is playing. */
  playing: boolean
  /** Plays a file, or pauses it if it's the one playing. */
  onToggle: (file: string) => void
}

interface Props {
  /** The folder file. */
  file: AudioFileInfo
  /** What's playing, and how to play this file. */
  playback: FilePlayback
}

/**
 * A folder file at a glance: a play button, its name, its current title, and
 * its format and number.
 *
 * @param props - The component's props.
 * @param props.file - The file.
 * @param props.playback - What's playing, and how to play this file.
 * @returns The summary.
 */
export function FileSummary({ file, playback }: Props): React.JSX.Element {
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
        <span className={styles.current}>
          {file.title?.trim() ? file.title : <span className="muted">—</span>}
        </span>
        <FileDetails file={file} />
      </div>
    </div>
  )
}
