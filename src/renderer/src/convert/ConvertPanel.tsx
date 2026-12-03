// The conversion choices (output, quality, where the originals go), then progress and results.

import { useEffect, useState } from 'react'
import { isSafeFileName } from '../../../shared/file-names'
import { plural } from '../../../shared/text'
import type {
  AudioProbe,
  ConvertibleFile,
  ConvertRequest,
  ConvertResult
} from '../../../shared/types'
import { cleanError } from '../../../shared/errors'
import { useStoredState } from '../stored'
import {
  DEFAULT_LEVEL,
  defaultSaveAs,
  defaultSubfolder,
  describeFiles,
  describeProbe,
  MP3_QUALITIES,
  parseLevel,
  parseMp3,
  summary,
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
  /** True where there's no real trash (WSL): the trash option deletes for good. */
  deletePermanently?: boolean
  /** True when the folder can't be written to (a CD): the new files are saved elsewhere. */
  readOnly?: boolean
  /** True when the folder is an audio CD: the panel speaks of ripping it. */
  audioCd?: boolean
  /** The folder's text files, the likeliest setlist first (to name the folder saved to). */
  textFiles?: string[]
  /** Told when converting starts and ends. */
  onBusyChange: (busy: boolean) => void
  /** Called with the results when the user is done with them. */
  onFinished: (results: ConvertResult[]) => void
  /** Closes the panel without converting (shown as "Not now" when given). */
  onClose?: () => void
  /**
   * Runs the conversion in the background instead (for a CD): the request is
   * handed over and the panel doesn't follow it.
   */
  onStart?: (request: ConvertRequest) => void
  /** True while a conversion runs in the background: another can't start until it's done. */
  blocked?: boolean
}

/** FLAC's compression levels, 0–8. */
const LEVELS = Array.from({ length: 9 }, (_, level) => level)

/**
 * Converts the folder's SHN, APE, WavPack, WAV and AIFF files to FLAC or MP3
 * (an audio CD can be ripped to WAV too), so they can be played and tagged:
 * the output and its quality, where the originals go (or, for a CD, where the
 * new files are saved), then progress and each file's result.
 *
 * @param props - The component's props.
 * @param props.folder - The chosen folder.
 * @param props.files - The files to convert.
 * @param props.about - What the first file holds.
 * @param props.deletePermanently - True if the trash option deletes for good.
 * @param props.readOnly - True if the folder can't be written to (a CD).
 * @param props.audioCd - True if the folder is an audio CD.
 * @param props.textFiles - The folder's text files, the likeliest setlist first.
 * @param props.onBusyChange - Told when converting starts and ends.
 * @param props.onFinished - Called with the results when the user carries on.
 * @param props.onClose - Closes it without converting.
 * @param props.onStart - Runs the conversion in the background instead.
 * @param props.blocked - True while a background conversion runs.
 * @returns The panel.
 */
