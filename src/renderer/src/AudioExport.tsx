import { useEffect, useState } from 'react'
import {
  autoMatchWithSource,
  duplicateAssignments,
  type Assignment,
  type AudioFileInfo
} from '../../shared/audio-match'
import type { AudioFolder, AudioWriteResult } from '../../shared/setlist-types'
import {
  TAG_FIELDS,
  existingValue,
  otherTags,
  tagsForTrack,
  type TagKey
} from '../../shared/tag-fields'
import type { EditableAlbum, EditableTrack } from './album'
import { cleanError } from './errors'

type WriteState =
  | { kind: 'idle' }
  | { kind: 'writing'; done: number; total: number }
  | { kind: 'done'; results: AudioWriteResult[] }
  | { kind: 'error'; message: string }

const cellKey = (file: string, key: TagKey): string => `${file}\u0000${key}`
const plural = (n: number, word: string): string => `${n} ${word}${n === 1 ? '' : 's'}`

function describeNumber(f: AudioFileInfo): string {
  if (f.trackNumber === undefined) return '—'
  return `${f.discNumber !== undefined ? `d${f.discNumber} ` : ''}t${f.trackNumber}`
}

function Checkbox(props: {
  label: string
  checked: boolean
  indeterminate?: boolean
  disabled?: boolean
  onChange: (checked: boolean) => void
}): React.JSX.Element {
  return (
    <input
      type="checkbox"
      aria-label={props.label}
      checked={props.checked}
      disabled={props.disabled}
      ref={(el) => {
        if (el) el.indeterminate = !!props.indeterminate && !props.checked
      }}
      onChange={(e) => props.onChange(e.target.checked)}
    />
  )
}

interface Row {
  file: AudioFileInfo
  track?: EditableTrack
  newTags?: Record<TagKey, string>
}

/**
 * Pick a folder of audio files, pair each file with a song by track number
 * (editable per file), compare existing tags with the new values field by
 * field, choose which fields to write, then write them.
 */
