import { useEffect, useMemo, useState } from 'react'
import type { AudioFolder, AudioWriteResult } from '../../shared/types'
import { type EditableAlbum, type EditableTrack } from './album'
import { renumber } from '../../shared/tag-fields'
import { AlbumEditor } from './AlbumEditor'
import { CompareGrid } from './audio-export/CompareGrid'
import { FolderBar } from './audio-export/FolderBar'
import { suggestLineUp } from './audio-export/lineup'
import { LineUpBar } from './audio-export/LineUpBar'
import { PairingNotes } from './audio-export/PairingNotes'
import {
  buildRows,
  cellsFor,
  differs,
  nextPlayable,
  writeSummary,
  type PairedRow
} from './audio-export/pairing'
import { SelectionBar } from './audio-export/SelectionBar'
import { useAudioFolder } from './audio-export/useAudioFolder'
import { useFieldSelection } from './audio-export/useFieldSelection'
import { PlayerBar } from './audio-export/PlayerBar'
import { useTrackPlayer } from './audio-export/useTrackPlayer'
import { WriteBar, type WriteState } from './audio-export/WriteBar'
import { cleanError } from './errors'
import { ProblemsNote } from './ProblemsNote'

const NO_FILES: AudioFolder['files'] = []

interface Props {
  /** The (edited) album to write. */
  album: EditableAlbum
  /** Called with the album as it's edited. */
  onChange: (album: EditableAlbum) => void
  /** What must be fixed before writing; while there are any, writing is disabled. */
  problems: string[]
}

/**
 * Writes the album into audio files: pick a folder, line the tracks up beside
 * the files they'll be written to (track N goes into file N), compare each
 * file's existing tags with the new values field by field, tick the fields to
 * write, then write them.
 *
 * @param props - The component's props.
 * @param props.album - The (edited) album to write.
 * @param props.onChange - Called with the album as it's edited.
 * @param props.problems - What must be fixed before writing.
 * @returns The audio export panel, including the album editor.
 */
