import { useEffect, useMemo, useState } from 'react'
import { DEFAULT_NAME_PATTERN } from '../../shared/file-names'
import { renumber } from '../../shared/tag-fields'
import type { AudioFolder, AudioRenameResult, AudioWriteResult } from '../../shared/types'
import { type EditableAlbum, type EditableTrack } from './album'
import { AlbumEditor } from './AlbumEditor'
import { CompareGrid } from './audio-export/CompareGrid'
import { CountMismatchPrompt } from './audio-export/CountMismatchPrompt'
import type { FilePlayback } from './audio-export/FileSummary'
import { suggestLineUp } from './audio-export/lineup'
import { LineUpBar } from './audio-export/LineUpBar'
import { PairingNotes } from './audio-export/PairingNotes'
import {
  buildRows,
  cellsFor,
  defaultCells,
  differs,
  writeSummary,
  type PairedRow
} from './audio-export/pairing'
import { RenameOptions } from './audio-export/RenameOptions'
import { planRenames } from './audio-export/renaming'
import { SelectionBar } from './audio-export/SelectionBar'
import { useFieldSelection } from './audio-export/useFieldSelection'
import { WriteBar, type WriteState } from './audio-export/WriteBar'
import { cleanError } from './errors'
import { HelpTip } from './HelpTip'
import { ProblemsNote } from './ProblemsNote'
import { useStoredState } from './stored'
import styles from './AudioExport.module.css'

const NO_FILES: AudioFolder['files'] = []

interface Props {
  /** The (edited) album to write. */
  album: EditableAlbum
  /** Called with the album as it's edited. */
  onChange: (album: EditableAlbum) => void
  /** What must be fixed before writing; while there are any, writing is disabled. */
  problems: string[]
  /**
   * The chosen folder, or null before one is chosen. Give the panel a new
   * `key` when another folder is opened, so it starts fresh (every field ticked).
   */
  folder: AudioFolder | null
  /** What's playing, and how to play a file. */
  playback: FilePlayback
  /** Stops and unloads the player (a file can't be replaced while it's open). */
  onStopPlayback: () => void
  /** Makes the player fetch files afresh (after tags are written). */
  onRefreshPlayback: () => void
  /** Reads the folder again after writing. */
  onRescan: () => Promise<void>
  /** Told when writing starts and ends, so the folder can't be changed meanwhile. */
  onWritingChange: (writing: boolean) => void
  /** Told when a write (and any renaming) has finished with every file done. */
  onWritten?: () => void
}

/**
 * Writes the album into the chosen folder's audio files: the folder's files
 * are shown on the left of the tracks that will be written to them (track N
 * goes into file N), then each file's existing tags are compared with the new
 * values field by field; tick the fields to write, then write them.
 *
 * @param props - The component's props.
 * @param props.album - The (edited) album to write.
 * @param props.onChange - Called with the album as it's edited.
 * @param props.problems - What must be fixed before writing.
 * @param props.folder - The chosen folder, if any.
 * @param props.playback - What's playing, and how to play a file.
 * @param props.onStopPlayback - Stops the player.
 * @param props.onRefreshPlayback - Makes the player fetch files afresh.
 * @param props.onRescan - Reads the folder again.
 * @param props.onWritingChange - Told when writing starts and ends.
 * @param props.onWritten - Told when every file was written (and renamed).
 * @returns The audio export panel, including the album editor.
 */
