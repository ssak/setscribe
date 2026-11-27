import { useState, type FormEvent } from 'react'
import type { ExportRequest, LookupResult } from '../../shared/setlist-types'
import { cleanError } from './errors'
import { FlacExport } from './FlacExport'
import { TextExport } from './TextExport'
import { TitlePrompt } from './TitlePrompt'

type Status =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'error'; message: string }
  | { kind: 'done'; result: LookupResult }

type ExportMode = 'text' | 'flac'

export default function App(): React.JSX.Element {
  const [band, setBand] = useState('Grateful Dead')
  const [date, setDate] = useState('')
  const [status, setStatus] = useState<Status>({ kind: 'idle' })
  /** The confirmed album title. Null until it fits the format or the user sets it. */
  const [albumTitle, setAlbumTitle] = useState<string | null>(null)
  /** Which reason list to show in the title prompt; null when it's closed. */
  const [prompt, setPrompt] = useState<{ issues: string[] } | null>(null)
  const [mode, setMode] = useState<ExportMode>('text')

  async function lookUp(e: FormEvent): Promise<void> {
    e.preventDefault()
    setStatus({ kind: 'loading' })
    setAlbumTitle(null)
    setPrompt(null)
    try {
      const result = await window.api.setlist.lookup({ band: band.trim() || undefined, date })
      setStatus({ kind: 'done', result })
      if (result.titleIssues.length === 0) setAlbumTitle(result.suggestedTitle)
      else setPrompt({ issues: result.titleIssues })
    } catch (err) {
      setStatus({ kind: 'error', message: cleanError(err) })
    }
  }

  const loading = status.kind === 'loading'
  const result = status.kind === 'done' ? status.result : null
  const request: ExportRequest | null =
    result && albumTitle ? { show: result.show, albumTitle, tracks: result.tracks } : null

  return (
    <main>
      <h1>Setlist tagger</h1>
      <p className="hint">
        Look up a show on setlist.fm, then save it as an Mp3tag import file or write the tags
        straight into your FLAC files.
      </p>

      <form onSubmit={lookUp} className="lookup">
        <label>
          Band
          <input
            value={band}
            onChange={(e) => setBand(e.target.value)}
            placeholder="Grateful Dead"
          />
        </label>
        <label>
          Date
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </label>
        <button type="submit" className="primary" disabled={loading}>
          {loading ? 'Looking up…' : 'Look up'}
        </button>
      </form>
      {!date && <p className="hint">Leave the date empty to get the band’s most recent show.</p>}

      {status.kind === 'error' && (
        <p className="error" role="alert">
          {status.message}
        </p>
      )}

      {result && (
        <section>
          <div className="album">
            {albumTitle ? <h2>{albumTitle}</h2> : <h2 className="muted">No album title yet</h2>}
            <button onClick={() => setPrompt({ issues: albumTitle ? [] : result.titleIssues })}>
              {albumTitle ? 'Edit title' : 'Set album title…'}
            </button>
          </div>
          <p className="hint">
            {result.show.artist} · {result.tracks.length} songs
          </p>

          {request ? (
            <>
              <div className="tabs" role="radiogroup" aria-label="Export as">
                <label className={mode === 'text' ? 'selected' : ''}>
                  <input
                    type="radio"
                    name="mode"
                    checked={mode === 'text'}
                    onChange={() => setMode('text')}
                  />
                  Text file for Mp3tag
                </label>
                <label className={mode === 'flac' ? 'selected' : ''}>
                  <input
                    type="radio"
                    name="mode"
                    checked={mode === 'flac'}
                    onChange={() => setMode('flac')}
                  />
                  Write to FLAC files
                </label>
              </div>
              {mode === 'text' ? (
                <TextExport request={request} />
              ) : (
                <FlacExport
                  key={`${result.show.artist}|${result.show.date}|${result.show.venue}`}
                  request={request}
                />
              )}
            </>
          ) : (
            <p className="hint">Set an album title to export this show.</p>
          )}
        </section>
      )}

      {prompt && result && (
        <TitlePrompt
          initial={albumTitle ?? result.suggestedTitle}
          issues={prompt.issues}
          onConfirm={(title) => {
            setAlbumTitle(title)
            setPrompt(null)
          }}
          onCancel={() => setPrompt(null)}
        />
      )}
    </main>
  )
}
