import { renumber } from '../../shared/tag-fields'
import { nextTrackId, type EditableAlbum, type EditableTrack } from './album'
import styles from './AlbumEditor.module.css'

interface Props {
  album: EditableAlbum
  onChange: (album: EditableAlbum) => void
}

/**
 * Edits the downloaded album before exporting: album title, artist, album
 * artist and date, and the track list (titles, discs, add, delete, reorder).
 *
 * @param props - The component's props.
 * @param props.album - The album being edited.
 * @param props.onChange - Called with the updated album on every change.
 * @returns The editor.
 */
export function AlbumEditor({ album, onChange }: Props): React.JSX.Element {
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

  /**
   * Moves a track one place up or down.
   *
   * @param index - Its current position.
   * @param by - -1 for up, 1 for down.
   */
  const move = (index: number, by: -1 | 1): void => {
    const tracks = [...album.tracks]
    const [t] = tracks.splice(index, 1)
    tracks.splice(index + by, 0, t)
    setTracks(tracks)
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

      <table className={styles.tracks}>
        <thead>
          <tr>
            <th className="num">#</th>
            <th>Title</th>
            <th className="num">Disc</th>
            <th>
              <span className="visually-hidden">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {album.tracks.map((t, i) => (
            <tr key={t.id}>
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
                  aria-label={`Move track ${t.track} up`}
                  disabled={i === 0}
                  onClick={() => move(i, -1)}
                >
                  ↑
                </button>
                <button
                  type="button"
                  aria-label={`Move track ${t.track} down`}
                  disabled={i === album.tracks.length - 1}
                  onClick={() => move(i, 1)}
                >
                  ↓
                </button>
                <button
                  type="button"
                  aria-label={`Delete track ${t.track}`}
                  onClick={() => setTracks(album.tracks.filter((x) => x.id !== t.id))}
                >
                  ✕
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="actions">
        <button type="button" onClick={addTrack}>
          Add track
        </button>
      </div>
    </div>
  )
}
