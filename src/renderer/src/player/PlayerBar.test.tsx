// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { formatTime, PlayerBar } from './PlayerBar'
import type { TrackPlayer } from './useTrackPlayer'

describe('formatTime', () => {
  it('shows minutes and seconds, or hours for long files', () => {
    expect(formatTime(0)).toBe('0:00')
    expect(formatTime(187.9)).toBe('3:07')
    expect(formatTime(3725)).toBe('1:02:05')
  })

  it('shows a placeholder when the time is unknown', () => {
    expect(formatTime(NaN)).toBe('–:––')
    expect(formatTime(Infinity)).toBe('–:––')
  })
})

/**
 * Renders the bar with a file loaded, driven by a stand-in player.
 *
 * @param playing - Whether it's playing.
 * @returns The stand-in's pause/resume control, and the <audio> element.
 */
function setup(playing: boolean): {
  onToggle: () => void
  audio: HTMLAudioElement
} {
  const player: TrackPlayer = {
    bindAudio: () => undefined,
    file: '01 Loser.flac',
    playing,
    error: null,
    toggle: vi.fn(),
    toggleLoaded: vi.fn(),
    stop: vi.fn(),
    refresh: vi.fn(),
    autoNext: true,
    setAutoNext: vi.fn(),
    playNext: vi.fn(),
    skip: vi.fn(),
    hasNext: true,
    events: { onPlay: vi.fn(), onPause: vi.fn(), onEnded: vi.fn(), onError: vi.fn() }
  }
  const { container } = render(<PlayerBar player={player} />)
  return { onToggle: player.toggleLoaded, audio: container.querySelector('audio')! }
}

describe('PlayerBar', () => {
  it('pauses or resumes with the big button', async () => {
    const { onToggle } = setup(true)
    await userEvent.setup().click(screen.getByRole('button', { name: 'Pause playback' }))
    expect(onToggle).toHaveBeenCalledOnce()
  })

  it('offers to resume when paused', () => {
    setup(false)
    expect(screen.getByRole('button', { name: 'Resume playback' })).toBeInTheDocument()
  })

  it('disables the position slider until the length is known', () => {
    setup(true)
    expect(screen.getByRole('slider', { name: 'Position' })).toBeDisabled()
  })

  it('shows the time and seeks when the slider moves', () => {
    const { audio } = setup(true)
    Object.defineProperty(audio, 'duration', { configurable: true, value: 200 })
    fireEvent.durationChange(audio)
    Object.defineProperty(audio, 'currentTime', { configurable: true, writable: true, value: 65 })
    fireEvent.timeUpdate(audio)
    expect(screen.getByLabelText('Player')).toHaveTextContent('1:05')
    expect(screen.getByLabelText('Player')).toHaveTextContent('3:20')

    const slider = screen.getByRole('slider', { name: 'Position' })
    expect(slider).toBeEnabled()
    fireEvent.change(slider, { target: { value: '120' } })
    expect(audio.currentTime).toBe(120)
    expect(screen.getByLabelText('Player')).toHaveTextContent('2:00')
  })

  it('goes back to the start, with no length, when the file is unloaded', () => {
    const { audio } = setup(true)
    Object.defineProperty(audio, 'duration', { configurable: true, value: 200 })
    fireEvent.durationChange(audio)
    Object.defineProperty(audio, 'currentTime', { configurable: true, writable: true, value: 65 })
    fireEvent.timeUpdate(audio)
    expect(screen.getByLabelText('Player')).toHaveTextContent('1:05')

    fireEvent.emptied(audio)
    expect(screen.getByLabelText('Player')).toHaveTextContent('0:00')
    expect(screen.getByLabelText('Player')).toHaveTextContent('–:––')
    expect(screen.getByRole('slider', { name: 'Position' })).toBeDisabled()
  })
})
