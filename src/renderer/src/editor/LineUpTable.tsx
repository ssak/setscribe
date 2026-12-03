// The tag table: the folder's files on the left and the tags to write beside
// them, with editing, reordering, inserting and deleting tracks.

import { useState } from 'react'
import {
  SHARED_FIELDS,
  TAG_FIELDS,
  existingValue,
  renumber,
  tagsForTrack,
  trackValue,
  type TagKey
} from '../../../shared/tag-fields'
import type { AudioFileInfo, SharedKey } from '../../../shared/types'
import { withTrackValue, type EditableAlbum, type EditableTrack } from '../album'
import { HelpTip } from '../HelpTip'
import { DuplicateIcon, GripIcon, InsertAboveIcon } from '../icons'
import { dropMarks, useTrackDrag } from './useTrackDrag'
import type { ColumnKey } from './columns'
import { FileSummary, type FilePlayback } from './FileSummary'
import styles from './LineUpTable.module.css'
import { duplicateTrack, insertTrack, moveItem } from './track-list'

/** The fields every file shares (album, artist…), edited per row as overrides. */
const SHARED_KEYS = new Set<string>(SHARED_FIELDS.map((field) => field.key))
/** Each field's column heading. */
const LABEL_BY_KEY = new Map<string, string>(TAG_FIELDS.map((field) => [field.key, field.label]))

interface Props {
  /** The album being edited. */
  album: EditableAlbum
  /** Called with the updated album on every change. */
  onChange: (album: EditableAlbum) => void
  /** The folder's files, in folder order; each track is written to the file beside it. */
  files: AudioFileInfo[]
  /** What's playing, and how to play a file. */
  playback: FilePlayback
  /** The fields shown after the title, in order. */
  columns: ColumnKey[]
  /** Blocks editing (while writing). */
  disabled?: boolean
}

/**
 * The tag table. The folder's files stay on the left in folder order; on the
 * right, the tags to write, one row per track, written to the file beside it.
 * Each value can be edited in its row; new values that differ from the file's
 * current one are highlighted, with the current value struck through. Tracks
 * can be dragged (or moved with ↑/↓ on their handle), inserted, duplicated,
 * deleted and added, to line them up with the files.
 *
 * @param props - The component's props.
 * @param props.album - The album being edited.
 * @param props.onChange - Called with the updated album on every change.
 * @param props.files - The folder's files, in folder order.
 * @param props.playback - What's playing, and how to play a file.
 * @param props.columns - The fields shown after the title.
 * @param props.disabled - Blocks editing.
 * @returns The table.
 */