export function AudioExport({ album, onChange, problems }: Props): React.JSX.Element {
  const folders = useAudioFolder()
  const { folder } = folders
  const [state, setState] = useState<WriteState>({ kind: 'idle' })
  const files = folder?.files ?? NO_FILES
  const rows = useMemo(() => buildRows(files, album), [files, album])
  const paired = rows.filter((r): r is PairedRow => r.newTags !== undefined)
  const selection = useFieldSelection()
  const player = useTrackPlayer((name) => nextPlayable(files, name))
  const blocked = problems.length > 0
  const suggestion = useMemo(() => suggestLineUp(files, album.tracks), [files, album.tracks])
  /** The tracks before and after the last line-up, while it can be undone. */
  const [lineUp, setLineUp] = useState<{
    before: EditableTrack[]
    after: EditableTrack[]
  } | null>(null)
  // Undo is offered only until the tracks change again.
  const canUndo = lineUp !== null && lineUp.after === album.tracks

  /**
   * Applies the suggested line-up, remembering the tracks so it can be undone.
   */
  function applyLineUp(): void {
    if (!suggestion) return
    const after = renumber(suggestion.tracks)
    setLineUp({ before: album.tracks, after })
    onChange({ ...album, tracks: after })
  }

  /**
   * Puts the tracks back as they were before the last line-up.
   */
  function undoLineUp(): void {
    if (!canUndo) return
    onChange({ ...album, tracks: lineUp.before })
    setLineUp(null)
  }

  useEffect(
    () =>
      window.api.audio.onProgress(({ done, total }) =>
        setState((s) => (s.kind === 'writing' ? { kind: 'writing', done, total } : s))
      ),
    []
  )

  /**
   * Opens a folder (from the picker or the recent menu) and selects every
   * field of its files. Nothing happens if the picker is cancelled; errors
   * are shown.
   *
   * @param get - Fetches the folder, or null if the user cancelled.
   * @returns Resolves when the folder is open (or the picker was cancelled).
   */
  async function load(get: () => Promise<AudioFolder | null>): Promise<void> {
    try {
      const opened = await folders.open(get)
      if (!opened) return
      player.stop()
      selection.only(cellsFor(opened.files.map((f) => f.name)))
      setState({ kind: 'idle' })
    } catch (err) {
      setState({ kind: 'error', message: cleanError(err) })
    }
  }

  const byFile = new Map(paired.map((r) => [r.file.name, r]))
  const allCells = cellsFor([...byFile.keys()])
  const summary = writeSummary(paired, selection.isSelected)
  const writing = state.kind === 'writing'

  /**
   * Writes the ticked fields, showing progress and each file's result, then
   * reads the folder again so the grid shows the new current values.
   *
   * @returns Resolves when writing (and the re-read) is done or has failed.
   */
  async function write(): Promise<void> {
    if (!folder) return
    // Release the file being played: Windows can't replace a file that's open.
    player.stop()
    setState({ kind: 'writing', done: 0, total: summary.files.length })
    try {
      const results = await window.api.audio.write({ folder: folder.folder, files: summary.files })
      setState({ kind: 'done', results })
      player.refresh()
      // File names don't change, so the selection stays valid.
      await folders.rescan()
    } catch (err) {
      setState({ kind: 'error', message: cleanError(err) })
    }
  }

  /**
   * Finds a file's result from the last write.
   *
   * @param file - File name.
   * @returns Its result, or undefined if it wasn't written.
   */
  const resultFor = (file: string): AudioWriteResult | undefined =>
    state.kind === 'done' ? state.results.find((r) => r.file === file) : undefined

  const hasFiles = folder !== null && files.length > 0

  return (
    <>
      <FolderBar
        folder={folder}
        recent={folders.recent}
        disabled={writing || blocked}
        onChoose={() => void load(() => window.api.audio.pickFolder())}
        onOpenRecent={(f) => void load(() => window.api.audio.openRecent(f))}
      />
      {folder && files.length === 0 && (
        <p className="error">There are no audio files (FLAC, MP3, AAC, M4A) in that folder.</p>
      )}
      {state.kind === 'error' && !hasFiles && <p className="error">{state.message}</p>}
      {hasFiles && <PairingNotes files={files} tracks={album.tracks} />}
      {hasFiles && (
        <LineUpBar
          suggestion={suggestion}
          canUndo={canUndo}
          disabled={writing}
          onLineUp={applyLineUp}
          onUndo={undoLineUp}
        />
      )}

      <AlbumEditor
        album={album}
        onChange={onChange}
        side={
          hasFiles
            ? {
                files,
                playback: { file: player.file, playing: player.playing, onToggle: player.toggle }
              }
            : undefined
        }
      />
      <ProblemsNote problems={problems} />

      {hasFiles && (
        <>
          <PlayerBar
            file={player.file}
            playing={player.playing}
            error={player.error}
            bindAudio={player.bindAudio}
            events={player.events}
            autoNext={player.autoNext}
            hasNext={player.hasNext}
            onAutoNext={player.setAutoNext}
            onSkip={player.skip}
            onNext={player.playNext}
            onStop={player.stop}
          />
          <p className="hint">
            Each cell shows the new value with the file’s current value under it. Tick the fields to
            write; tags not listed here (and cover art) are kept. FLAC, MP3, AAC and M4A (AAC or
            ALAC) files are supported; each file’s format is detected from its contents.
          </p>
          <fieldset className="plain" disabled={blocked}>
            <SelectionBar
              total={allCells.length}
              selected={selection.count(allCells)}
              disabled={writing}
              onSelectAll={(on) => selection.set(allCells, on)}
              onSelectChanged={() =>
                selection.only(allCells.filter(({ file, key }) => differs(byFile.get(file)!, key)))
              }
            />
            <WriteBar
              state={state}
              fieldCount={summary.fieldCount}
              fileCount={summary.files.length}
              changedCount={summary.changedCount}
              canWrite={summary.files.length > 0 && !writing}
              onWrite={() => void write()}
            />
            <CompareGrid
              rows={rows}
              paired={paired}
              selection={selection}
              writing={writing}
              resultFor={resultFor}
            />
          </fieldset>
        </>
      )}
    </>
  )
}
