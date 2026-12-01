// Writing the tags (and renaming the files) for the open folder: which fields
// are ticked, what writing them would change, and the write itself. Used by
// the bar at the foot of the page and by the Review & write sheet.

import { useEffect, useMemo, useState } from 'react'
import { DEFAULT_NAME_PATTERN } from '../../../shared/file-names'
import type { TagKey } from '../../../shared/tag-fields'
import type {
  AudioFileInfo,
  AudioFolder,
  AudioRenameResult,
  AudioWriteResult
} from '../../../shared/types'
import type { EditableAlbum } from '../album'
import { cleanError } from '../errors'
import { useStoredState } from '../stored'
import {
  buildRows,
  cellsFor,
  defaultCells,
  differs,
  NO_FILES,
  writeSummary,
  type PairedRow,
  type Row,
  type WriteSummary
} from './pairing'
import { planRenames, type RenamePlan } from './renaming'
import { useFieldSelection, type FieldSelection } from './useFieldSelection'
import type { WriteState } from './WriteBar'

/** What the page needs to tell the writer. */
export interface TagWriterOptions {
  album: EditableAlbum
  /** The chosen folder, or null before one is chosen. */
  folder: AudioFolder | null
  /** What must be fixed before writing; while there are any, writing is blocked. */
  problems: string[]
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

/** The writer's state, and what can be done with it. */
export interface TagWriter {
  files: AudioFileInfo[]
  /** One row per file, in folder order, with the track beside it. */
  rows: Row[]
  /** The rows that will be written. */
  paired: PairedRow[]
  /** Which fields are ticked in which files. */
  selection: FieldSelection
  /** What writing the ticked fields would do. */
  summary: WriteSummary
  /** Every field of every paired file. */
  allCells: { file: string; key: TagKey }[]
  /** Whether a paired file's field would change. */
  changes: (file: string, key: TagKey) => boolean
  renameOn: boolean
  setRenameOn: (on: boolean) => void
  pattern: string
  setPattern: (pattern: string) => void
  plan: RenamePlan
  /** Files that will be renamed (0 while renaming is off or blocked). */
  renameCount: number
  /** Renaming is on but its pattern can't be used. */
  renameBlocked: boolean
  state: WriteState
  writing: boolean
  /** Whether Write can be clicked. */
  canWrite: boolean
  /** True while asking whether to write despite a track-count mismatch. */
  confirming: boolean
  /** Writes, first asking if the numbers of tracks and files differ. */
  requestWrite: () => void
  /** Answers the track-count question. */
  confirmWrite: (go: boolean) => void
  /** A file's result from the last write, if it was written. */
  resultFor: (file: string) => AudioWriteResult | undefined
}

/**
 * Keeps track of what will be written to the folder's files, and writes it.
 *
 * @param options - The album, folder and what to tell the page.
 * @returns The writer.
 */
export function useTagWriter({
  album,
  folder,
  problems,
  onStopPlayback,
  onRefreshPlayback,
  onRescan,
  onWritingChange,
  onWritten
}: TagWriterOptions): TagWriter {
  const [state, setState] = useState<WriteState>({ kind: 'idle' })
  const [confirming, setConfirming] = useState(false)
  const files = folder?.files ?? NO_FILES
  const rows = useMemo(() => buildRows(files, album), [files, album])
  const paired = rows.filter((r): r is PairedRow => r.newTags !== undefined)
  // Every field of every file starts ticked, except albums, dates and genres already set.
  const selection = useFieldSelection(defaultCells(files))
  const [renameOn, setRenameOn] = useStoredState<boolean>('setscribe.rename', false)
  const [pattern, setPattern] = useStoredState<string>(
    'setscribe.renamePattern',
    DEFAULT_NAME_PATTERN
  )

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
  const plan = planRenames(pattern, paired, files)
  const renameBlocked = renameOn && plan.problem !== undefined
  const renameCount = renameOn && !renameBlocked ? plan.renames.length : 0

  /**
   * Writes the ticked fields, showing progress and each file's result, then
   * renames the files if asked (except any whose tags failed to write), then
   * reads the folder again so the table shows the new current values.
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

  return {
    files,
    rows,
    paired,
    selection,
    summary,
    allCells,
    changes: (file, key) => {
      const row = byFile.get(file)
      return row !== undefined && differs(row, key)
    },
    renameOn,
    setRenameOn,
    pattern,
    setPattern,
    plan,
    renameCount,
    renameBlocked,
    state,
    writing,
    canWrite:
      problems.length === 0 &&
      (summary.files.length > 0 || renameCount > 0) &&
      !writing &&
      !renameBlocked,
    confirming,
    requestWrite() {
      if (files.length !== album.tracks.length) setConfirming(true)
      else void write()
    },
    confirmWrite(go) {
      setConfirming(false)
      if (go) void write()
    },
    resultFor: (file) =>
      state.kind === 'done' ? state.results.find((r) => r.file === file) : undefined
  }
}
