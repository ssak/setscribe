import type { AudioFileInfo } from '../../../shared/types'
import { FileDetails } from './FileDetails'
import type { FilePlayback } from './FileCells'
import { PlayIcon } from './PlayIcon'
import styles from './FolderFiles.module.css'

interface Props {
  files: AudioFileInfo[]
  playback: FilePlayback
}

/**
 * The chosen folder's files, before a show is open, as a narrow list for the
 * sidebar: each with a play button, its name, its current title, and its
 * format and number, so they can be listened to while the show is found.
 *
 * @param props - The component's props.
 * @param props.files - The folder's files, in folder order.
 * @param props.playback - What's playing, and how to play a file.
 * @returns The list.
 */
export function FolderFiles({ files, playback }: Props): React.JSX.Element {
  return (
    <table aria-label="Folder files" className={styles.files}>
      <thead className="visually-hidden">
        <tr>
          <th>File</th>
        </tr>
      </thead>
      <tbody>
        {files.map((f) => {
          const loaded = playback.file === f.name
          const isPlaying = loaded && playback.playing
          return (
            <tr key={f.name} className={loaded ? styles.playing : ''}>
              <td>
                <div className={styles.row}>
                  <button
                    type="button"
                    className={styles.play}
                    disabled={!!f.error}
                    aria-label={`${isPlaying ? 'Pause' : 'Play'} ${f.name}`}
                    aria-pressed={isPlaying}
                    onClick={() => playback.onToggle(f.name)}
                  >
                    <PlayIcon playing={isPlaying} />
                  </button>
                  <div className={styles.text}>
                    <span className={styles.title}>
                      {f.title?.trim() ? f.title : <span className="muted">No title</span>}
                    </span>
                    <span className={`path ${styles.name}`}>{f.name}</span>
                    <FileDetails file={f} />
                  </div>
                </div>
              </td>
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}