export function AudioExport({
  album,
  onChange,
  problems,
  folder,
  playback,
  onStopPlayback,
  onRefreshPlayback,
  onRescan,
  onWritingChange,
  onWritten
}: Props): React.JSX.Element {
  const [state, setState] = useState<WriteState>({ kind: 'idle' })
  /** Open while asking whether to write despite a track-count mismatch. */
  const [confirming, setConfirming] = useState(false)
  const files = folder?.files ?? NO_FILES
  const rows = useMemo(() => buildRows(files, album), [files, album])
  const paired = rows.filter((r): r is PairedRow => r.newTags !== undefined)
  // Every field of every file starts ticked, except albums and dates already set.
  const selection = useFieldSelection(defaultCells(files))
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

  const byFile = new Map(paired.map((r) => [r.file.name, r]))
  const allCells = cellsFor([...byFile.keys()])
  const summary = writeSummary(paired, selection.isSelected)
  const writing = state.kind === 'writing' || state.kind === 'renaming'
  const [renameOn, setRenameOn] = useStoredState<boolean>('setscribe.rename', false)
  const [pattern, setPattern] = useStoredState<string>(
    'setscribe.renamePattern',
    DEFAULT_NAME_PATTERN
  )
  const plan = planRenames(pattern, paired, files)
  const renameBlocked = renameOn && plan.problem !== undefined
  const renameCount = renameOn && !renameBlocked ? plan.renames.length : 0

  /**
   * Writes the ticked fields, showing progress and each file's result, then
   * renames the files if asked (except any whose tags failed to write), then
   * reads the folder again so the grid shows the new current values.
   *
   * @returns Resolves when writing (and the re-read) is done or has failed.
   */
  async function write(): Promise<void> {
    if (!folder) return
    // Release the file being played: Windows can't replace a file that's open.
    onStopPlayback()
    onWritingChange(true)
    try {
      let results: AudioWriteResult[] = []
      if (summary.files.length > 0) {
        setState({ kind: 'writing', done: 0, total: summary.files.length })
        results = await window.api.audio.write({ folder: folder.folder, files: summary.files })
      }
      let renames: AudioRenameResult[] | undefined
      const failed = new Set(results.filter((r) => !r.ok).map((r) => r.file))
      const toRename = renameCount > 0 ? plan.renames.filter((r) => !failed.has(r.from)) : []
      if (toRename.length > 0) {
        setState({ kind: 'renaming' })
        renames = await window.api.audio.rename({ folder: folder.folder, files: toRename })
      }
      setState({ kind: 'done', results, renames })
      if ([...results, ...(renames ?? [])].every((r) => r.ok)) onWritten?.()
      onRefreshPlayback()
      // A renamed file is new to the selection, so it gets the default ticks.
      await onRescan()
    } catch (err) {
      setState({ kind: 'error', message: cleanError(err) })
    } finally {
      onWritingChange(false)
    }
  }

  /**
   * Starts a write, first asking for confirmation if the setlist and the
   * folder have different numbers of tracks.
   */
  function requestWrite(): void {
    if (files.length !== album.tracks.length) setConfirming(true)
    else void write()
  }

  /**
   * Finds a file's result from the last write.
   *
   * @param file - File name.
   * @returns Its result, or undefined if it wasn't written.
   */
  const resultFor = (file: string): AudioWriteResult | undefined =>
    state.kind === 'done' ? state.results.find((r) => r.file === file) : undefined

  const hasFiles = files.length > 0

  return (
    <>
      {!folder && (
        <p className="hint">
          Choose the show’s folder in the Folder panel to write tags into its files.
        </p>
      )}
      {hasFiles && (
        <PairingNotes
          files={files}
          tracks={album.tracks}
          action={
            <LineUpBar
              suggestion={suggestion}
              canUndo={canUndo}
              disabled={writing}
              onLineUp={applyLineUp}
              onUndo={undoLineUp}
            />
          }
        />
      )}

      <AlbumEditor
        album={album}
        onChange={onChange}
        side={hasFiles ? { files, playback } : undefined}
      />
      <ProblemsNote problems={problems} />

      {hasFiles && (
        // Writing stays disabled (not unmounted) while there are problems.
        <fieldset className="plain" disabled={blocked}>
          <details className={styles.review}>
            <summary>
              <span className={styles.reviewTitle}>
                Review changes
                <HelpTip topic="writing" />
              </span>
              <span className="muted small">
                Each file’s current and new values, and which fields to write
              </span>
            </summary>
            <p className="hint">
              Each cell shows the new value with the file’s current value under it. Tick the fields
              to write; tags not listed here (and cover art) are kept. FLAC, MP3, AAC and M4A (AAC
              or ALAC) files are supported; each file’s format is detected from its contents.
            </p>
            <SelectionBar
              total={allCells.length}
              selected={selection.count(allCells)}
              disabled={writing}
              onSelectAll={(on) => selection.set(allCells, on)}
              onSelectChanged={() =>
                selection.only(allCells.filter(({ file, key }) => differs(byFile.get(file)!, key)))
              }
            />
            <CompareGrid
              rows={rows}
              paired={paired}
              selection={selection}
              writing={writing}
              resultFor={resultFor}
            />
          </details>
          <RenameOptions
            on={renameOn}
            onToggle={setRenameOn}
            pattern={pattern}
            onPattern={setPattern}
            plan={plan}
            disabled={writing}
          />
          <div className={styles.writeDock}>
            <WriteBar
              state={state}
              fieldCount={summary.fieldCount}
              fileCount={summary.files.length}
              changedCount={summary.changedCount}
              renameCount={renameCount}
              canWrite={(summary.files.length > 0 || renameCount > 0) && !writing && !renameBlocked}
              onWrite={requestWrite}
            />
          </div>
        </fieldset>
      )}

      {confirming && (
        <CountMismatchPrompt
          trackCount={album.tracks.length}
          fileCount={files.length}
          onConfirm={() => {
            setConfirming(false)
            void write()
          }}
          onCancel={() => setConfirming(false)}
        />
      )}
    </>
  )
}
