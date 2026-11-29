import { useState } from 'react'
import { renumber } from '../../shared/tag-fields'
import type { AudioFileInfo } from '../../shared/types'
import { FileCells, type FilePlayback } from './audio-export/FileCells'
import {
  duplicateTrack,
  insertTrack,
  markNotSong,
  moveItem,
  type EditableAlbum,
  type EditableTrack
} from './album'
import { DuplicateIcon, GripIcon, InsertAboveIcon } from './icons'
import { dropMarks, useTrackDrag } from './useTrackDrag'
import styles from './AlbumEditor.module.css'

interface Props {
  album: EditableAlbum
  onChange: (album: EditableAlbum) => void
  /**
   * The chosen folder's files, in folder order, shown to the right of the
   * tracks (track N is written to file N), and what's playing.
   */
  side?: { files: AudioFileInfo[]; playback: FilePlayback }
}

/**
 * Edits the downloaded album before exporting: album title, artist, album
 * artist and date, and the track list (titles, discs, add, insert, duplicate,
 * delete, reorder, mark as not a song).
 * With a folder's files, each file is shown on the left of the track that
 * will be written to it, and any extra files are listed below the tracks.
 *
 * @param props - The component's props.
 * @param props.album - The album being edited.
 * @param props.onChange - Called with the updated album on every change.
 * @param props.side - The folder's files (in folder order) and playback, if a folder is chosen.
 * @returns The editor.
 */
