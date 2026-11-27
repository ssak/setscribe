import { useState } from 'react'
import { formatMp3tagLines, type ExportRequest } from '../../shared/setlist-types'
import { cleanError } from './errors'

/** Copy or save the Mp3tag import rows, with a table of the songs. */
export function TextExport({ request }: { request: ExportRequest }): React.JSX.Element {
  const [notice, setNotice] = useState<string | null>(null)

  async function copy(): Promise<void> {
    try {
      await navigator.clipboard.writeText(formatMp3tagLines(request).join('\n'))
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
      <table>
        <thead>
          <tr>
            <th className="num">Disk</th>
            <th className="num">Track</th>
            <th>Title</th>
          </tr>
        </thead>
        <tbody>
          {request.tracks.map((t) => (
            <tr key={t.track}>
              <td className="num">{t.disk}</td>
              <td className="num">{t.track}</td>
              <td>{t.title}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  )
}
