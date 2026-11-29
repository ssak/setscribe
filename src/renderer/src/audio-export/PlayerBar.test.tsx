// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { formatTime, PlayerBar } from './PlayerBar'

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
 * Renders the bar with a file loaded.
 *
 * @param playing - Whether it's playing.
 * @returns The callbacks passed in, and the <audio> element.
 */
function setup(playing: boolean): {
  onToggle: () => void
  audio: HTMLAudioElement
} {
  const onToggle = vi.fn()
  const events = { onPlay: vi.fn(), onPause: vi.fn(), onEnded: vi.fn(), onError: vi.fn() }
  const { container } = render(
    <PlayerBar
      file="01 Loser.flac"
      playing={playing}
      error={null}
      bindAudio={() => undefined}
      events={events}
      autoNext
      hasNext
      onAutoNext={vi.fn()}
      onToggle={onToggle}
      onSkip={vi.fn()}
      onNext={vi.fn()}
      onStop={vi.fn()}
    />
  )
  return { onToggle, audio: container.querySelector('audio')! }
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
})
