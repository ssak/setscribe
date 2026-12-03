// A file's format, track number, notes and read error, shown under its name.

import type { AudioFileInfo } from '../../../shared/types'
import { describeNumber } from './pairing'
import styles from './FileDetails.module.css'

/**
 * A file's details under its name: format badge, the track number it was
 * found to have (and whether that came from its tags or its name), a note
 * when its name says another format, and why it can't be read, if it can't.
 *
 * @param props - The component's props.
 * @param props.file - The file.
 * @returns The details.
 */
export function FileDetails({ file }: { file: AudioFileInfo }): React.JSX.Element {
  return (
    <>
      <div className="muted small">
        {file.codec && <span className={styles.codec}>{file.codec}</span>}
        {describeNumber(file)}
        {file.numberSource && ` (${file.numberSource === 'tag' ? 'tag' : 'name'})`}
      </div>
      {file.note && <div className={`small ${styles.note}`}>{file.note}</div>}
      {file.error && <div className="error small">Can’t read: {file.error}</div>}
    </>
  )
}