export function LineUpTable({
  album,
  onChange,
  files,
  playback,
  columns,
  disabled = false
}: Props): React.JSX.Element {
  /** The track just added, whose title box takes focus when it appears. */
  const [newId, setNewId] = useState<number | null>(null)

  /**
   * Replaces the track list, renumbering it 1…N.
   *
   * @param tracks - The tracks in their new order.
   */
  const setTracks = (tracks: EditableTrack[]): void =>
    onChange({ ...album, tracks: renumber(tracks) })

  /**
   * Changes one track.
   *
   * @param id - The track's id.
   * @param change - Makes the changed track from the current one.
   */
  const updateTrack = (id: number, change: (track: EditableTrack) => EditableTrack): void =>
    setTracks(album.tracks.map((track) => (track.id === id ? change(track) : track)))

  const reorder = useTrackDrag(album.tracks.length, (from, to) =>
    setTracks(moveItem(album.tracks, from, to))
  )
  const { drag } = reorder

  /**
   * Adds an empty track at a position and focuses its title.
   *
   * @param index - Where to insert it (0…length; length adds it at the end).
   */
  const addTrackAt = (index: number): void => {
    const added = insertTrack(album.tracks, index)
    setNewId(added.id)
    setTracks(added.tracks)
  }

  /**
   * Copies a track to just after itself and focuses the copy's title.
   *
   * @param index - The track to copy.
   */
  const duplicate = (index: number): void => {
    const added = duplicateTrack(album.tracks, index)
    setNewId(added.id)
    setTracks(added.tracks)
  }

  /**
   * Enter in a title moves to the next track's title (Shift+Enter: the one
   * before), with its text selected, as in a spreadsheet.
   *
   * @param event - The key press in a title box.
   */
  const moveOnEnter = (event: React.KeyboardEvent<HTMLInputElement>): void => {
    const plainEnter =
      event.key === 'Enter' &&
      !event.nativeEvent.isComposing &&
      !event.altKey &&
      !event.ctrlKey &&
      !event.metaKey
    if (!plainEnter) return
    event.preventDefault()
    const titles = [
      ...event.currentTarget
        .closest('tbody')!
        .querySelectorAll<HTMLInputElement>('input[data-track-title]')
    ]
    const step = event.shiftKey ? -1 : 1
    const next = titles[titles.indexOf(event.currentTarget) + step]
    if (next) {
      next.focus()
      next.select()
    }
  }

  /**
   * Picks the classes for a row: while a track is being dragged, the dragged
   * row is dimmed and a line marks where it would land; the playing file's
   * row is marked too.
   *
   * @param index - The row's position.
   * @param file - The file in that position, if any.
   * @returns Class names for the row.
   */
  const rowClass = (index: number, file: AudioFileInfo | undefined): string => {
    const marks = dropMarks(drag, index, album.tracks.length)
    return [
      marks.dragging && styles.dragging,
      marks.before && styles.dropBefore,
      marks.after && styles.dropAfter,
      file && playback.file === file.name && styles.playing
    ]
      .filter(Boolean)
      .join(' ')
  }

  /**
   * Shows a file's current value under a new one that differs from it.
   *
   * @param file - The file in the row, if it can be written.
   * @param key - The field.
   * @param now - The value to write.
   * @returns The struck-through current value, or nothing.
   */
  const was = (file: AudioFileInfo | undefined, key: TagKey, now: string): React.ReactNode => {
    if (!file || file.error) return null
    const current = existingValue(file.tags, key) ?? ''
    if (current === now) return null
    return <span className={styles.was}>{current || 'empty'}</span>
  }

  /**
   * Picks a cell's class: highlighted when its new value differs from the file's.
   *
   * @param file - The file in the row.
   * @param key - The field.
   * @param now - The value to write.
   * @returns The class name, if any.
   */
  const cellClass = (file: AudioFileInfo | undefined, key: TagKey, now: string): string =>
    file && !file.error && (existingValue(file.tags, key) ?? '') !== now ? styles.changed : ''

  /**
   * Draws one field's cell for a track.
   *
   * @param track - The track.
   * @param file - The file beside it, if any.
   * @param key - The field.
   * @param now - The track's new tag values.
   * @returns The cell.
   */
  const fieldCell = (
    track: EditableTrack,
    file: AudioFileInfo | undefined,
    key: ColumnKey,
    now: Record<TagKey, string>
  ): React.JSX.Element => {
    const label = LABEL_BY_KEY.get(key)!
    let content: React.ReactNode
    if (SHARED_KEYS.has(key)) {
      const shared = key as SharedKey
      content = (
        <input
          value={trackValue(album, track, shared)}
          aria-label={`${label} of track ${track.track}`}
          disabled={disabled}
          onChange={(event) =>
            updateTrack(track.id, (current) =>
              withTrackValue(album, current, shared, event.target.value)
            )
          }
        />
      )
    } else if (key === 'DISCNUMBER') {
      content = (
        <input
          type="number"
          min={1}
          className={styles.disc}
          value={track.disc}
          aria-label={`Disc of track ${track.track}`}
          disabled={disabled}
          onChange={(event) =>
            updateTrack(track.id, (current) => ({
              ...current,
              disc: Math.max(1, Math.trunc(Number(event.target.value)) || 1)
            }))
          }
        />
      )
    } else {
      content = <span className={styles.number}>{now[key]}</span>
    }
    return (
      <td key={key} className={cellClass(file, key, now[key])}>
        {content}
        {was(file, key, now[key])}
      </td>
    )
  }

  // The tag side's columns: the handle, the title, the chosen fields and the row's buttons.
  const tagColumnCount = columns.length + 3

  return (
    <div>
      <p className="hint">
        Each row’s tags are written to your file on its left. Drag a track by its handle (or focus
        it and press ↑ or ↓) to line it up with its file.
        <HelpTip topic="lineup" />
      </p>
      <div className={styles.scroll}>
        <table aria-label="Tracks" className={`${styles.tracks} ${drag ? styles.reordering : ''}`}>
          <thead>
            <tr className={styles.groups}>
              <th className={styles.fileSide}>Your files · folder order</th>
              <th colSpan={tagColumnCount}>Tags to write</th>
            </tr>
            <tr>
              <th className={styles.fileSide}>File</th>
              <th>
                <span className="visually-hidden">Reorder</span>
              </th>
              <th>Title</th>
              {columns.map((key) => (
                <th key={key}>{LABEL_BY_KEY.get(key)}</th>
              ))}
              <th>
                <span className="visually-hidden">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {album.tracks.map((track, index) => {
              const file = files.at(index)
              const now = tagsForTrack(album, track)
              return (
                <tr key={track.id} ref={reorder.rowRef(index)} className={rowClass(index, file)}>
                  <td className={styles.fileSide}>
                    {file ? (
                      <FileSummary file={file} playback={playback} />
                    ) : (
                      <span className={styles.missing}>No file in this position</span>
                    )}
                  </td>
                  <td className={styles.gripCell}>
                    <button
                      type="button"
                      ref={reorder.handleRef(track.id)}
                      className={styles.grip}
                      aria-label={`Reorder track ${track.track}`}
                      title="Drag to move, or press ↑/↓"
                      disabled={disabled}
                      {...reorder.handleProps(index, track.id)}
                    >
                      <GripIcon />
                    </button>
                  </td>
                  <td className={`${styles.titleCell} ${cellClass(file, 'TITLE', now.TITLE)}`}>
                    <input
                      value={track.title}
                      aria-label={`Title of track ${track.track}`}
                      className={track.title.trim() ? '' : 'invalid'}
                      // Only a track the user just added takes focus.
                      autoFocus={track.id === newId}
                      data-track-title
                      disabled={disabled}
                      onChange={(event) =>
                        updateTrack(track.id, (current) => ({
                          ...current,
                          title: event.target.value
                        }))
                      }
                      onKeyDown={moveOnEnter}
                    />
                    {was(file, 'TITLE', now.TITLE)}
                  </td>
                  {columns.map((key) => fieldCell(track, file, key, now))}
                  <td className={styles.rowActions}>
                    <button
                      type="button"
                      aria-label={`Insert a track above track ${track.track}`}
                      title="Insert a track above"
                      disabled={disabled}
                      onClick={() => addTrackAt(index)}
                    >
                      <InsertAboveIcon />
                    </button>
                    <button
                      type="button"
                      aria-label={`Duplicate track ${track.track}`}
                      title="Duplicate (for a song split across files)"
                      disabled={disabled}
                      onClick={() => duplicate(index)}
                    >
                      <DuplicateIcon />
                    </button>
                    <button
                      type="button"
                      title="Delete"
                      aria-label={`Delete track ${track.track}`}
                      disabled={disabled}
                      onClick={() =>
                        setTracks(album.tracks.filter((other) => other.id !== track.id))
                      }
                    >
                      ✕
                    </button>
                  </td>
                </tr>
              )
            })}
            {files.slice(album.tracks.length).map((extraFile) => (
              <tr
                key={extraFile.name}
                className={`${styles.extraFile} ${playback.file === extraFile.name ? styles.playing : ''}`}
              >
                <td className={styles.fileSide}>
                  <FileSummary file={extraFile} playback={playback} />
                </td>
                <td colSpan={tagColumnCount} className="muted small">
                  No track for this file, so it won’t be tagged
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="visually-hidden" aria-live="polite">
        {reorder.message}
      </p>
      <div className="actions">
        <button type="button" disabled={disabled} onClick={() => addTrackAt(album.tracks.length)}>
          Add track
        </button>
      </div>
    </div>
  )
}
