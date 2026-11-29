// @vitest-environment jsdom
import { act, fireEvent, render, renderHook, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { PlayerBar } from './PlayerBar'
import { playbackError, useTrackPlayer, type TrackPlayer } from './useTrackPlayer'

/** Renders the player bar for a hook, the way AudioExport does. */
function Harness({ onPlayer }: { onPlayer: (p: TrackPlayer) => void }): React.JSX.Element {
  const player = useTrackPlayer()
  onPlayer(player)
  return (
    <PlayerBar
      file={player.file}
      playing={player.playing}
      error={player.error}
      bindAudio={player.bindAudio}
      events={player.events}
      onStop={player.stop}
    />
  )
}

function setup(): { player: () => TrackPlayer; audio: () => HTMLAudioElement } {
  let current!: TrackPlayer
  const { container } = render(<Harness onPlayer={(p) => (current = p)} />)
  return { player: () => current, audio: () => container.querySelector('audio')! }
}

describe('useTrackPlayer', () => {
  it('starts with nothing loaded and the bar hidden', () => {
    const { player } = setup()
    expect(player()).toMatchObject({ file: null, playing: false, error: null })
    expect(screen.getByLabelText('Player')).not.toBeVisible()
  })

  it('plays a file from the picked folder through the private scheme', () => {
    const { player, audio } = setup()
    act(() => player().toggle('01 Loser.flac'))
    expect(audio().getAttribute('src')).toBe('setlist-audio://folder/01%20Loser.flac?v=0')
    expect(player()).toMatchObject({ file: '01 Loser.flac', playing: true })
    expect(screen.getByLabelText('Player')).toHaveTextContent('Playing: 01 Loser.flac')
  })

  it('pauses and resumes the loaded file', () => {
    const { player, audio } = setup()
    act(() => player().toggle('a.flac'))
    act(() => player().toggle('a.flac'))
    expect(audio().paused).toBe(true)
    expect(player().playing).toBe(false)
    expect(screen.getByLabelText('Player')).toHaveTextContent('Loaded: a.flac')
    act(() => player().toggle('a.flac'))
    expect(player().playing).toBe(true)
  })

  it('switches to another file', () => {
    const { player, audio } = setup()
    act(() => player().toggle('a.flac'))
    act(() => player().toggle('b.flac'))
    expect(player().file).toBe('b.flac')
    expect(audio().getAttribute('src')).toContain('/b.flac')
  })

  it('notices when a file ends', () => {
    const { player, audio } = setup()
    act(() => player().toggle('a.flac'))
    fireEvent(audio(), new Event('ended'))
    expect(player().playing).toBe(false)
  })

  it('stops, unloading the file and hiding the bar', async () => {
    const { player, audio } = setup()
    act(() => player().toggle('a.flac'))
    await userEvent.setup().click(screen.getByRole('button', { name: 'Stop' }))
    expect(audio().hasAttribute('src')).toBe(false)
    expect(player()).toMatchObject({ file: null, playing: false })
  })

  it('fetches files afresh after a refresh', () => {
    const { player, audio } = setup()
    act(() => player().refresh())
    act(() => player().toggle('a.flac'))
    expect(audio().getAttribute('src')).toBe('setlist-audio://folder/a.flac?v=1')
  })

  it('explains a file that can’t be played', () => {
    const { player, audio } = setup()
    act(() => player().toggle('a.m4a'))
    Object.defineProperty(audio(), 'error', { configurable: true, value: { code: 4 } })
    fireEvent(audio(), new Event('error'))
    expect(player().playing).toBe(false)
    expect(screen.getByRole('alert')).toHaveTextContent(/can’t be played here/)
  })

  it('ignores the error an element reports after being unloaded', () => {
    const { player, audio } = setup()
    act(() => player().toggle('a.flac'))
    act(() => player().stop())
    fireEvent(audio(), new Event('error'))
    expect(player().error).toBeNull()
  })

  it('does nothing before the audio element exists', () => {
    const { result } = renderHook(() => useTrackPlayer())
    act(() => result.current.toggle('a.flac'))
    act(() => result.current.stop())
    expect(result.current.file).toBeNull()
  })

  it('ignores a refused play()', async () => {
    const { player, audio } = setup()
    const play = vi.spyOn(audio(), 'play').mockRejectedValue(new Error('NotAllowedError'))
    act(() => player().toggle('a.flac'))
    await Promise.resolve()
    expect(play).toHaveBeenCalled()
  })
})

describe('playbackError', () => {
  it('explains unsupported formats', () => {
    expect(playbackError({ code: 4 } as MediaError)).toMatch(/ALAC/)
  })

  it('has a general message for anything else', () => {
    expect(playbackError({ code: 2 } as MediaError)).toBe('Couldn’t play this file.')
    expect(playbackError(null)).toBe('Couldn’t play this file.')
  })
})
