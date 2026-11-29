// @vitest-environment jsdom
import { act, fireEvent, render, renderHook, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { PlayerBar } from './PlayerBar'
import { playbackError, useTrackPlayer, type TrackPlayer } from './useTrackPlayer'

/** Renders the player bar for a hook, the way AudioExport does. */
const FILES = ['a.flac', 'b.flac', 'c.flac']

/**
 * Finds the file after another in {@link FILES}.
 *
 * @param name - A file name.
 * @returns The next one, or null after the last.
 */
const nextOf = (name: string): string | null => FILES[FILES.indexOf(name) + 1] ?? null

function Harness({ onPlayer }: { onPlayer: (p: TrackPlayer) => void }): React.JSX.Element {
  const player = useTrackPlayer(nextOf)
  onPlayer(player)
  return (
    <PlayerBar
      file={player.file}
      playing={player.playing}
      error={player.error}
      bindAudio={player.bindAudio}
      events={player.events}
      autoNext={player.autoNext}
      hasNext={player.hasNext}
      onAutoNext={player.setAutoNext}
      onToggle={() => {
        if (player.file) player.toggle(player.file)
      }}
      onSkip={player.skip}
      onNext={player.playNext}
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
    expect(audio().getAttribute('src')).toBe('setsage-audio://folder/01%20Loser.flac?v=0')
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

  it('notices when the last file ends', () => {
    const { player, audio } = setup()
    act(() => player().toggle('c.flac'))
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
    expect(audio().getAttribute('src')).toBe('setsage-audio://folder/a.flac?v=1')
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

describe('useTrackPlayer: moving through the folder', () => {
  it('plays the next file when one ends, until the last', () => {
    const { player, audio } = setup()
    act(() => player().toggle('a.flac'))
    fireEvent.ended(audio())
    expect(player().file).toBe('b.flac')
    expect(audio().getAttribute('src')).toBe('setsage-audio://folder/b.flac?v=0')
    act(() => player().toggle('c.flac'))
    expect(player().hasNext).toBe(false)
    fireEvent.ended(audio())
    expect(player().file).toBe('c.flac')
    expect(player().playing).toBe(false)
  })

  it('stops at the end of a file when playing on is turned off', async () => {
    const user = userEvent.setup()
    const { player, audio } = setup()
    act(() => player().toggle('a.flac'))
    const box = screen.getByRole('checkbox', { name: 'Play next file automatically' })
    expect(box).toBeChecked()
    await user.click(box)
    expect(player().autoNext).toBe(false)
    fireEvent.ended(audio())
    expect(player().file).toBe('a.flac')
  })

  it('plays the next file on request, and can’t after the last', async () => {
    const user = userEvent.setup()
    const { player } = setup()
    act(() => player().toggle('b.flac'))
    await user.click(screen.getByRole('button', { name: 'Next file' }))
    expect(player().file).toBe('c.flac')
    expect(screen.getByRole('button', { name: 'Next file' })).toBeDisabled()
    act(() => player().playNext())
    expect(player().file).toBe('c.flac')
  })

  it('skips ahead 30 seconds, staying within the file', async () => {
    const user = userEvent.setup()
    const { player, audio } = setup()
    act(() => player().toggle('a.flac'))
    Object.defineProperty(audio(), 'duration', { value: 50, configurable: true })
    let time = 5
    Object.defineProperty(audio(), 'currentTime', {
      configurable: true,
      get: () => time,
      set: (t: number) => (time = t)
    })
    await user.click(screen.getByRole('button', { name: 'Skip ahead 30 seconds' }))
    expect(time).toBe(35)
    act(() => player().skip(30))
    expect(time).toBe(50)
    act(() => player().skip(-100))
    expect(time).toBe(0)
  })

  it('skips without a known length, and does nothing with no file loaded', () => {
    const { player, audio } = setup()
    let time = 0
    Object.defineProperty(audio(), 'currentTime', {
      configurable: true,
      get: () => time,
      set: (t: number) => (time = t)
    })
    act(() => player().skip(30))
    expect(time).toBe(0)
    act(() => player().toggle('a.flac'))
    Object.defineProperty(audio(), 'duration', { value: NaN, configurable: true })
    act(() => player().skip(30))
    expect(time).toBe(30)
  })

  it('has nothing next without a way to find one', () => {
    /**
     * Uses the player without a next-file finder.
     *
     * @param props - The component's props.
     * @param props.onPlayer - Receives the player on each render.
     * @returns The player bar.
     */
    function Plain({ onPlayer }: { onPlayer: (p: TrackPlayer) => void }): React.JSX.Element {
      const player = useTrackPlayer()
      onPlayer(player)
      return (
        <PlayerBar
          file={player.file}
          playing={player.playing}
          error={player.error}
          bindAudio={player.bindAudio}
          events={player.events}
          autoNext={player.autoNext}
          hasNext={player.hasNext}
          onAutoNext={player.setAutoNext}
          onToggle={() => {
            if (player.file) player.toggle(player.file)
          }}
          onSkip={player.skip}
          onNext={player.playNext}
          onStop={player.stop}
        />
      )
    }
    let current!: TrackPlayer
    render(<Plain onPlayer={(p) => (current = p)} />)
    act(() => current.toggle('a.flac'))
    expect(current.file).toBe('a.flac')
    expect(current.hasNext).toBe(false)
  })
})
