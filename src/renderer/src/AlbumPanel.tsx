import type { AudioFolder, LookupResult } from '../../shared/types'
import { albumProblems, describeTrackCount, type EditableAlbum } from './album'
import { AlbumEditor } from './AlbumEditor'
import { AudioExport } from './AudioExport'
import type { FilePlayback } from './audio-export/FileSummary'
import type { TrackPlayer } from './audio-export/useTrackPlayer'
import { ProblemsNote } from './ProblemsNote'
import { ShowHero } from './ShowHero'
import { TextExport } from './TextExport'
import styles from './App.module.css'

/** How the album is exported: written into the audio files, or as an Mp3tag text file. */
export type ExportMode = 'text' | 'audio'

interface Props {
  result: LookupResult
  album: EditableAlbum
  onChange: (album: EditableAlbum) => void
  mode: ExportMode
  onMode: (mode: ExportMode) => void
  /** The chosen folder, if any. */
  folder: AudioFolder | null
  /** Changes when the audio panel should start fresh (a new show or folder). */
  resetKey: string
  player: TrackPlayer
  playback: FilePlayback
  onRescan: () => Promise<void>
  onWritingChange: (writing: boolean) => void
  /** Goes back to the search, keeping the show open. */
  onChangeShow: () => void
}

/**
 * The open show: its ticket heading, the choice of export, and the export
 * itself (the line-up and writing for audio files, or the editor and text
 * for Mp3tag). Exports stay disabled while the album has problems.
 *
 * @param props - The component's props.
 * @param props.result - The show as setlist.fm described it.
 * @param props.album - The show as edited.
 * @param props.onChange - Called with the album as it's edited.
 * @param props.mode - The export chosen.
 * @param props.onMode - Called with the export the user chooses.
 * @param props.folder - The chosen folder, if any.
 * @param props.resetKey - Starts the audio panel fresh when it changes.
 * @param props.player - The player (stopped before writing, refreshed after).
 * @param props.playback - What's playing, and how to play a file.
 * @param props.onRescan - Reads the folder again after writing.
 * @param props.onWritingChange - Told when writing starts and ends.
 * @param props.onChangeShow - Called when "Change show" is clicked.
 * @returns The panel.
 */
export function AlbumPanel({
  result,
  album,
  onChange,
  mode,
  onMode,
  folder,
  resetKey,
  player,
  playback,
  onRescan,
  onWritingChange,
  onChangeShow
}: Props): React.JSX.Element {
  const problems = albumProblems(album)
  return (
    <>
      <ShowHero
        show={result.show}
        artist={album.artist}
        date={album.date}
        title={album.albumTitle}
        trackCount={describeTrackCount(album.tracks)}
        onChangeShow={onChangeShow}
      />

      <div className={styles.tabs} role="radiogroup" aria-label="Export as">
        <label className={mode === 'audio' ? styles.selected : ''}>
          <input
            type="radio"
            name="mode"
            checked={mode === 'audio'}
            onChange={() => onMode('audio')}
          />
          Write to audio files
        </label>
        <label className={mode === 'text' ? styles.selected : ''}>
          <input
            type="radio"
            name="mode"
            checked={mode === 'text'}
            onChange={() => onMode('text')}
          />
          Text file for Mp3tag
        </label>
      </div>
      {mode === 'text' ? (
        <>
          <AlbumEditor album={album} onChange={onChange} />
          <ProblemsNote problems={problems} />
          <fieldset className="plain" disabled={problems.length > 0}>
            <TextExport request={album} />
          </fieldset>
        </>
      ) : (
        // A new show or folder starts the panel fresh; writing stays
        // disabled (not unmounted) while there are problems.
        <AudioExport
          key={resetKey}
          album={album}
          onChange={onChange}
          problems={problems}
          folder={folder}
          playback={playback}
          onStopPlayback={player.stop}
          onRefreshPlayback={player.refresh}
          onRescan={onRescan}
          onWritingChange={onWritingChange}
        />
      )}
    </>
  )
}
