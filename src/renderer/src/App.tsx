import { useState } from 'react'
import type { LookupResult } from '../../shared/setlist-types'
import { albumFromLookup, albumProblems, type EditableAlbum } from './album'
import { AlbumEditor } from './AlbumEditor'
import { AudioExport } from './AudioExport'
import { ShowFinder } from './ShowFinder'
import { TextExport } from './TextExport'
import { TitlePrompt } from './TitlePrompt'

type ExportMode = 'text' | 'audio'

export default function App(): React.JSX.Element {
  /** The show as setlist.fm described it. */
  const [result, setResult] = useState<LookupResult | null>(null)
  /** The show as the user has edited it. */
  const [album, setAlbum] = useState<EditableAlbum | null>(null)
  /** Open when the suggested title doesn't fit the format. */
  const [promptOpen, setPromptOpen] = useState(false)
  const [mode, setMode] = useState<ExportMode>('text')
  /** Changes for each opened show so the audio panel starts fresh. */
  const [lookupId, setLookupId] = useState(0)

  /** A new search closes the open show; the user then chooses what to open. */
  function closeShow(): void {
    setResult(null)
    setAlbum(null)
    setPromptOpen(false)
  }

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
          <div className="album">
            {album.albumTitle.trim() ? (
              <h2>{album.albumTitle}</h2>
            ) : (
              <h2 className="muted">No album title yet</h2>
            )}
          </div>
          <p className="hint">
            {album.artist} · {album.tracks.length} songs
          </p>

          <AlbumEditor album={album} onChange={setAlbum} />

          {problems.length > 0 && (
            <div className="warning" role="status">
              {problems.map((p) => (
                <p key={p}>{p}</p>
              ))}
            </div>
          )}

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
            <label className={mode === 'audio' ? 'selected' : ''}>
              <input
                type="radio"
                name="mode"
                checked={mode === 'audio'}
                onChange={() => setMode('audio')}
              />
              Write to audio files
            </label>
          </div>
          {/* Disabled (not unmounted) while there are problems, so a chosen folder isn't lost. */}
          <fieldset className="plain" disabled={problems.length > 0}>
            {mode === 'text' ? (
              <TextExport request={album} />
            ) : (
              <AudioExport key={lookupId} album={album} />
            )}
          </fieldset>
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
