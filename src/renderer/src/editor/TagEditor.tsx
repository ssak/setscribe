// The open folder's tag editor: source, shared values, the tag table and
// the write bar, with the Review & write sheet.

import { useState } from 'react'
import { plural } from '../../../shared/text'
import type { AudioFolder, LookupResult } from '../../../shared/types'
import { albumProblems, type EditableAlbum } from '../album'
import { useColumns } from './columns'
import { ColumnsMenu } from './ColumnsMenu'
import { CountMismatchPrompt } from './CountMismatchPrompt'
import type { FilePlayback } from './FileSummary'
import { LineUpBar } from './LineUpBar'
import { LineUpTable } from './LineUpTable'
import { PairingNotes } from './PairingNotes'
import { ReviewDialog } from './ReviewDialog'
import { SharedFields } from './SharedFields'
import { SourceBar } from './SourceBar'
import { useLineUp } from './useLineUp'
import { useTagWriter } from './useTagWriter'
import { ProblemsNote } from './ProblemsNote'
import styles from './TagEditor.module.css'

interface Props {
  /** The show (or the files' own tags) as it was opened. */
  result: LookupResult
  /** The album being edited. */
  album: EditableAlbum
  /** Called with the album as it's edited. */
  onChange: (album: EditableAlbum) => void
  /** The open folder. */
  folder: AudioFolder
  /** What's playing, and how to play a file. */
  playback: FilePlayback
  /** Stops the player, and makes it fetch files afresh (around writing). */
  player: { stop: () => void; refresh: () => void }
  /** Reads the folder again after writing. */
  onRescan: () => Promise<void>
  /** Told when writing starts and ends. */
  onWritingChange: (writing: boolean) => void
  /** Opens the show search (etree and setlist.fm). */
  onSearch: () => void
  /** Asks for a setlist text file; resolves with why it can't be used, if it can't. */
  onText: (choose?: boolean) => Promise<string | undefined>
  /** What a show search would start with. */
  searchHint?: string
  /** The text file the Open text file card opens. */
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
 * @param props.folder - The open folder.
 * @param props.playback - What's playing, and how to play a file.
 * @param props.player - Stops the player, and refreshes it after writing.
 * @param props.onRescan - Reads the folder again.
 * @param props.onWritingChange - Told when writing starts and ends.
 * @param props.onSearch - Opens the show search.
 * @param props.onText - Reads a setlist text file (the likely one, or one chosen).
 * @param props.searchHint - What a search would start with.
 * @param props.textHint - The text file the card opens.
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
  const files = folder.files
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
        onText={(choose) => {
          setTextWarning(undefined)
          void onText(choose).then(setTextWarning)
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

      {files.length !== album.tracks.length && <PairingNotes files={files} tracks={album.tracks} />}

      <SharedFields album={album} onChange={onChange} disabled={writing} />
      <ProblemsNote problems={problems} />

      <section aria-label="Files and their tags" className={styles.table}>
        <div className={styles.tableHead}>
          <h2>{plural(files.length, 'file')}</h2>
          <span className={styles.spacer} />
          <ColumnsMenu columns={columns} />
        </div>
        <LineUpTable
          album={album}
          onChange={onChange}
          files={files}
          playback={playback}
          columns={columns.shown}
          disabled={writing}
        />
      </section>

      <div className={styles.writeBar} role="region" aria-label="Write">
        <span>
          {summary.changedCount > 0 ? (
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
