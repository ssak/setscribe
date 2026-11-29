import type { EditableAlbum } from './album'
import styles from './AlbumFields.module.css'

interface Props {
  album: EditableAlbum
  onChange: (album: EditableAlbum) => void
}

/**
 * The album's details: title, artist, album artist and date.
 *
 * @param props - The component's props.
 * @param props.album - The album being edited.
 * @param props.onChange - Called with the updated album on every change.
 * @returns The fields.
 */
export function AlbumFields({ album, onChange }: Props): React.JSX.Element {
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
  )
}
