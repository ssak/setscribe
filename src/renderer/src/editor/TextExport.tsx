// Copying or saving the album as Mp3tag text-import rows.

import { useState } from 'react'
import { formatMp3tagLines } from '../../../shared/mp3tag'
import type { Album } from '../../../shared/types'
import { cleanError } from '../../../shared/errors'
import styles from './TextExport.module.css'

/**
 * Exports the album as Mp3tag import rows: a preview, Copy and Save.
 *
 * @param props - The component's props.
 * @param props.album - The (edited) album.
 * @returns The text export panel.
 */
export function TextExport({ album }: { album: Album }): React.JSX.Element {
  const [notice, setNotice] = useState<string | null>(null)
  const lines = formatMp3tagLines(album)

  /**
   * Copies the rows to the clipboard and says whether it worked.
   *
   * @returns Resolves when done.
   */
  async function copy(): Promise<void> {
    try {
      await navigator.clipboard.writeText(lines.join('\n'))
      setNotice('Copied to clipboard.')
    } catch (err) {
      setNotice(`Couldn’t copy: ${cleanError(err)}`)
    }
  }

  /**
   * Saves the rows to a file chosen in a Save dialog and says where (nothing if cancelled).
   *
   * @returns Resolves when done.
   */
  async function save(): Promise<void> {
    try {
      const path = await window.api.setlist.saveText(album)
      if (path) setNotice(`Saved to ${path}`)
    } catch (err) {
      setNotice(`Couldn’t save: ${cleanError(err)}`)
    }
  }

  return (
    <>
      <p className="hint">
        Rows are <code>date|album|title|track|disc</code>, for Mp3tag’s Text file → Tag import.
      </p>
      <div className="actions">
        <button onClick={copy}>Copy rows</button>
        <button className="primary" onClick={save}>
          Save as .txt…
        </button>
        {notice && <span className="notice">{notice}</span>}
      </div>
      <pre className={styles.preview} aria-label="Preview">
        {lines.join('\n')}
      </pre>
    </>
  )
}
