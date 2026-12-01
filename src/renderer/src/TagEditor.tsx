import { useState } from 'react'
import { plural } from '../../shared/text'
import type { AudioFolder, LookupResult } from '../../shared/types'
import { albumProblems, type EditableAlbum } from './album'
import { useColumns } from './audio-export/columns'
import { ColumnsMenu } from './audio-export/ColumnsMenu'
import { CountMismatchPrompt } from './audio-export/CountMismatchPrompt'
import type { FilePlayback } from './audio-export/FileSummary'
import { LineUpBar } from './audio-export/LineUpBar'
import { LineUpTable } from './audio-export/LineUpTable'
import { NO_FILES } from './audio-export/pairing'
import { PairingNotes } from './audio-export/PairingNotes'
import { ReviewDialog } from './audio-export/ReviewDialog'
import { SharedFields } from './audio-export/SharedFields'
import { SourceBar } from './audio-export/SourceBar'
import { useLineUp } from './audio-export/useLineUp'
import { useTagWriter } from './audio-export/useTagWriter'
import { ProblemsNote } from './ProblemsNote'
import styles from './TagEditor.module.css'

interface Props {
  /** The show (or the files' own tags) as it was opened. */
  result: LookupResult
  album: EditableAlbum
  onChange: (album: EditableAlbum) => void
  /** The chosen folder, or null before one is chosen. */
  folder: AudioFolder | null
  playback: FilePlayback
  /** Stops the player, and makes it fetch files afresh (around writing). */
  player: { stop: () => void; refresh: () => void }
  /** Reads the folder again after writing. */
  onRescan: () => Promise<void>
  /** Told when writing starts and ends. */
  onWritingChange: (writing: boolean) => void
  /** Opens the setlist.fm search. */
  onSearch: () => void
  /** Asks for a setlist text file; resolves with why it can't be used, if it can't. */
  onText: () => Promise<string | undefined>
  /** What a setlist.fm search would start with. */
  searchHint?: string
  /** The text file that would be selected first. */
  textHint?: string
}

/**
 * The open folder's tags, ready to edit and write: where the new tags come
 * from, the values every file shares, the table of files and the tags to
 * write beside them, and a bar with what would change and Review & write.
 * Give it a new `key` for each folder or show, so it starts fresh.
 *
 * @param props - The component's props.
 * @param props.result - The show as it was opened.
 * @param props.album - The album being edited.
 * @param props.onChange - Called with the album as it's edited.
 * @param props.folder - The chosen folder, if any.
 * @param props.playback - What's playing, and how to play a file.
 * @param props.player - Stops the player, and refreshes it after writing.
 * @param props.onRescan - Reads the folder again.
 * @param props.onWritingChange - Told when writing starts and ends.
 * @param props.onSearch - Opens the setlist.fm search.
 * @param props.onText - Asks for a setlist text file.
 * @param props.searchHint - What a search would start with.
 * @param props.textHint - The text file that would be selected first.
 * @returns The editor.
 */
export function TagEditor({
  result,
  album,
  onChange,
  folder,
  playback,
  player,
  onRescan,
  onWritingChange,
  onSearch,
  onText,
  searchHint,
  textHint
}: Props): React.JSX.Element {
  const files = folder?.files ?? NO_FILES
  const problems = albumProblems(album)
  const columns = useColumns()
  const lineUp = useLineUp(files, album, onChange)
  const writer = useTagWriter({
    album,
    folder,
    problems,
    onStopPlayback: player.stop,
    onRefreshPlayback: player.refresh,
    onRescan,
    onWritingChange
  })
  const [reviewing, setReviewing] = useState(false)
  /** Why the last text file chosen couldn't be used. */
  const [textWarning, setTextWarning] = useState<string | undefined>()
  const hasFiles = files.length > 0
  const { summary, writing } = writer

  return (
    <div className={styles.editor}>
      <SourceBar
        result={result}
        album={album}
        searchHint={searchHint}
        textHint={textHint}
        onSearch={onSearch}
        onText={() => {
          setTextWarning(undefined)
          void onText().then(setTextWarning)
        }}
        disabled={writing}
        warning={textWarning}
        lineUp={
          hasFiles && (
            <LineUpBar
              suggestion={lineUp.suggestion}
              canUndo={lineUp.canUndo}
              disabled={writing}
              onLineUp={lineUp.apply}
              onUndo={lineUp.undo}
            />
          )
        }
      />

      {/* Sets the tag source apart from the values and table below it. */}
      <hr className={styles.divider} />

      {hasFiles && files.length !== album.tracks.length && (
        <PairingNotes files={files} tracks={album.tracks} />
      )}

      <SharedFields album={album} onChange={onChange} disabled={writing} />
      <ProblemsNote problems={problems} />

      <section aria-label="Files and their tags" className={styles.table}>
        <div className={styles.tableHead}>
          <h2>{hasFiles ? plural(files.length, 'file') : plural(album.tracks.length, 'track')}</h2>
          <span className={styles.spacer} />
          <ColumnsMenu columns={columns} />
        </div>
        <LineUpTable
          album={album}
          onChange={onChange}
          files={files}
          hasFolder={folder !== null}
          playback={playback}
          columns={columns.shown}
          disabled={writing}
        />
      </section>

      <div className={styles.writeBar} role="region" aria-label="Write">
        <span>
          {!hasFiles ? (
            <span className="muted">
              Choose a folder to write these tags, or save them as a text file for Mp3tag.
            </span>
          ) : summary.changedCount > 0 ? (
            <>
              <strong className={styles.changes}>{plural(summary.changedCount, 'change')}</strong>{' '}
              <span className="muted">in {plural(summary.files.length, 'file')}</span>
            </>
          ) : (
            <span className="muted">
              No changes yet. Apply shared values, edit a cell, or fill in from a source.
            </span>
          )}
        </span>
        <button type="button" className="primary" onClick={() => setReviewing(true)}>
          Review &amp; write
        </button>
      </div>

      {reviewing && (
        <ReviewDialog
          album={album}
          writer={writer}
          problems={problems}
          onClose={() => setReviewing(false)}
        />
      )}

      {writer.confirming && (
        <CountMismatchPrompt
          trackCount={album.tracks.length}
          fileCount={files.length}
          onConfirm={() => writer.confirmWrite(true)}
          onCancel={() => writer.confirmWrite(false)}
        />
      )}
    </div>
  )
}