export function AlbumEditor({ album, onChange, side }: Props): React.JSX.Element {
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
   * @param patch - The fields to change, e.g. `{ title }` or `{ disc }`.
   */
  const updateTrack = (id: number, patch: Partial<EditableTrack>): void =>
    setTracks(album.tracks.map((t) => (t.id === id ? { ...t, ...patch } : t)))

  const reorder = useTrackDrag(album.tracks.length, (from, to) =>
    setTracks(moveItem(album.tracks, from, to))
  )
  const { drag } = reorder

  /**
   * Checks whether a file is the one loaded in the player.
   *
   * @param name - File name, if there's a file in that position.
   * @returns True if it's playing (or paused) in the player.
   */
  const isPlaying = (name: string | undefined): boolean => !!name && side?.playback.file === name

  /**
   * Picks the classes for a row while a track is being dragged: the dragged
   * row is dimmed and a line marks where it would land.
   *
   * @param i - The row's position.
   * @returns Class names for the row.
   */
  const rowClass = (i: number): string => {
    const marks = dropMarks(drag, i, album.tracks.length)
    return [
      marks.dragging && styles.dragging,
      marks.before && styles.dropBefore,
      marks.after && styles.dropAfter
    ]
      .filter(Boolean)
      .join(' ')
  }

  /** The track just added, whose title box takes focus when it appears. */
  const [newId, setNewId] = useState<number | null>(null)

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
   * Sets the artist. Album artist follows along while the two are the same.
   *
   * @param artist - The new artist.
   */
  const setArtist = (artist: string): void =>
    onChange({
      ...album,
      artist,
      albumArtist: album.albumArtist === album.artist ? artist : album.albumArtist
    })

  return (
    <div className={styles.albumEditor}>
      <div className={styles.fields}>
        <label className={styles.wide}>
          Album title
          <input
            value={album.albumTitle}
            onChange={(e) => onChange({ ...album, albumTitle: e.target.value })}
            placeholder="yyyy-mm-dd Venue - City, State"
          />
        </label>
        <label>
          Artist
          <input value={album.artist} onChange={(e) => setArtist(e.target.value)} />
        </label>
        <label>
          Album artist
          <input
            value={album.albumArtist}
            onChange={(e) => onChange({ ...album, albumArtist: e.target.value })}
          />
        </label>
        <label>
          Date
          <input
            value={album.date}
            onChange={(e) => onChange({ ...album, date: e.target.value })}
            placeholder="yyyy-mm-dd"
          />
        </label>
      </div>

      <p className="hint">
        Drag a track by its handle to move it, or focus the handle and press ↑ or ↓.
        {side && ' Each setlist track on the right is written to your file on its left.'}
      </p>
      <div className={styles.scroll}>
        <table aria-label="Tracks" className={`${styles.tracks} ${drag ? styles.reordering : ''}`}>
          <thead>
            <tr>
              {side && (
                <>
                  <th>Your file</th>
                  <th className={styles.fileHead}>Its current title</th>
                </>
              )}
              <th>
                <span className="visually-hidden">Reorder</span>
              </th>
              <th className="num">#</th>
              <th>Title</th>
              <th className="num">Disc</th>
              <th
                className={styles.notSongHead}
                title="Tuning, crowd, banter… still numbered and tagged, so it plays in order"
              >
                Not a song
              </th>
              <th>
                <span className="visually-hidden">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {album.tracks.map((t, i) => (
              <tr
                key={t.id}
                ref={reorder.rowRef(i)}
                className={[
                  rowClass(i),
                  t.notSong ? styles.notSong : '',
                  isPlaying(side?.files.at(i)?.name) ? styles.playing : ''
                ].join(' ')}
              >
                {side && <FileCells file={side.files.at(i)} track={t} playback={side.playback} />}
                <td className={styles.gripCell}>
                  <button
                    type="button"
                    ref={reorder.handleRef(t.id)}
                    className={styles.grip}
                    aria-label={`Reorder track ${t.track}`}
                    title="Drag to move, or press ↑/↓"
                    {...reorder.handleProps(i, t.id)}
                  >
                    <GripIcon />
                  </button>
                </td>
                <td className="num">{t.track}</td>
                <td>
                  <input
                    value={t.title}
                    aria-label={`Title of track ${t.track}`}
                    className={t.title.trim() ? '' : 'invalid'}
                    // Only a track the user just added takes focus.
                    autoFocus={t.id === newId}
                    onChange={(e) => updateTrack(t.id, { title: e.target.value })}
                  />
                </td>
                <td className="num">
                  <input
                    type="number"
                    min={1}
                    className={styles.disc}
                    value={t.disc}
                    aria-label={`Disc of track ${t.track}`}
                    onChange={(e) =>
                      updateTrack(t.id, {
                        disc: Math.max(1, Math.trunc(Number(e.target.value)) || 1)
                      })
                    }
                  />
                </td>
                <td className={styles.notSongCell}>
                  <input
                    type="checkbox"
                    checked={!!t.notSong}
                    aria-label={`Track ${t.track} is not a song`}
                    onChange={(e) =>
                      setTracks(
                        album.tracks.map((x) =>
                          x.id === t.id
                            ? markNotSong(x, e.target.checked, side?.files.at(i)?.title)
                            : x
                        )
                      )
                    }
                  />
                </td>
                <td className={styles.rowActions}>
                  <button
                    type="button"
                    aria-label={`Insert a track above track ${t.track}`}
                    title="Insert a track above"
                    onClick={() => addTrackAt(i)}
                  >
                    <InsertAboveIcon />
                  </button>
                  <button
                    type="button"
                    aria-label={`Duplicate track ${t.track}`}
                    title="Duplicate (for a song split across files)"
                    onClick={() => duplicate(i)}
                  >
                    <DuplicateIcon />
                  </button>
                  <button
                    type="button"
                    title="Delete"
                    aria-label={`Delete track ${t.track}`}
                    onClick={() => setTracks(album.tracks.filter((x) => x.id !== t.id))}
                  >
                    ✕
                  </button>
                </td>
              </tr>
            ))}
            {side?.files.slice(album.tracks.length).map((f) => (
              <tr
                key={f.name}
                className={`${styles.extraFile} ${isPlaying(f.name) ? styles.playing : ''}`}
              >
                <FileCells file={f} playback={side.playback} />
                <td colSpan={6} className="muted small">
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
        <button type="button" onClick={() => addTrackAt(album.tracks.length)}>
          Add track
        </button>
      </div>
    </div>
  )
}
