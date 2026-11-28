import { useState } from 'react'
import { formatMp3tagLines, type ExportRequest } from '../../shared/setlist-types'
import { cleanError } from './errors'

/** Copy or save the Mp3tag import rows, with a preview of what will be written. */
export function TextExport({ request }: { request: ExportRequest }): React.JSX.Element {
  const [notice, setNotice] = useState<string | null>(null)
  const lines = formatMp3tagLines(request)

  async function copy(): Promise<void> {
    try {
      await navigator.clipboard.writeText(lines.join('\n'))
      setNotice('Copied to clipboard.')
    } catch (err) {
      setNotice(`Couldn’t copy: ${cleanError(err)}`)
    }
  }

  async function save(): Promise<void> {
    try {
      const path = await window.api.setlist.saveText(request)
      if (path) setNotice(`Saved to ${path}`)
    } catch (err) {
      setNotice(`Couldn’t save: ${cleanError(err)}`)
    }
  }

  return (
    <>
      <p className="hint">
        Rows are <code>date|album|title|track|disk</code>, for Mp3tag’s Text file → Tag import.
      </p>
      <div className="actions">
        <button onClick={copy}>Copy rows</button>
        <button className="primary" onClick={save}>
          Save as .txt…
        </button>
        {notice && <span className="notice">{notice}</span>}
      </div>
      <pre className="preview" aria-label="Preview">
        {lines.join('\n')}
      </pre>
    </>
  )
}
