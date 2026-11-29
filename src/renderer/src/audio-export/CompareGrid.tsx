import { TAG_FIELDS, existingValue, otherTags, type TagKey } from '../../../shared/tag-fields'
import { plural } from '../../../shared/text'
import type { AudioFileInfo, AudioWriteResult } from '../../../shared/types'
import type { EditableTrack } from '../album'
import { CompareCell } from './CompareCell'
import { PlayIcon } from './PlayIcon'
import type { PairedRow, Row } from './pairing'
import { TriStateCheckbox } from './TriStateCheckbox'
import type { Cell, FieldSelection } from './useFieldSelection'
import styles from './AudioExport.module.css'

interface Props {
  rows: Row[]
  paired: PairedRow[]
  tracks: EditableTrack[]
  dupes: Set<number>
  selection: FieldSelection
  writing: boolean
  resultFor: (file: string) => AudioWriteResult | undefined
  onChooseSong: (file: string, trackId: number | null) => void
  /** The file loaded in the player, and whether it's playing. */
  nowPlaying: { file: string | null; playing: boolean }
  onTogglePlay: (file: string) => void
}

/**
 * Describes the track number a file was found to have.
 *
 * @param f - The file.
 * @returns e.g. "d1 t3" or "t3", or "—" if it has none.
 */
function describeNumber(f: AudioFileInfo): string {
  if (f.trackNumber === undefined) return '—'
  return `${f.discNumber !== undefined ? `d${f.discNumber} ` : ''}t${f.trackNumber}`
}

/**
 * The comparison grid: one row per file (its pairing, details and other
 * tags) and one column per field, each column with a "select all" box.
 *
 * @param props - The component's props.
 * @param props.rows - Every file's row.
 * @param props.paired - The rows paired with a song.
 * @param props.tracks - The album's tracks, for the song pickers.
 * @param props.dupes - Track ids given to more than one file.
 * @param props.selection - Which fields are ticked.
 * @param props.writing - Whether a write is in progress (everything is locked).
 * @param props.resultFor - The last write's result for a file.
 * @param props.onChooseSong - Called when a file's song picker changes.
 * @param props.nowPlaying - The file loaded in the player, and whether it's playing.
 * @param props.onTogglePlay - Called when a file's play button is clicked.
 * @returns The grid.
 */
export function CompareGrid({
  rows,
  paired,
  tracks,
  dupes,
  selection,
  writing,
  resultFor,
  onChooseSong,
  nowPlaying,
  onTogglePlay
}: Props): React.JSX.Element {
  /**
   * Lists one field's cells across every paired file.
   *
   * @param key - Field key.
   * @returns The cells.
   */
  const column = (key: TagKey): Cell[] => paired.map((r) => ({ file: r.file.name, key }))

  return (
    <div className={styles.gridScroll}>
      <table className={styles.compare}>
        <thead>
          <tr>
            <th className={styles.fileCol}>File → song</th>
            {TAG_FIELDS.map(({ key, label }) => {
              const cells = column(key)
              const n = selection.count(cells)
              return (
                <th key={key}>
                  <label className="checkbox">
                    <TriStateCheckbox
                      label={`Select all ${label}`}
                      checked={cells.length > 0 && n === cells.length}
                      indeterminate={n > 0}
                      disabled={writing || cells.length === 0}
                      onChange={(on) => selection.set(cells, on)}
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
              <tr key={file.name} className={r.newTags ? '' : styles.unpaired}>
                <td className={styles.fileCol}>
                  <div className="path">
                    {(() => {
                      const isPlaying = nowPlaying.file === file.name && nowPlaying.playing
                      return (
                        <button
                          type="button"
                          className={styles.play}
                          disabled={!!file.error}
                          aria-label={`${isPlaying ? 'Pause' : 'Play'} ${file.name}`}
                          aria-pressed={isPlaying}
                          onClick={() => onTogglePlay(file.name)}
                        >
                          <PlayIcon playing={isPlaying} />
                        </button>
                      )
                    })()}
                    {file.name}
                  </div>
                  {file.error && <div className="error small">Can’t read: {file.error}</div>}
                  <div className="muted small">
                    {file.codec && <span className={styles.codec}>{file.codec}</span>}
                    {describeNumber(file)}
                    {file.numberSource && ` (${file.numberSource === 'tag' ? 'tag' : 'name'})`}
                  </div>
                  {file.note && <div className={`${styles.warnText} small`}>{file.note}</div>}
                  <select
                    value={r.track?.id ?? ''}
                    disabled={writing || !!file.error}
                    className={r.track && dupes.has(r.track.id) ? 'invalid' : ''}
                    aria-label={`Song for ${file.name}`}
                    onChange={(e) =>
                      onChooseSong(file.name, e.target.value === '' ? null : Number(e.target.value))
                    }
                  >
                    <option value="">— don’t tag —</option>
                    {tracks.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.track}. {t.title || '(untitled)'} (disc {t.disc})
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
                {TAG_FIELDS.map(({ key, label }) => (
                  <CompareCell
                    key={key}
                    file={file.name}
                    label={label}
                    existing={existingValue(file.tags, key)}
                    next={r.newTags?.[key]}
                    selected={selection.isSelected(file.name, key)}
                    disabled={writing}
                    onToggle={(on) => selection.set([{ file: file.name, key }], on)}
                  />
                ))}
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
