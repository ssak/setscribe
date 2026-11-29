import styles from './AudioExport.module.css'
import type { TrackPlayer } from './useTrackPlayer'

interface Props {
  file: string | null
  playing: boolean
  error: string | null
  bindAudio: TrackPlayer['bindAudio']
  events: TrackPlayer['events']
  onStop: () => void
}

/**
 * The shared player: what's loaded, the browser's own controls (play, seek,
 * volume, time) and a Stop button. The <audio> element is always rendered so
 * the play buttons in the grid can use it; the bar is shown once a file is
 * loaded.
 *
 * @param props - The component's props.
 * @param props.file - The file loaded, if any.
 * @param props.playing - Whether it's playing.
 * @param props.error - Why it couldn't be played, if it couldn't.
 * @param props.bindAudio - Callback ref for the <audio> element (from {@link useTrackPlayer}).
 * @param props.events - Event handlers for the <audio> element.
 * @param props.onStop - Called when Stop is clicked.
 * @returns The player bar.
 */
export function PlayerBar({
  file,
  playing,
  error,
  bindAudio,
  events,
  onStop
}: Props): React.JSX.Element {
  return (
    <div className={styles.player} hidden={!file} aria-label="Player">
      <span className={styles.nowPlaying}>
        {playing ? 'Playing' : 'Loaded'}: <span className="path">{file}</span>
      </span>
      <audio ref={bindAudio} controls preload="metadata" {...events} />
      <button type="button" onClick={onStop}>
        Stop
      </button>
      {error && (
        <p className="error small" role="alert">
          {error}
        </p>
      )}
    </div>
  )
}
