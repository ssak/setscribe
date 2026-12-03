// The shared player's state and controls: one file at a time from the open folder.

import { useState } from 'react'
import { trackUrl } from '../../../shared/track-url'

/** The shared player: what's loaded, and its controls. */
export interface TrackPlayer {
  /** Callback ref for the shared <audio> element; render it once (see PlayerBar). */
  bindAudio: (element: HTMLAudioElement | null) => void
  /** The file loaded in the player, if any. */
  file: string | null
  /** Whether the loaded file is playing (not paused). */
  playing: boolean
  /** Why the loaded file couldn't be played, or null. */
  error: string | null
  /**
   * Plays a file, or pauses/resumes it if it's the one already loaded.
   *
   * @param file - File name in the picked folder.
   */
  toggle(file: string): void
  /** Pauses or resumes the loaded file (nothing if none is loaded). */
  toggleLoaded(): void
  /** Stops and unloads the file (e.g. before tags are written, so it isn't held open). */
  stop(): void
  /** Makes the next play fetch files afresh (call after tags are written). */
  refresh(): void
  /** Whether the next file starts when one ends. */
  autoNext: boolean
  /**
   * Turns playing the next file automatically on or off.
   *
   * @param on - True to play the next file when one ends.
   */
  setAutoNext(on: boolean): void
  /** Plays the file after the loaded one, if there is one. */
  playNext(): void
  /**
   * Jumps forward (or back) in the loaded file.
   *
   * @param seconds - How far to jump; negative jumps back.
   */
  skip(seconds: number): void
  /** Whether there's a file after the loaded one. */
  hasNext: boolean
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
 * Moves the playback position, staying within the file.
 *
 * @param audio - The audio element.
 * @param seconds - How far to move; negative moves back.
 */
function seekBy(audio: HTMLAudioElement, seconds: number): void {
  const end = Number.isFinite(audio.duration) ? audio.duration : Infinity
  audio.currentTime = Math.min(end, Math.max(0, audio.currentTime + seconds))
}

/**
 * Plays one file at a time from the picked folder through a single <audio>
 * element, optionally going on to the next file when one ends.
 *
 * @param next - Finds the file to play after another (null at the end).
 * @returns The player's state and controls.
 */
export function useTrackPlayer(next: (file: string) => string | null = () => null): TrackPlayer {
  const [audio, setAudio] = useState<HTMLAudioElement | null>(null)
  const [file, setFile] = useState<string | null>(null)
  const [playing, setPlaying] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // Bumped after tags are written, so the next play fetches the file again.
  const [version, setVersion] = useState(0)
  const [autoNext, setAutoNext] = useState(true)
  const nextFile = file ? next(file) : null

  /**
   * Loads a file and starts playing it.
   *
   * @param name - File name in the picked folder.
   */
  function load(name: string): void {
    if (!audio) return
    setError(null)
    setFile(name)
    audio.setAttribute('src', trackUrl(name, version))
    playQuietly(audio)
  }

  /**
   * Pauses the loaded file if it's playing, otherwise resumes it.
   */
  function pauseOrResume(): void {
    if (!audio) return
    setError(null)
    if (audio.paused) playQuietly(audio)
    else audio.pause()
  }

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
      if (name !== file) {
        load(name)
        return
      }
      pauseOrResume()
    },
    /**
     * Pauses or resumes the loaded file.
     */
    toggleLoaded() {
      if (file) pauseOrResume()
    },
    autoNext,
    setAutoNext,
    hasNext: nextFile !== null,
    /**
     * Plays the file after the loaded one, if there is one.
     */
    playNext() {
      if (nextFile) load(nextFile)
    },
    /**
     * Jumps forward or back in the loaded file.
     *
     * @param seconds - How far to jump; negative jumps back.
     */
    skip(seconds) {
      if (audio && file) seekBy(audio, seconds)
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
      setVersion((previous) => previous + 1)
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
       * Notes that the file played to the end, and starts the next one if
       * that's turned on.
       */
      onEnded: () => {
        setPlaying(false)
        if (autoNext && nextFile) load(nextFile)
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
