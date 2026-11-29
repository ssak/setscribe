import { renumber } from '../../shared/tag-fields'
import type { AudioFileInfo } from '../../shared/types'
import { FileCells, type FilePlayback } from './audio-export/FileCells'
import { moveItem, nextTrackId, type EditableAlbum, type EditableTrack } from './album'
import { dropMarks, useTrackDrag } from './useTrackDrag'
import styles from './AlbumEditor.module.css'

/**
 * Draws the six-dot drag handle (an SVG, since some systems lack a glyph for it).
 *
 * @returns The icon.
 */
function GripIcon(): React.JSX.Element {
  return (
    <svg width="10" height="16" viewBox="0 0 10 16" aria-hidden="true" fill="currentColor">
      {[3, 8, 13].map((y) => (
        <g key={y}>
          <circle cx="2.5" cy={y} r="1.5" />
          <circle cx="7.5" cy={y} r="1.5" />
        </g>
      ))}
    </svg>
  )
}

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
 * artist and date, and the track list (titles, discs, add, delete, reorder).
 * With a folder's files, each track is shown beside the file it will be
 * written to, and any extra files are listed below the tracks.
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

  /**
   * Adds an empty track at the end, on the last track's disc (disc 1 if there are none).
   */
  const addTrack = (): void => {
    const last = album.tracks.at(-1)
    setTracks([
      ...album.tracks,
      { id: nextTrackId(album.tracks), title: '', track: 0, disc: last?.disc ?? 1 }
    ])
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
        {side && ' Each track is written to the file beside it.'}
      </p>
      <div className={styles.scroll}>
        <table aria-label="Tracks" className={`${styles.tracks} ${drag ? styles.reordering : ''}`}>
          <thead>
            <tr>
              <th>
                <span className="visually-hidden">Reorder</span>
              </th>
              <th className="num">#</th>
              <th>Title</th>
              <th className="num">Disc</th>
              <th>
                <span className="visually-hidden">Actions</span>
              </th>
              {side && (
                <>
                  <th className={styles.fileHead}>File it’s written to</th>
                  <th>File’s current title</th>
                </>
              )}
            </tr>
          </thead>
          <tbody>
            {album.tracks.map((t, i) => (
              <tr key={t.id} ref={reorder.rowRef(i)} className={rowClass(i)}>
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
                <td className={styles.rowActions}>
                  <button
                    type="button"
                    aria-label={`Delete track ${t.track}`}
                    onClick={() => setTracks(album.tracks.filter((x) => x.id !== t.id))}
                  >
                    ✕
                  </button>
                </td>
                {side && <FileCells file={side.files.at(i)} track={t} playback={side.playback} />}
              </tr>
            ))}
            {side?.files.slice(album.tracks.length).map((f) => (
              <tr key={f.name} className={styles.extraFile}>
                <td colSpan={5} className="muted small">
                  No track for this file, so it won’t be tagged
                </td>
                <FileCells file={f} playback={side.playback} />
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="visually-hidden" aria-live="polite">
        {reorder.message}
      </p>
      <div className="actions">
        <button type="button" onClick={addTrack}>
          Add track
        </button>
      </div>
    </div>
  )
}