export function ConvertPanel({
  folder,
  files,
  about,
  deletePermanently = false,
  readOnly = false,
  audioCd = false,
  textFiles = [],
  onBusyChange,
  onFinished,
  onClose,
  onStart,
  blocked = false
}: Props): React.JSX.Element {
  const [format, setFormat] = useStoredState<string>('setscribe.convert.format', 'flac')
  const [level, setLevel] = useStoredState<string>('setscribe.convert.level', String(DEFAULT_LEVEL))
  const [mp3, setMp3] = useStoredState<string>('setscribe.convert.mp3', 'v0')
  const [originals, setOriginals] = useStoredState<string>(
    'setscribe.convert.originals',
    'subfolder'
  )
  const [subfolder, setSubfolder] = useState(() => defaultSubfolder(files))
  const [saveAs, setSaveAs] = useState(() => defaultSaveAs(folder, textFiles))
  /** Where the new files from a CD go: undefined until known, null if not chosen yet. */
  const [output, setOutput] = useState<string | null | undefined>(undefined)
  const [outputError, setOutputError] = useState<string | null>(null)
  const converter = useConverter(onBusyChange)
  const { state } = converter

  useEffect(() => {
    if (!readOnly) return
    let mounted = true
    window.api.audio
      .outputFolder()
      .catch(() => null)
      .then((path) => {
        if (mounted) setOutput(path)
      })
    return () => {
      mounted = false
    }
  }, [readOnly])

  /** Asks where to save the new files from a CD (remembered for next time). */
  async function chooseOutput(): Promise<void> {
    try {
      const chosen = await window.api.audio.pickOutputFolder()
      if (chosen) setOutput(chosen)
      setOutputError(null)
    } catch (err) {
      setOutputError(cleanError(err))
    }
  }

  const ripsToWav = audioCd && readOnly
  // The stored choices are plain strings; anything unexpected falls back to the default.
  const choices: ConvertChoices = {
    format: format === 'mp3' ? 'mp3' : format === 'wav' && ripsToWav ? 'wav' : 'flac',
    level: parseLevel(level),
    mp3: parseMp3(mp3),
    originals: readOnly
      ? 'copy'
      : originals === 'keep' || originals === 'trash'
        ? originals
        : 'subfolder',
    subfolder,
    saveAs
  }
  const badName =
    (choices.originals === 'subfolder' && !isSafeFileName(subfolder.trim())) ||
    (choices.originals === 'copy' && !isSafeFileName(saveAs.trim()))
  const busy = state.kind === 'converting'
  const finished = state.kind === 'done'
  const unit = audioCd ? 'track' : 'file'
  const fromDisc = files.some((file) => file.format === 'cda')

  return (
    <div className={styles.convert}>
      <p className={styles.found}>
        <strong>{describeFiles(files)}</strong>
        {about && <span className="muted"> · {describeProbe(about)}</span>}
        <span className="muted">
          {' '}
          — SetScribe can play and tag them once they’re {audioCd ? 'ripped' : 'converted'}
          {choices.format === 'wav' ? ' to FLAC or MP3' : ''}.
        </span>
      </p>
      {fromDisc && (
        <p className="hint small">
          Each track is read twice and kept only if both reads match, so a scratched track may fail.
          A whole CD takes about half an hour.
        </p>
      )}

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
              <select value={choices.level} onChange={(event) => setLevel(event.target.value)}>
                {LEVELS.map((levelOption) => (
                  <option key={levelOption} value={levelOption}>
                    {levelOption === 0
                      ? '0 (fastest)'
                      : levelOption === 8
                        ? '8 (smallest)'
                        : levelOption}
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
              <select value={choices.mp3} onChange={(event) => setMp3(event.target.value)}>
                {MP3_QUALITIES.map((q) => (
                  <option key={q.id} value={q.id}>
                    {q.label}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
        {ripsToWav && (
          <>
            <label className="checkbox">
              <input
                type="radio"
                name="convert-format"
                checked={choices.format === 'wav'}
                onChange={() => setFormat('wav')}
              />
              WAV (uncompressed)
            </label>
            {choices.format === 'wav' && (
              <p className="hint small">
                Exactly as read from the disc, but about twice the size of FLAC. SetScribe can’t tag
                WAV files; it can convert them to FLAC later.
              </p>
            )}
          </>
        )}
      </fieldset>

      {readOnly ? (
        <fieldset className={`plain ${styles.group} ${styles.flush}`} disabled={busy || finished}>
          <legend>Save to</legend>
          {output ? (
            <div className={styles.choice}>
              <span>
                Write files to: <strong>{output}</strong>
              </span>
              <button type="button" onClick={() => void chooseOutput()}>
                Choose…
              </button>
            </div>
          ) : (
            output === null && (
              <div className={styles.choice}>
                <button type="button" onClick={() => void chooseOutput()}>
                  Choose where to save…
                </button>
              </div>
            )
          )}
          {outputError && <p className="error">{outputError}</p>}
          <div className={styles.choice}>
            <label className={styles.option}>
              Folder name
              <input
                value={saveAs}
                spellCheck={false}
                className={badName ? 'invalid' : undefined}
                onChange={(event) => setSaveAs(event.target.value)}
              />
            </label>
          </div>
          <p className={badName ? 'error' : 'hint small'}>
            {badName
              ? 'That can’t be used as a folder name.'
              : onStart
                ? 'The text and checksum files are copied there too. You can open other folders meanwhile; you’ll be told when it’s done.'
                : 'The text and checksum files are copied there too, and that folder opens next.'}
          </p>
        </fieldset>
      ) : (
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
                  onChange={(event) => setSubfolder(event.target.value)}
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
          <label className="checkbox">
            <input
              type="radio"
              name="convert-originals"
              checked={choices.originals === 'trash'}
              onChange={() => setOriginals('trash')}
            />
            {deletePermanently ? 'Delete them permanently' : 'Move them to the trash (Recycle Bin)'}
          </label>
          {choices.originals === 'trash' &&
            (deletePermanently ? (
              <p className="warning small">
                Under WSL there’s no Recycle Bin for these files, so the originals that converted
                are deleted and can’t be recovered.
                {choices.format === 'mp3' && ' MP3 is lossy, so no lossless copy will be left.'}
              </p>
            ) : (
              <p className={choices.format === 'mp3' ? 'warning small' : 'hint small'}>
                {choices.format === 'mp3'
                  ? 'MP3 is lossy: once the trash is emptied, only the MP3 files are left.'
                  : 'Only originals that converted are moved; one that can’t go to the trash stays put.'}
              </p>
            ))}
        </fieldset>
      )}

      {state.kind === 'converting' && (
        <div className={styles.progress} role="status">
          <progress max={state.total} value={state.done} />
          <span>
            {converter.cancelling
              ? 'Cancelling…'
              : `${audioCd ? 'Ripping' : 'Converting'} ${state.file ? `${state.file} ` : ''}(${Math.min(state.done + 1, state.total)} of ${state.total})…`}
          </span>
        </div>
      )}
      {state.kind === 'error' && <p className="error">{state.message}</p>}
      {state.kind === 'done' && (
        <div className={styles.results}>
          <p
            role="status"
            className={state.results.every((result) => result.ok) ? 'notice' : 'error'}
          >
            {summary(
              state.results,
              choices.originals === 'subfolder' ? subfolder.trim() : null,
              deletePermanently,
              choices.originals === 'copy' ? saveAs.trim() : null,
              audioCd ? 'Ripped' : 'Converted',
              unit
            )}
          </p>
          {state.results.some((result) => !result.ok) && (
            <ul aria-label="Files not converted" className={styles.failed}>
              {state.results
                .filter((result) => !result.ok)
                .map((result) => (
                  <li key={result.file}>
                    <strong>{result.file}</strong>: {result.error}
                  </li>
                ))}
            </ul>
          )}
        </div>
      )}

      {blocked && state.kind === 'idle' && (
        <p className="hint small">A CD is being ripped. This can start once it’s done.</p>
      )}
      <div className="actions">
        {state.kind === 'done' ? (
          <button type="button" className="primary" onClick={() => onFinished(state.results)}>
            {state.results.some((result) => result.ok) ? 'Show the converted files' : 'Close'}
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
              disabled={blocked || badName || (readOnly && !output)}
              onClick={() => {
                const request = toRequest(folder, files, choices)
                if (onStart) onStart(request)
                else void converter.convert(request)
              }}
            >
              {audioCd ? 'Rip' : 'Convert'} {plural(files.length, unit)}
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