export function AudioExport({ album }: { album: EditableAlbum }): React.JSX.Element {
  const { tracks } = album
  const [folder, setFolder] = useState<AudioFolder | null>(null)
  /** file name → track id */
  const [assignment, setAssignment] = useState<Assignment>({})
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [state, setState] = useState<WriteState>({ kind: 'idle' })

  useEffect(
    () =>
      window.api.audio.onProgress(({ done, total }) =>
        setState((s) => (s.kind === 'writing' ? { kind: 'writing', done, total } : s))
      ),
    []
  )

  /** Default pairing by track number, expressed as track ids. */
  function autoAssignment(files: AudioFileInfo[]): Assignment {
    return Object.fromEntries(
      Object.entries(autoMatchWithSource(files, tracks).assignment).map(([name, n]) => [
        name,
        n === null ? null : (tracks.find((t) => t.track === n)?.id ?? null)
      ])
    )
  }

  async function choose(): Promise<void> {
    try {
      const picked = await window.api.audio.pickFolder()
      if (!picked) return
      setFolder(picked)
      setAssignment(autoAssignment(picked.files))
      setSelected(
        new Set(picked.files.flatMap((f) => TAG_FIELDS.map(({ key }) => cellKey(f.name, key))))
      )
      setState({ kind: 'idle' })
    } catch (err) {
      setState({ kind: 'error', message: cleanError(err) })
    }
  }

  const files = folder?.files ?? []
  const unreadable = files.filter((f) => f.error).length
  const trackById = new Map(tracks.map((t) => [t.id, t]))
  const rows: Row[] = files.map((file) => {
    const id = assignment[file.name]
    const track = id == null ? undefined : trackById.get(id)
    return { file, track, newTags: track ? tagsForTrack(album, track) : undefined }
  })
  const paired = rows.filter((r): r is Required<Row> => r.newTags !== undefined)
  const dupes = duplicateAssignments(
    Object.fromEntries(rows.map((r) => [r.file.name, r.track?.id ?? null]))
  )
  const pairedIds = new Set(paired.map((r) => r.track.id))
  const unmatchedSongs = tracks.filter((t) => !pairedIds.has(t.id))
  const autoCount = Object.values(autoAssignment(files)).filter((id) => id !== null).length
  // Say how the automatic pairing was made.
  const autoSource = autoMatchWithSource(files, tracks).source
  const byNames =
    autoSource === 'titles'
      ? ' in order, using the files’ existing titles to place tuning tracks and split songs'
      : autoSource === 'names'
        ? ' by track number (using the file names; the files’ track-number tags didn’t line up with the setlist)'
        : ' by track number'

  const isSelected = (file: string, key: TagKey): boolean => selected.has(cellKey(file, key))
  const differs = (r: Required<Row>, key: TagKey): boolean =>
    (existingValue(r.file.tags, key) ?? '') !== r.newTags[key]

  const setMany = (keys: string[], on: boolean): void =>
    setSelected((prev) => {
      const next = new Set(prev)
      for (const k of keys) {
        if (on) next.add(k)
        else next.delete(k)
      }
      return next
    })
  const allKeys = paired.flatMap((r) => TAG_FIELDS.map(({ key }) => cellKey(r.file.name, key)))
  const columnKeys = (key: TagKey): string[] => paired.map((r) => cellKey(r.file.name, key))
  const countSelected = (keys: string[]): number => keys.filter((k) => selected.has(k)).length

  const toWrite = paired
    .map((r) => ({
      file: r.file.name,
      tags: Object.fromEntries(
        TAG_FIELDS.filter(({ key }) => isSelected(r.file.name, key)).map(({ key }) => [
          key,
          r.newTags[key]
        ])
      )
    }))
    .filter((w) => Object.keys(w.tags).length > 0)
  const fieldCount = toWrite.reduce((n, w) => n + Object.keys(w.tags).length, 0)
  const changedCount = paired.reduce(
    (n, r) =>
      n + TAG_FIELDS.filter(({ key }) => isSelected(r.file.name, key) && differs(r, key)).length,
    0
  )

  const writing = state.kind === 'writing'
  const canWrite = toWrite.length > 0 && dupes.size === 0 && !writing

  async function write(): Promise<void> {
    if (!folder) return
    setState({ kind: 'writing', done: 0, total: toWrite.length })
    try {
      const results = await window.api.audio.write({ folder: folder.folder, files: toWrite })
      setState({ kind: 'done', results })
      // Show the new existing values; file names don't change, so pairing and selection stay valid.
      const updated = await window.api.audio.rescan()
      if (updated) setFolder(updated)
    } catch (err) {
      setState({ kind: 'error', message: cleanError(err) })
    }
  }

  const resultFor = (file: string): AudioWriteResult | undefined =>
    state.kind === 'done' ? state.results.find((r) => r.file === file) : undefined
  const failed = state.kind === 'done' ? state.results.filter((r) => !r.ok).length : 0
  const allSelected = countSelected(allKeys)

  return (
    <>
      <p className="hint">
        Files are paired with songs in order, using their existing titles where those clearly match
        the setlist and track numbers otherwise. Check the pairing before writing. Each cell shows
        the new value with the file’s current value under it. Tick the fields to write; tags not
        listed here (and cover art) are kept. FLAC, MP3, AAC and M4A (AAC or ALAC) files are
        supported; each file’s format is detected from its contents.
      </p>
      <div className="actions">
        <button onClick={choose} disabled={writing}>
          {folder ? 'Choose a different folder…' : 'Choose folder…'}
        </button>
        {folder && <span className="notice path">{folder.folder}</span>}
      </div>

      {folder && files.length === 0 && (
        <p className="error">There are no audio files (FLAC, MP3, AAC, M4A) in that folder.</p>
      )}

      {folder && files.length > 0 && (
        <>
          {files.length !== tracks.length && (
            <div className="warning count-mismatch" role="alert" aria-label="Track count mismatch">
              <p>
                <strong>Track count doesn’t match:</strong> the setlist has{' '}
                {plural(tracks.length, 'track')} but the folder has{' '}
                {plural(files.length, 'audio file')}
                {unreadable > 0 && ` (${unreadable} can’t be read)`}.
              </p>
              <p>
                {files.length > tracks.length
                  ? 'Add the missing tracks above, or set the extra files to “don’t tag”.'
                  : 'Delete the extra tracks above, or check whether files are missing from the folder.'}{' '}
                Check the pairing below before writing.
              </p>
            </div>
          )}

          <p className="hint">
            {autoCount === files.length && autoCount === tracks.length
              ? `All ${plural(autoCount, 'file')} matched${byNames}. Compare the current values before writing.`
              : `${autoCount} of ${plural(files.length, 'file')} matched${byNames}. Choose songs for the rest, or leave them untagged.`}
          </p>

          {(dupes.size > 0 || unmatchedSongs.length > 0) && (
            <div className="warning" role="alert" aria-label="Pairing problems">
              {dupes.size > 0 && (
                <p>
                  More than one file is set to the same song (
                  {[...dupes].map((id) => `#${trackById.get(id)?.track ?? '?'}`).join(', ')}). Fix
                  that before writing.
                </p>
              )}
              {unmatchedSongs.length > 0 && (
                <p>
                  {plural(unmatchedSongs.length, 'song')} not paired with any file:{' '}
                  {unmatchedSongs.map((t) => `${t.track}. ${t.title || '(untitled)'}`).join(' · ')}
                </p>
              )}
            </div>
          )}

          <div className="actions toolbar">
            <label className="checkbox">
              <Checkbox
                label="Select all"
                checked={allKeys.length > 0 && allSelected === allKeys.length}
                indeterminate={allSelected > 0}
                disabled={writing || allKeys.length === 0}
                onChange={(on) => setMany(allKeys, on)}
              />
              Select all
            </label>
            <button
              onClick={() =>
                setSelected(
                  new Set(
                    paired.flatMap((r) =>
                      TAG_FIELDS.filter(({ key }) => differs(r, key)).map(({ key }) =>
                        cellKey(r.file.name, key)
                      )
                    )
                  )
                )
              }
              disabled={writing || paired.length === 0}
            >
              Select changed only
            </button>
            <button onClick={() => setAssignment(autoAssignment(files))} disabled={writing}>
              Reset to automatic matching
            </button>
          </div>

          <div className="actions">
            <button className="primary" onClick={write} disabled={!canWrite}>
              {writing
                ? `Writing ${state.done} of ${state.total}…`
                : `Write ${plural(fieldCount, 'field')} to ${plural(toWrite.length, 'file')}`}
            </button>
            {!writing && fieldCount > 0 && (
              <span className="notice">{plural(changedCount, 'selected value')} will change.</span>
            )}
            {state.kind === 'done' && (
              <span className={failed ? 'error' : 'notice'}>
                {failed
                  ? `${state.results.length - failed} tagged, ${failed} failed (see below).`
                  : `Tagged ${plural(state.results.length, 'file')}.`}
              </span>
            )}
          </div>
          {state.kind === 'error' && <p className="error">{state.message}</p>}

          <div className="grid-scroll">
            <table className="compare">
              <thead>
                <tr>
                  <th className="file-col">File → song</th>
                  {TAG_FIELDS.map(({ key, label }) => {
                    const keys = columnKeys(key)
                    const n = countSelected(keys)
                    return (
                      <th key={key}>
                        <label className="checkbox">
                          <Checkbox
                            label={`Select all ${label}`}
                            checked={keys.length > 0 && n === keys.length}
                            indeterminate={n > 0}
                            disabled={writing || keys.length === 0}
                            onChange={(on) => setMany(keys, on)}
                          />
                          {label}
                        </label>
                      </th>
                    )
                  })}
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const { file } = r
                  const result = resultFor(file.name)
                  const others = otherTags(file.tags)
                  return (
                    <tr key={file.name} className={r.newTags ? '' : 'unpaired'}>
                      <td className="file-col">
                        <div className="path">{file.name}</div>
                        {file.error && <div className="error small">Can’t read: {file.error}</div>}
                        <div className="muted small">
                          {file.codec && <span className="codec">{file.codec}</span>}
                          {describeNumber(file)}
                          {file.numberSource &&
                            ` (${file.numberSource === 'tag' ? 'tag' : 'name'})`}
                        </div>
                        {file.note && <div className="warn-text small">{file.note}</div>}
                        <select
                          value={r.track?.id ?? ''}
                          disabled={writing || !!file.error}
                          className={r.track && dupes.has(r.track.id) ? 'invalid' : ''}
                          aria-label={`Song for ${file.name}`}
                          onChange={(e) =>
                            setAssignment((a) => ({
                              ...a,
                              [file.name]: e.target.value === '' ? null : Number(e.target.value)
                            }))
                          }
                        >
                          <option value="">— don’t tag —</option>
                          {tracks.map((t) => (
                            <option key={t.id} value={t.id}>
                              {t.track}. {t.title || '(untitled)'} (disc {t.disk})
                            </option>
                          ))}
                        </select>
                        {others.length > 0 && (
                          <details className="small">
                            <summary>{plural(others.length, 'other tag')}</summary>
                            <dl>
                              {others.map(([k, v]) => (
                                <div key={k}>
                                  <dt>{k}</dt>
                                  <dd>{v}</dd>
                                </div>
                              ))}
                            </dl>
                          </details>
                        )}
                        {result &&
                          (result.ok ? (
                            <div className="ok small">✓ Written</div>
                          ) : (
                            <div className="error small">{result.error}</div>
                          ))}
                      </td>
                      {TAG_FIELDS.map(({ key, label }) => {
                        const existing = existingValue(file.tags, key)
                        if (!r.newTags) {
                          return (
                            <td key={key} className="cell-existing">
                              {existing ?? <span className="muted">—</span>}
                            </td>
                          )
                        }
                        const next = r.newTags[key]
                        const same = (existing ?? '') === next
                        return (
                          <td key={key} className={same ? 'same' : 'changed'}>
                            <label className="cell">
                              <Checkbox
                                label={`Write ${label} for ${file.name}`}
                                checked={isSelected(file.name, key)}
                                disabled={writing}
                                onChange={(on) => setMany([cellKey(file.name, key)], on)}
                              />
                              <span className="new">{next === '' ? <em>(remove)</em> : next}</span>
                            </label>
                            {!same && (
                              <div className="old">
                                was {existing === undefined ? <em>none</em> : existing}
                              </div>
                            )}
                          </td>
                        )
                      })}
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
      {!folder && state.kind === 'error' && <p className="error">{state.message}</p>}
    </>
  )
}
