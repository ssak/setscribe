import { useEffect, useState } from 'react'
import { TAG_FIELDS } from '../../shared/tag-fields'
import type { AudioFolder, AudioWriteResult } from '../../shared/types'
import type { EditableAlbum } from './album'
import { CompareGrid } from './audio-export/CompareGrid'
import { FolderBar } from './audio-export/FolderBar'
import { PairingNotes } from './audio-export/PairingNotes'
import { differs, filesToWrite } from './audio-export/pairing'
import { SelectionBar } from './audio-export/SelectionBar'
import type { Cell } from './audio-export/useFieldSelection'
import { useFieldSelection } from './audio-export/useFieldSelection'
import { usePairing } from './audio-export/usePairing'
import { PlayerBar } from './audio-export/PlayerBar'
import { useTrackPlayer } from './audio-export/useTrackPlayer'
import { WriteBar, type WriteState } from './audio-export/WriteBar'
import { cleanError } from './errors'

const NO_FILES: AudioFolder['files'] = []

/**
 * Writes the album into audio files: pick a folder, check how files pair
 * with songs (editable per file), compare each file's existing tags with the
 * new values field by field, tick the fields to write, then write them.
 *
 * @param props - The component's props.
 * @param props.album - The (edited) album to write.
 * @returns The audio export panel.
 */
export function AudioExport({ album }: { album: EditableAlbum }): React.JSX.Element {
  const [folder, setFolder] = useState<AudioFolder | null>(null)
  const [state, setState] = useState<WriteState>({ kind: 'idle' })
  const files = folder?.files ?? NO_FILES
  const pairing = usePairing(album, files)
  const selection = useFieldSelection()
  const player = useTrackPlayer()

  useEffect(
    () =>
      window.api.audio.onProgress(({ done, total }) =>
        setState((s) => (s.kind === 'writing' ? { kind: 'writing', done, total } : s))
      ),
    []
  )

  /**
   * Shows the folder picker, then pairs the chosen folder's files and selects
   * every field. Nothing happens if the user cancels; errors are shown.
   *
   * @returns Resolves when the folder is loaded (or the picker was cancelled).
   */
  async function choose(): Promise<void> {
    try {
      const picked = await window.api.audio.pickFolder()
      if (!picked) return
      player.stop()
      setFolder(picked)
      pairing.reset(picked.files)
      selection.only(
        picked.files.flatMap((f) => TAG_FIELDS.map(({ key }) => ({ file: f.name, key })))
      )
      setState({ kind: 'idle' })
    } catch (err) {
      setState({ kind: 'error', message: cleanError(err) })
    }
  }

  const allCells: Cell[] = pairing.paired.flatMap((r) =>
    TAG_FIELDS.map(({ key }) => ({ file: r.file.name, key }))
  )
  const toWrite = filesToWrite(pairing.paired, selection.isSelected)
  const fieldCount = toWrite.reduce((n, w) => n + Object.keys(w.tags).length, 0)
  const changedCount = pairing.paired.reduce(
    (n, r) =>
      n +
      TAG_FIELDS.filter(({ key }) => selection.isSelected(r.file.name, key) && differs(r, key))
        .length,
    0
  )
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
    setState({ kind: 'writing', done: 0, total: toWrite.length })
    try {
      const results = await window.api.audio.write({ folder: folder.folder, files: toWrite })
      setState({ kind: 'done', results })
      player.refresh()
      // File names don't change, so pairing and selection stay valid.
      const updated = await window.api.audio.rescan()
      if (updated) setFolder(updated)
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

  return (
    <>
      <p className="hint">
        Files are paired with songs in order, using their existing titles where those clearly match
        the setlist and track numbers otherwise. Check the pairing before writing. Each cell shows
        the new value with the file’s current value under it. Tick the fields to write; tags not
        listed here (and cover art) are kept. FLAC, MP3, AAC and M4A (AAC or ALAC) files are
        supported; each file’s format is detected from its contents.
      </p>
      <FolderBar folder={folder} disabled={writing} onChoose={() => void choose()} />

      {folder && files.length === 0 && (
        <p className="error">There are no audio files (FLAC, MP3, AAC, M4A) in that folder.</p>
      )}

      {folder && files.length > 0 && (
        <>
          <PairingNotes
            files={files}
            tracks={album.tracks}
            auto={pairing.auto}
            dupes={pairing.dupes}
            unmatchedSongs={pairing.unmatchedSongs}
            trackById={pairing.trackById}
          />
          <SelectionBar
            total={allCells.length}
            selected={selection.count(allCells)}
            disabled={writing}
            onSelectAll={(on) => selection.set(allCells, on)}
            onSelectChanged={() =>
              selection.only(
                pairing.paired.flatMap((r) =>
                  TAG_FIELDS.filter(({ key }) => differs(r, key)).map(({ key }) => ({
                    file: r.file.name,
                    key
                  }))
                )
              )
            }
            onResetPairing={() => pairing.reset()}
          />
          <WriteBar
            state={state}
            fieldCount={fieldCount}
            fileCount={toWrite.length}
            changedCount={changedCount}
            canWrite={toWrite.length > 0 && pairing.dupes.size === 0 && !writing}
            onWrite={() => void write()}
          />
          <PlayerBar
            file={player.file}
            playing={player.playing}
            error={player.error}
            bindAudio={player.bindAudio}
            events={player.events}
            onStop={player.stop}
          />
          <CompareGrid
            rows={pairing.rows}
            paired={pairing.paired}
            tracks={album.tracks}
            dupes={pairing.dupes}
            selection={selection}
            writing={writing}
            resultFor={resultFor}
            onChooseSong={pairing.choose}
            nowPlaying={{ file: player.file, playing: player.playing }}
            onTogglePlay={player.toggle}
          />
        </>
      )}
      {!folder && state.kind === 'error' && <p className="error">{state.message}</p>}
    </>
  )
}
