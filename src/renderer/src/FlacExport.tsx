import { useEffect, useState } from 'react'
import {
  autoMatch,
  duplicateAssignments,
  type Assignment,
  type FlacFileInfo
} from '../../shared/flac-match'
import type { ExportRequest, FlacFolder, FlacWriteResult } from '../../shared/setlist-types'
import { cleanError } from './errors'

type WriteState =
  | { kind: 'idle' }
  | { kind: 'writing'; done: number; total: number }
  | { kind: 'done'; results: FlacWriteResult[] }
  | { kind: 'error'; message: string }

function describeNumber(f: FlacFileInfo): string {
  if (f.trackNumber === undefined) return '—'
  return `${f.discNumber !== undefined ? `d${f.discNumber} ` : ''}t${f.trackNumber}`
}

/**
 * Pick a folder of FLAC files, pair each file with a setlist song by track
 * number (editable per file), then write the tags.
 */
export function FlacExport({ request }: { request: ExportRequest }): React.JSX.Element {
  const { tracks } = request
  const [folder, setFolder] = useState<FlacFolder | null>(null)
  const [assignment, setAssignment] = useState<Assignment>({})
  const [state, setState] = useState<WriteState>({ kind: 'idle' })

  useEffect(
    () =>
      window.api.flac.onProgress(({ done, total }) =>
        setState((s) => (s.kind === 'writing' ? { kind: 'writing', done, total } : s))
      ),
    []
  )

  async function choose(): Promise<void> {
    try {
      const picked = await window.api.flac.pickFolder()
      if (!picked) return
      setFolder(picked)
      setAssignment(autoMatch(picked.files, tracks))
      setState({ kind: 'idle' })
    } catch (err) {
      setState({ kind: 'error', message: cleanError(err) })
    }
  }

  const files = folder?.files ?? []
  const pairs = files
    .filter((f) => assignment[f.name] != null)
    .map((f) => ({ file: f.name, track: assignment[f.name]! }))
  const dupes = duplicateAssignments(assignment)
  const assigned = new Set(pairs.map((p) => p.track))
  const unmatchedSongs = tracks.filter((t) => !assigned.has(t.track))
  const writing = state.kind === 'writing'
  const canWrite = pairs.length > 0 && dupes.size === 0 && !writing
  const auto = folder ? autoMatch(files, tracks) : {}
  const autoCount = Object.values(auto).filter((n) => n !== null).length

  async function write(): Promise<void> {
    if (!folder) return
    setState({ kind: 'writing', done: 0, total: pairs.length })
    try {
      const results = await window.api.flac.write({ ...request, folder: folder.folder, pairs })
      setState({ kind: 'done', results })
      // Show the new titles/numbers; file names don't change, so the pairing stays valid.
      const updated = await window.api.flac.rescan()
      if (updated) setFolder(updated)
    } catch (err) {
      setState({ kind: 'error', message: cleanError(err) })
    }
  }

  const resultFor = (file: string): FlacWriteResult | undefined =>
    state.kind === 'done' ? state.results.find((r) => r.file === file) : undefined
  const failed = state.kind === 'done' ? state.results.filter((r) => !r.ok).length : 0
  const plural = (n: number, word: string): string => `${n} ${word}${n === 1 ? '' : 's'}`

  return (
    <>
      <p className="hint">
        Writes the song title, album, artist, album artist, date (yyyy-mm-dd), track number/total
        and disc number/total. Other tags and cover art are kept. Files are paired with songs by
        track number, from the file’s tags or its name, never by its current title.
      </p>
      <div className="actions">
        <button onClick={choose} disabled={writing}>
          {folder ? 'Choose a different folder…' : 'Choose folder…'}
        </button>
        {folder && <span className="notice path">{folder.folder}</span>}
      </div>

      {folder && files.length === 0 && (
        <p className="error">There are no .flac files in that folder.</p>
      )}

      {folder && files.length > 0 && (
        <>
          <p className="hint">
            {autoCount === files.length && autoCount === tracks.length
              ? `All ${plural(autoCount, 'file')} matched by track number. Check the current titles against the songs before writing.`
              : `${autoCount} of ${plural(files.length, 'file')} matched by track number. Choose songs for the rest, or leave them untagged.`}
          </p>

          {(dupes.size > 0 || unmatchedSongs.length > 0) && (
            <div className="warning" role="alert">
              {dupes.size > 0 && (
                <p>
                  More than one file is set to the same song (
                  {[...dupes].map((n) => `#${n}`).join(', ')}). Fix that before writing.
                </p>
              )}
              {unmatchedSongs.length > 0 && (
                <p>
                  {plural(unmatchedSongs.length, 'song')} not paired with any file:{' '}
                  {unmatchedSongs.map((t) => `${t.track}. ${t.title}`).join(' · ')}
                </p>
              )}
            </div>
          )}

          <div className="actions">
            <button className="primary" onClick={write} disabled={!canWrite}>
              {writing
                ? `Writing ${state.done} of ${state.total}…`
                : `Write tags to ${plural(pairs.length, 'file')}`}
            </button>
            <button onClick={() => setAssignment(auto)} disabled={writing}>
              Reset to automatic matching
            </button>
            {state.kind === 'done' && (
              <span className={failed ? 'error' : 'notice'}>
                {failed
                  ? `${state.results.length - failed} tagged, ${failed} failed (see below).`
                  : `Tagged ${plural(state.results.length, 'file')}.`}
              </span>
            )}
          </div>
          {state.kind === 'error' && <p className="error">{state.message}</p>}

          <table className="pairing">
            <thead>
              <tr>
                <th>File</th>
                <th>Number</th>
                <th>Current title</th>
                <th>Song to write</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {files.map((f) => {
                const value = assignment[f.name]
                const result = resultFor(f.name)
                return (
                  <tr key={f.name} className={value == null ? 'unpaired' : ''}>
                    <td className="path">
                      {f.name}
                      {f.error && <div className="error small">Can’t read: {f.error}</div>}
                    </td>
                    <td className="nowrap">
                      {describeNumber(f)}
                      {f.numberSource && (
                        <span className="muted small">
                          {' '}
                          ({f.numberSource === 'tag' ? 'tag' : 'name'})
                        </span>
                      )}
                    </td>
                    <td>{f.title ?? <span className="muted">—</span>}</td>
                    <td>
                      <select
                        value={value ?? ''}
                        disabled={writing || !!f.error}
                        className={value != null && dupes.has(value) ? 'invalid' : ''}
                        aria-label={`Song for ${f.name}`}
                        onChange={(e) =>
                          setAssignment((a) => ({
                            ...a,
                            [f.name]: e.target.value === '' ? null : Number(e.target.value)
                          }))
                        }
                      >
                        <option value="">— don’t tag —</option>
                        {tracks.map((t) => (
                          <option key={t.track} value={t.track}>
                            {t.track}. {t.title} (disc {t.disk})
                          </option>
                        ))}
                      </select>
                    </td>
                    <td>
                      {result &&
                        (result.ok ? (
                          <span className="ok">✓</span>
                        ) : (
                          <span className="error small">{result.error}</span>
                        ))}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </>
      )}
      {!folder && state.kind === 'error' && <p className="error">{state.message}</p>}
    </>
  )
}
