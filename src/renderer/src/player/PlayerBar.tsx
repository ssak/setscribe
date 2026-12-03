// The player docked at the bottom of the window, and the <audio> element it drives.

import { useRef, useState } from 'react'
import { NextIcon, PlayIcon, StopIcon } from '../icons'
import styles from './PlayerBar.module.css'
import type { TrackPlayer } from './useTrackPlayer'

interface Props {
  /** The player (from {@link useTrackPlayer}). */
  player: TrackPlayer
}

/**
 * Formats a time in seconds as m:ss (or h:mm:ss for long files).
 *
 * @param seconds - The time; not finite (unknown) shows as "–:––".
 * @returns The time, e.g. "3:07".
 */
export function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '–:––'
  const wholeSeconds = Math.floor(seconds)
  const hours = Math.floor(wholeSeconds / 3600)
  const minutes = Math.floor((wholeSeconds % 3600) / 60)
  const secondsText = String(wholeSeconds % 60).padStart(2, '0')
  return hours > 0
    ? `${hours}:${String(minutes).padStart(2, '0')}:${secondsText}`
    : `${minutes}:${secondsText}`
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
 * @param props.player - The player: what's loaded and its controls.
 * @returns The player bar.
 */
export function PlayerBar({ player }: Props): React.JSX.Element {
  const { file, playing, error, bindAudio, events, autoNext, hasNext } = player
  const audio = useRef<HTMLAudioElement | null>(null)
  const [time, setTime] = useState(0)
  const [duration, setDuration] = useState(NaN)
  const durationKnown = Number.isFinite(duration) && duration > 0
  const progressPercent = durationKnown ? Math.min(100, (time / duration) * 100) : 0

  return (
    <div
      className={`player-dock ${styles.player} ${playing ? styles.live : ''}`}
      hidden={!file}
      aria-label="Player"
    >
      <audio
        ref={(element) => {
          bindAudio(element)
          audio.current = element
        }}
        preload="metadata"
        {...events}
        onTimeUpdate={(event) => setTime(event.currentTarget.currentTime)}
        onDurationChange={(event) => setDuration(event.currentTarget.duration)}
        onEmptied={() => {
          setTime(0)
          setDuration(NaN)
        }}
      />
      <button
        type="button"
        className={styles.playPause}
        aria-label={playing ? 'Pause playback' : 'Resume playback'}
        onClick={player.toggleLoaded}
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
            max={durationKnown ? duration : 0}
            step="any"
            value={durationKnown ? Math.min(time, duration) : 0}
            disabled={!durationKnown}
            style={{ '--progress': `${progressPercent}%` } as React.CSSProperties}
            onChange={(event) => {
              const position = Number(event.target.value)
              if (audio.current) audio.current.currentTime = position
              setTime(position)
            }}
          />
          <span className={styles.time}>{formatTime(durationKnown ? duration : NaN)}</span>
        </div>
      </div>

      <div className={styles.playerButtons}>
        <button
          type="button"
          className={styles.skip}
          aria-label="Skip ahead 30 seconds"
          title="Skip ahead 30 seconds"
          onClick={() => player.skip(30)}
        >
          +30s
        </button>
        <button
          type="button"
          className="icon"
          aria-label="Next file"
          title="Next file"
          disabled={!hasNext}
          onClick={player.playNext}
        >
          <NextIcon />
        </button>
        <button type="button" className="icon" aria-label="Stop" title="Stop" onClick={player.stop}>
          <StopIcon />
        </button>
        <label className="checkbox small">
          <input
            type="checkbox"
            checked={autoNext}
            onChange={(event) => player.setAutoNext(event.target.checked)}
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
