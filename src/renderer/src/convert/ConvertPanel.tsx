import { useState } from 'react'
import { isSafeFileName } from '../../../shared/file-names'
import { plural } from '../../../shared/text'
import type { AudioProbe, ConvertibleFile, ConvertResult } from '../../../shared/types'
import { useStoredState } from '../stored'
import {
  DEFAULT_LEVEL,
  defaultSubfolder,
  describeFiles,
  describeProbe,
  MP3_QUALITIES,
  parseLevel,
  parseMp3,
  toRequest,
  type ConvertChoices
} from './convert-options'
import { useConverter } from './useConverter'
import styles from './ConvertPanel.module.css'

interface Props {
  /** The chosen folder. */
  folder: string
  /** The files to convert. */
  files: ConvertibleFile[]
  /** What the first file holds, if known. */
  about?: AudioProbe
  /** Told when converting starts and ends. */
  onBusyChange: (busy: boolean) => void
  /** Called with the results when the user is done with them. */
  onFinished: (results: ConvertResult[]) => void
  /** Closes the panel without converting (shown as "Not now" when given). */
  onClose?: () => void
}

const LEVELS = Array.from({ length: 9 }, (_, n) => n)

/**
 * Sums up a conversion: how many files converted, matched their checksums
 * and were moved.
 *
 * @param results - Each file's result.
 * @param subfolder - Where the originals were to go, if anywhere.
 * @returns The sentences.
 */
function summary(results: ConvertResult[], subfolder: string | null): string {
  const ok = results.filter((r) => r.ok)
  const checked = ok.filter((r) => r.checksum === 'ok').length
  const moved = ok.filter((r) => r.moved).length
  return [
    ok.length === results.length
      ? `Converted ${plural(ok.length, 'file')}.`
      : `Converted ${ok.length} of ${plural(results.length, 'file')}.`,
    checked > 0 ? `${checked} matched the folder’s checksums.` : '',
    subfolder && moved > 0 ? `${plural(moved, 'original')} moved to ${subfolder}/.` : ''
  ]
    .filter(Boolean)
    .join(' ')
}

/**
 * Converts the folder's SHN, APE, WavPack, WAV and AIFF files to FLAC or MP3,
 * so they can be played and tagged: the output and its quality, where the
 * originals go, then progress and each file's result.
 *
 * @param props - The component's props.
 * @param props.folder - The chosen folder.
 * @param props.files - The files to convert.
 * @param props.about - What the first file holds.
 * @param props.onBusyChange - Told when converting starts and ends.
 * @param props.onFinished - Called with the results when the user carries on.
 * @param props.onClose - Closes it without converting.
 * @returns The panel.
 */
