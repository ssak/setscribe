import styles from './AudioExport.module.css'
import type { TrackPlayer } from './useTrackPlayer'

interface Props {
  file: string | null
  playing: boolean
  error: string | null
  bindAudio: TrackPlayer['bindAudio']
  events: TrackPlayer['events']
  autoNext: boolean
  hasNext: boolean
  onAutoNext: (on: boolean) => void
  onSkip: (seconds: number) => void
  onNext: () => void
  onStop: () => void
}

/**
 * The shared player: what's loaded, the browser's own controls (play, seek,
 * volume, time), buttons to skip 30 seconds, play the next file and stop, and
 * whether to go on to the next file automatically. The <audio> element is
 * always rendered so the play buttons beside each file can use it; the bar is
 * shown once a file is loaded, and stays in view while scrolling.
 *
 * @param props - The component's props.
 * @param props.file - The file loaded, if any.
 * @param props.playing - Whether it's playing.
 * @param props.error - Why it couldn't be played, if it couldn't.
 * @param props.bindAudio - Callback ref for the <audio> element (from {@link useTrackPlayer}).
 * @param props.events - Event handlers for the <audio> element.
 * @param props.autoNext - Whether the next file plays when one ends.
 * @param props.hasNext - Whether there's a file after the loaded one.
 * @param props.onAutoNext - Called to turn playing the next file automatically on or off.
 * @param props.onSkip - Called to jump forward by a number of seconds.
 * @param props.onNext - Called to play the next file.
 * @param props.onStop - Called when Stop is clicked.
 * @returns The player bar.
 */
export function PlayerBar({
  file,
  playing,
  error,
  bindAudio,
  events,
  autoNext,
  hasNext,
  onAutoNext,
  onSkip,
  onNext,
  onStop
}: Props): React.JSX.Element {
  return (
    <div className={styles.player} hidden={!file} aria-label="Player">
      <span className={styles.nowPlaying}>
        {playing ? 'Playing' : 'Loaded'}: <span className="path">{file}</span>
      </span>
      <audio ref={bindAudio} controls preload="metadata" {...events} />
      <div className={styles.playerButtons}>
        <button type="button" aria-label="Skip ahead 30 seconds" onClick={() => onSkip(30)}>
          +30 s
        </button>
        <button type="button" disabled={!hasNext} onClick={onNext}>
          Next file
        </button>
        <button type="button" onClick={onStop}>
          Stop
        </button>
        <label className="checkbox small">
          <input
            type="checkbox"
            checked={autoNext}
            onChange={(e) => onAutoNext(e.target.checked)}
          />
          Play next file automatically
        </label>
      </div>
      {error && (
        <p className="error small" role="alert">
          {error}
        </p>
      )}
    </div>
  )
}
