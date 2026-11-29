import { useState } from 'react'
import type { LookupResult } from '../../shared/types'
import { albumFromLookup, albumProblems, describeTrackCount, type EditableAlbum } from './album'
import { AlbumEditor } from './AlbumEditor'
import { AudioExport } from './AudioExport'
import { ProblemsNote } from './ProblemsNote'
import { ShowFinder } from './ShowFinder'
import { TextExport } from './TextExport'
import { TitlePrompt } from './TitlePrompt'
import styles from './App.module.css'

type ExportMode = 'text' | 'audio'

/**
 * The whole page: the show finder, then, once a show is open, its title, the
 * choice of export, and the album editor with the chosen export (the audio
 * export shows the editor beside the folder's files), plus any title prompt.
 *
 * @returns The page.
 */
export default function App(): React.JSX.Element {
  /** The show as setlist.fm described it. */
  const [result, setResult] = useState<LookupResult | null>(null)
  /** The show as the user has edited it. */
  const [album, setAlbum] = useState<EditableAlbum | null>(null)
  /** Open when the suggested title doesn't fit the format. */
  const [promptOpen, setPromptOpen] = useState(false)
  const [mode, setMode] = useState<ExportMode>('audio')
  /** Changes for each opened show so the audio panel starts fresh. */
  const [lookupId, setLookupId] = useState(0)

  /**
   * Closes the open show (and any title prompt) when a new search starts; the
   * user then chooses what to open.
   */
  function closeShow(): void {
    setResult(null)
    setAlbum(null)
    setPromptOpen(false)
  }

  /**
   * Opens a show the user chose: builds the editable album, using the suggested
   * title if it fits the format and otherwise asking for one, and starts the
   * audio panel fresh.
   *
   * @param next - The show's details and songs from setlist.fm.
   */
  function openShow(next: LookupResult): void {
    const fits = next.titleIssues.length === 0
    setResult(next)
    setAlbum(albumFromLookup(next, fits ? next.suggestedTitle : ''))
    setPromptOpen(!fits)
    setLookupId((n) => n + 1)
  }

  const problems = album ? albumProblems(album) : []

  return (
    <main>
      <h1>Setlist tagger</h1>
      <p className="hint">
        Find a show on setlist.fm, check and edit the details, then save them as an Mp3tag import
        file or write them straight into your audio files (FLAC, MP3, AAC or ALAC).
      </p>

      <ShowFinder onOpen={openShow} onSearch={closeShow} />

      {result && album && (
        <section>
          <div className={styles.album}>
            {album.albumTitle.trim() ? (
              <h2>{album.albumTitle}</h2>
            ) : (
              <h2 className="muted">No album title yet</h2>
            )}
          </div>
          <p className="hint">
            {album.artist} · {describeTrackCount(album.tracks)}
          </p>

          <div className={styles.tabs} role="radiogroup" aria-label="Export as">
            <label className={mode === 'audio' ? styles.selected : ''}>
              <input
                type="radio"
                name="mode"
                checked={mode === 'audio'}
                onChange={() => setMode('audio')}
              />
              Write to audio files
            </label>
            <label className={mode === 'text' ? styles.selected : ''}>
              <input
                type="radio"
                name="mode"
                checked={mode === 'text'}
                onChange={() => setMode('text')}
              />
              Text file for Mp3tag
            </label>
          </div>
          {mode === 'text' ? (
            <>
              <AlbumEditor album={album} onChange={setAlbum} />
              <ProblemsNote problems={problems} />
              <fieldset className="plain" disabled={problems.length > 0}>
                <TextExport request={album} />
              </fieldset>
            </>
          ) : (
            // Writing stays disabled (not unmounted) while there are problems,
            // so a chosen folder isn't lost.
            <AudioExport key={lookupId} album={album} onChange={setAlbum} problems={problems} />
          )}
        </section>
      )}

      {promptOpen && result && album && (
        <TitlePrompt
          initial={result.suggestedTitle}
          issues={result.titleIssues}
          onConfirm={(title) => {
            setAlbum({ ...album, albumTitle: title })
            setPromptOpen(false)
          }}
          onCancel={() => setPromptOpen(false)}
        />
      )}
    </main>
  )
}