export function ConvertPanel({
  folder,
  files,
  about,
  onBusyChange,
  onFinished,
  onClose
}: Props): React.JSX.Element {
  const [format, setFormat] = useStoredState<string>('setscribe.convert.format', 'flac')
  const [level, setLevel] = useStoredState<string>('setscribe.convert.level', String(DEFAULT_LEVEL))
  const [mp3, setMp3] = useStoredState<string>('setscribe.convert.mp3', 'v0')
  const [originals, setOriginals] = useStoredState<string>(
    'setscribe.convert.originals',
    'subfolder'
  )
  const [subfolder, setSubfolder] = useState(() => defaultSubfolder(files))
  const converter = useConverter(onBusyChange)
  const { state } = converter

  const choices: ConvertChoices = {
    format: format === 'mp3' ? 'mp3' : 'flac',
    level: parseLevel(level),
    mp3: parseMp3(mp3),
    originals: originals === 'keep' ? 'keep' : 'subfolder',
    subfolder
  }
  const badName = choices.originals === 'subfolder' && !isSafeFileName(subfolder.trim())
  const busy = state.kind === 'converting'
  const finished = state.kind === 'done'

  return (
    <div className={styles.convert}>
      <p className={styles.found}>
        <strong>{describeFiles(files)}</strong>
        {about && <span className="muted"> · {describeProbe(about)}</span>}
        <span className="muted"> — SetScribe can play and tag them once they’re converted.</span>
      </p>

      <fieldset className={`plain ${styles.group}`} disabled={busy || finished}>
        <legend>Convert to</legend>
        <div className={styles.choice}>
          <label className="checkbox">
            <input
              type="radio"
              name="convert-format"
              checked={choices.format === 'flac'}
              onChange={() => setFormat('flac')}
            />
            FLAC (lossless)
          </label>
          {choices.format === 'flac' && (
            <label className={styles.option}>
              Compression
              <select value={choices.level} onChange={(e) => setLevel(e.target.value)}>
                {LEVELS.map((n) => (
                  <option key={n} value={n}>
                    {n === 0 ? '0 (fastest)' : n === 8 ? '8 (smallest)' : n}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
        {choices.format === 'flac' && (
          <p className="hint small">
            The audio is the same at every level; higher is smaller and slower.
          </p>
        )}
        <div className={styles.choice}>
          <label className="checkbox">
            <input
              type="radio"
              name="convert-format"
              checked={choices.format === 'mp3'}
              onChange={() => setFormat('mp3')}
            />
            MP3
          </label>
          {choices.format === 'mp3' && (
            <label className={styles.option}>
              Quality
              <select value={choices.mp3} onChange={(e) => setMp3(e.target.value)}>
                {MP3_QUALITIES.map((q) => (
                  <option key={q.id} value={q.id}>
                    {q.label}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
      </fieldset>

      <fieldset className={`plain ${styles.group}`} disabled={busy || finished}>
        <legend>The original files</legend>
        <div className={styles.choice}>
          <label className="checkbox">
            <input
              type="radio"
              name="convert-originals"
              checked={choices.originals === 'subfolder'}
              onChange={() => setOriginals('subfolder')}
            />
            Move them into a subfolder
          </label>
          {choices.originals === 'subfolder' && (
            <label className={styles.option}>
              <span className="visually-hidden">Subfolder name</span>
              <input
                value={subfolder}
                spellCheck={false}
                className={badName ? 'invalid' : undefined}
                onChange={(e) => setSubfolder(e.target.value)}
              />
            </label>
          )}
        </div>
        {choices.originals === 'subfolder' && (
          <p className={badName ? 'error' : 'hint small'}>
            {badName
              ? 'That can’t be used as a folder name.'
              : 'The folder’s text and checksum files are copied there too.'}
          </p>
        )}
        <label className="checkbox">
          <input
            type="radio"
            name="convert-originals"
            checked={choices.originals === 'keep'}
            onChange={() => setOriginals('keep')}
          />
          Leave them where they are
        </label>
      </fieldset>

      {state.kind === 'converting' && (
        <div className={styles.progress} role="status">
          <progress max={state.total} value={state.done} />
          <span>
            {converter.cancelling
              ? 'Cancelling…'
              : `Converting ${state.file ? `${state.file} ` : ''}(${Math.min(state.done + 1, state.total)} of ${state.total})…`}
          </span>
        </div>
      )}
      {state.kind === 'error' && <p className="error">{state.message}</p>}
      {state.kind === 'done' && (
        <div className={styles.results}>
          <p role="status" className={state.results.every((r) => r.ok) ? 'notice' : 'error'}>
            {summary(state.results, choices.originals === 'subfolder' ? subfolder.trim() : null)}
          </p>
          {state.results.some((r) => !r.ok) && (
            <ul aria-label="Files not converted" className={styles.failed}>
              {state.results
                .filter((r) => !r.ok)
                .map((r) => (
                  <li key={r.file}>
                    <strong>{r.file}</strong>: {r.error}
                  </li>
                ))}
            </ul>
          )}
        </div>
      )}

      <div className="actions">
        {state.kind === 'done' ? (
          <button type="button" className="primary" onClick={() => onFinished(state.results)}>
            {state.results.some((r) => r.ok) ? 'Show the converted files' : 'Close'}
          </button>
        ) : busy ? (
          <button type="button" disabled={converter.cancelling} onClick={converter.cancel}>
            Cancel
          </button>
        ) : (
          <>
            <button
              type="button"
              className="primary"
              disabled={badName}
              onClick={() => void converter.convert(toRequest(folder, files, choices))}
            >
              Convert {plural(files.length, 'file')}
            </button>
            {onClose && (
              <button type="button" onClick={onClose}>
                Not now
              </button>
            )}
          </>
        )}
      </div>
    </div>
  )
}
