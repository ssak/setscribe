// Shared setup for the TagEditor tests (src/renderer/src/editor/TagEditor*.test.tsx).

import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { beforeEach, vi, type Mock } from 'vitest'
import type { AudioFileInfo, AudioFolder, LookupResult } from '../../../shared/types'
import type { EditableAlbum } from '../album'
import { nextPlayable } from '../editor/pairing'
import { PlayerBar } from '../player/PlayerBar'
import { useTrackPlayer } from '../player/useTrackPlayer'
import { TagEditor } from '../editor/TagEditor'
import { mockApi } from './api-mock'

export const ALBUM = '1977-05-08 Barton Hall - Ithaca, NY'
export const album: EditableAlbum = {
  albumTitle: ALBUM,
  artist: 'Grateful Dead',
  albumArtist: 'Grateful Dead',
  date: '1977-05-08',
  genre: 'Rock',
  tracks: [
    { id: 1, title: 'Minglewood', track: 1, disc: 1 },
    { id: 2, title: 'Loser', track: 2, disc: 1 },
    { id: 3, title: 'Scarlet Begonias', track: 3, disc: 2 }
  ]
}

export const files: AudioFileInfo[] = [
  {
    name: '01.flac',
    title: 'Wrong title',
    trackNumber: 1,
    numberSource: 'tag',
    tags: {
      TITLE: ['Wrong title'],
      TRACKNUMBER: ['1'],
      ALBUM: ['Old album'],
      ARTIST: ['Grateful Dead'],
      GENRE: ['Rock'],
      COMMENT: ['SBD']
    }
  },
  { name: 'gd77d1t02.flac', trackNumber: 2, discNumber: 1, numberSource: 'filename', tags: {} },
  { name: 'bad.flac', trackNumber: 3, numberSource: 'filename', error: 'Not a FLAC file' },
  { name: 'extra.flac', title: 'Crowd', tags: { TITLE: ['Crowd'] } }
]
export const folder: AudioFolder = { folder: '/music/gd77-05-08', files }

export const setlistShow: LookupResult = {
  show: {
    artist: 'Grateful Dead',
    date: '1977-05-08',
    venue: 'Barton Hall',
    city: 'Ithaca',
    state: 'NY'
  },
  tracks: album.tracks,
  suggestedTitle: ALBUM,
  titleIssues: []
}

export let mock: ReturnType<typeof mockApi>
beforeEach(() => {
  mock = mockApi()
  // Columns and renaming are remembered; each test starts with the defaults.
  localStorage.clear()
  sources.onText.mockReset().mockResolvedValue(undefined)
})

export const sources: {
  onSearch: Mock<() => void>
  onText: Mock<(choose?: boolean) => Promise<string | undefined>>
} = {
  onSearch: vi.fn<() => void>(),
  onText: vi.fn<(choose?: boolean) => Promise<string | undefined>>()
}

export interface HarnessProps {
  album?: EditableAlbum
  folder?: AudioFolder
  result?: LookupResult
  searchHint?: string
  textHint?: string
}

/**
 * Renders the editor the way App does: the album in state, a real player
 * (and its bar), and the folder as last read.
 *
 * @param props - The component's props.
 * @param props.album - The album to start with.
 * @param props.folder - The open folder.
 * @param props.result - The show as opened.
 * @param props.searchHint - What a search would start with.
 * @param props.textHint - The text file that would be selected first.
 * @returns The editor.
 */
export function Harness({
  album: initial = album,
  folder: f = folder,
  result = setlistShow,
  searchHint,
  textHint
}: HarnessProps): React.JSX.Element {
  const [edited, setEdited] = useState(initial)
  const [current, setCurrent] = useState(f)
  const list = current.files
  const player = useTrackPlayer((name) => nextPlayable(list, name))
  return (
    <>
      <PlayerBar player={player} />
      <TagEditor
        result={result}
        album={edited}
        onChange={setEdited}
        folder={current}
        playback={{ file: player.file, playing: player.playing, onToggle: player.toggle }}
        player={player}
        onRescan={async () => {
          const updated = await window.api.audio.rescan()
          if (updated) setCurrent(updated)
        }}
        onWritingChange={onWriting}
        onSearch={sources.onSearch}
        onText={sources.onText}
        searchHint={searchHint}
        textHint={textHint}
      />
    </>
  )
}

/** Told when writing starts and ends. */
export const onWriting: Mock<(writing: boolean) => void> = vi.fn<(writing: boolean) => void>()

/**
 * Renders the editor.
 *
 * @param props - What to render it with.
 * @returns A user-event instance.
 */
export function open(props: HarnessProps = {}): ReturnType<typeof userEvent.setup> {
  render(<Harness {...props} />)
  return userEvent.setup()
}

/** The track list row for track N. */
export const trackRow = (n: number): HTMLElement =>
  screen.getByLabelText(`Title of track ${n}`).closest('tr')!
export const tracks = (): HTMLElement => screen.getByRole('table', { name: 'Tracks' })
export const headers = (): string[] =>
  within(tracks())
    .getAllByRole('columnheader')
    .map((h) => h.textContent!)
export const review = async (user: ReturnType<typeof userEvent.setup>): Promise<HTMLElement> => {
  await user.click(screen.getByRole('button', { name: 'Review & write' }))
  return screen.getByRole('dialog', { name: 'Review & write' })
}
export const writeButton = (): HTMLElement =>
  screen.getByRole('button', { name: /^Write \d+ fields? to/ })

// ---------------------------------------------------------------------------
