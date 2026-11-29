import { useRef, useState } from 'react'
import { ForwardIcon, NextIcon, StopIcon } from '../icons'
import styles from './AudioExport.module.css'
import { PlayIcon } from './PlayIcon'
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
  /** Pauses or resumes the loaded file. */
  onToggle: () => void
  onSkip: (seconds: number) => void
  onNext: () => void
  onStop: () => void
}

/**
 * Formats a time in seconds as m:ss (or h:mm:ss for long files).
 *
 * @param seconds - The time; not finite (unknown) shows as "–:––".
 * @returns The time, e.g. "3:07".
 */
export function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '–:––'
  const s = Math.floor(seconds)
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const ss = String(s % 60).padStart(2, '0')
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`
}

/**
 * The shared player, docked at the bottom of the window: what's loaded, a
 * play/pause button, a position slider with the time, buttons to skip 30
 * seconds, play the next file and stop, and whether to go on to the next file
 * automatically. The <audio> element (without its own controls) is always
 * rendered so the play buttons beside each file can use it; the bar is shown
 * once a file is loaded.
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
 * @param props.onToggle - Called to pause or resume.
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
  onToggle,
  onSkip,
  onNext,
  onStop
}: Props): React.JSX.Element {
  const audio = useRef<HTMLAudioElement | null>(null)
  const [time, setTime] = useState(0)
  const [duration, setDuration] = useState(NaN)
  const known = Number.isFinite(duration) && duration > 0
  const progress = known ? Math.min(100, (time / duration) * 100) : 0

  return (
    <div
      className={`player-dock ${styles.player} ${playing ? styles.live : ''}`}
      hidden={!file}
      aria-label="Player"
    >
      <audio
        ref={(el) => {
          bindAudio(el)
          audio.current = el
        }}
        preload="metadata"
        {...events}
        onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)}
        onDurationChange={(e) => setDuration(e.currentTarget.duration)}
        onEmptied={() => {
          setTime(0)
          setDuration(NaN)
        }}
      />
      <button
        type="button"
        className={styles.playPause}
        aria-label={playing ? 'Pause playback' : 'Resume playback'}
        onClick={onToggle}
      >
        <PlayIcon playing={playing} />
      </button>

      <div className={styles.track}>
        <span className={styles.nowPlaying}>
          <span className={styles.state}>
            {playing && (
              <span className={styles.eq} aria-hidden="true">
                <span />
                <span />
                <span />
              </span>
            )}
            {playing ? 'Playing' : 'Loaded'}:
          </span>{' '}
          <span className={styles.fileName}>{file}</span>
        </span>
        <div className={styles.scrub}>
          <span className={styles.time}>{formatTime(time)}</span>
          <input
            type="range"
            aria-label="Position"
            min={0}
            max={known ? duration : 0}
            step="any"
            value={known ? Math.min(time, duration) : 0}
            disabled={!known}
            style={{ '--progress': `${progress}%` } as React.CSSProperties}
            onChange={(e) => {
              const to = Number(e.target.value)
              if (audio.current) audio.current.currentTime = to
              setTime(to)
            }}
          />
          <span className={styles.time}>{formatTime(known ? duration : NaN)}</span>
        </div>
      </div>

      <div className={styles.playerButtons}>
        <button
          type="button"
          className="icon"
          aria-label="Skip ahead 30 seconds"
          title="Skip ahead 30 seconds"
          onClick={() => onSkip(30)}
        >
          <ForwardIcon />
          <span className={styles.skipLabel}>30</span>
        </button>
        <button
          type="button"
          className="icon"
          aria-label="Next file"
          title="Next file"
          disabled={!hasNext}
          onClick={onNext}
        >
          <NextIcon />
        </button>
        <button type="button" className="icon" aria-label="Stop" title="Stop" onClick={onStop}>
          <StopIcon />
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
        <p className={`error small ${styles.playerError}`} role="alert">
          {error}
        </p>
      )}
    </div>
  )
}
