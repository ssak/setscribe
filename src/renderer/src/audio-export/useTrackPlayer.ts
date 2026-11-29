import { useState } from 'react'
import { trackUrl } from '../../../shared/track-url'

export interface TrackPlayer {
  /** Callback ref for the shared <audio> element; render it once (see PlayerBar). */
  bindAudio: (element: HTMLAudioElement | null) => void
  /** The file loaded in the player, if any. */
  file: string | null
  playing: boolean
  error: string | null
  /**
   * Plays a file, or pauses/resumes it if it's the one already loaded.
   *
   * @param file - File name in the picked folder.
   */
  toggle(file: string): void
  /** Stops and unloads the file (e.g. before tags are written, so it isn't held open). */
  stop(): void
  /** Makes the next play fetch files afresh (call after tags are written). */
  refresh(): void
  /** Event handlers to put on the <audio> element. */
  events: {
    onPlay(): void
    onPause(): void
    onEnded(): void
    onError(): void
  }
}

/**
 * Explains why a file couldn't be played.
 *
 * @param error - The media element's error.
 * @returns A message fit to show.
 */
export function playbackError(error: MediaError | null): string {
  if (error?.code === 4) {
    return 'This file’s format can’t be played here (Apple Lossless, ALAC, isn’t supported for playback).'
  }
  return 'Couldn’t play this file.'
}

/**
 * Starts playback, ignoring a refused play() (the element's own error event
 * reports real failures).
 *
 * @param audio - The audio element.
 */
function playQuietly(audio: HTMLAudioElement): void {
  audio.play().catch(() => undefined)
}

/**
 * Plays one file at a time from the picked folder through a single <audio> element.
 *
 * @returns The player's state and controls.
 */
export function useTrackPlayer(): TrackPlayer {
  const [audio, setAudio] = useState<HTMLAudioElement | null>(null)
  const [file, setFile] = useState<string | null>(null)
  const [playing, setPlaying] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [version, setVersion] = useState(0)

  return {
    bindAudio: setAudio,
    file,
    playing,
    error,
    /**
     * Plays a file, or pauses/resumes it if it's the one already loaded.
     *
     * @param name - File name in the picked folder.
     */
    toggle(name) {
      if (!audio) return
      setError(null)
      if (name === file) {
        if (audio.paused) playQuietly(audio)
        else audio.pause()
        return
      }
      setFile(name)
      audio.setAttribute('src', trackUrl(name, version))
      playQuietly(audio)
    },
    /**
     * Stops and unloads the file, so it isn't held open (e.g. before tags are written).
     */
    stop() {
      if (audio) {
        audio.pause()
        audio.removeAttribute('src')
        audio.load()
      }
      setFile(null)
      setPlaying(false)
    },
    /**
     * Makes the next play fetch files afresh (after tags are written).
     */
    refresh() {
      setVersion((v) => v + 1)
    },
    events: {
      /**
       * Notes that playback started.
       */
      onPlay: () => {
        setPlaying(true)
      },
      /**
       * Notes that playback paused.
       */
      onPause: () => {
        setPlaying(false)
      },
      /**
       * Notes that the file played to the end.
       */
      onEnded: () => {
        setPlaying(false)
      },
      /**
       * Shows why the file couldn't be played.
       */
      onError: () => {
        // An element with no source (after stop) reports an error too; ignore that.
        if (!audio?.getAttribute('src')) return
        setPlaying(false)
        setError(playbackError(audio.error))
      }
    }
  }
}
