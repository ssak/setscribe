import { useState } from 'react'
import { describeHints, showHints, type ShowHints } from '../../shared/folder-hints'
import { plural } from '../../shared/text'
import type { AudioFolder, LookupResult } from '../../shared/types'
import { albumFromLookup, albumProblems, describeTrackCount, type EditableAlbum } from './album'
import { AlbumEditor } from './AlbumEditor'
import { AudioExport } from './AudioExport'
import { FolderBar, splitPath } from './audio-export/FolderBar'
import { FolderFiles } from './audio-export/FolderFiles'
import { nextPlayable } from './audio-export/pairing'
import { PlayerBar } from './audio-export/PlayerBar'
import { useAudioFolder } from './audio-export/useAudioFolder'
import { useTrackPlayer } from './audio-export/useTrackPlayer'
import { cleanError } from './errors'
import { ProblemsNote } from './ProblemsNote'
import { FolderIcon, SearchIcon } from './icons'
import { ShowFinder } from './ShowFinder'
import { ShowHero } from './ShowHero'
import { StepHeader } from './StepHeader'
import { useTheme } from './theme'
import { ThemeSwitch } from './ThemeSwitch'
import { TextExport } from './TextExport'
import { TitlePrompt } from './TitlePrompt'
import styles from './App.module.css'

type ExportMode = 'text' | 'audio'

/** What the main area shows: the search, or the open show. */
type View = 'find' | 'show'

const NO_FILES: AudioFolder['files'] = []

/** How the show finder starts: fresh, or filled in from a folder. */
interface FinderSetup {
  /** Changes to restart the finder with these values. */
  key: number
  initial?: { band?: string; date?: string }
  autoSearch: boolean
  note?: string
}

/**
 * The whole app: a header with the steps, a sidebar with the folder (its
 * files can be played straight away), and a main area that shows either the
 * search for the show on setlist.fm (filled in from the folder and run) or,
 * once a show is open, the show with the setlist lined up beside the folder's
 * files, ready to write the tags (or save an Mp3tag text file instead).
 * "Change show" goes back to the search without closing the show.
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
  /** Whether the open show or the search is in front. */
  const [view, setView] = useState<View>('find')

  const [theme, setTheme] = useTheme()
  const folders = useAudioFolder()
  const files = folders.folder?.files ?? NO_FILES
  const player = useTrackPlayer((name) => nextPlayable(files, name))
  /** Changes for each folder opened, so the audio panel starts fresh. */
  const [folderId, setFolderId] = useState(0)
  const [folderError, setFolderError] = useState<string | null>(null)
  const [writing, setWriting] = useState(false)
  const [finder, setFinder] = useState<FinderSetup>({ key: 0, autoSearch: false })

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
    setView('show')
  }

  /**
   * Starts the page over for a newly chosen folder: closes any open show and
   * restarts the show finder with only what the folder suggests (an earlier
   * search, typed or suggested, is cleared). If the folder suggests the band
   * or date, the search runs straight away (a single match opens by itself).
   *
   * @param hints - What the folder suggests.
   */
  function resetForFolder(hints: ShowHints): void {
    const known = Boolean(hints.band || hints.date)
    closeShow()
    setFinder((f) => ({
      key: f.key + 1,
      initial: known ? { band: hints.band?.value, date: hints.date?.value } : undefined,
      autoSearch: known,
      note: describeHints(hints) ?? undefined
    }))
  }

  /**
   * Opens a folder (from the picker or the recent menu). The page starts over
   * with just this folder: any open show is closed, its files are shown, and
   * the search is filled in from it and run. Nothing happens if the picker is
   * cancelled; errors are shown.
   *
   * @param get - Fetches the folder, or null if the user cancelled.
   * @returns Resolves when the folder is open (or the picker was cancelled).
   */
  async function chooseFolder(get: () => Promise<AudioFolder | null>): Promise<void> {
    try {
      const opened = await folders.open(get)
      if (!opened) return
      player.stop()
      setFolderError(null)
      setFolderId((n) => n + 1)
      resetForFolder(showHints(splitPath(opened.folder).name, opened.files))
    } catch (err) {
      setFolderError(cleanError(err))
    }
  }

  const problems = album ? albumProblems(album) : []
  const playback = { file: player.file, playing: player.playing, onToggle: player.toggle }

  const folderName = folders.folder ? splitPath(folders.folder.folder).name : ''
  const showing = Boolean(album) && view === 'show'

  return (
    <div className={styles.app}>
      <StepHeader
        folder={{
          label: 'Folder',
          detail: folderName || 'Choose the show’s files',
          done: files.length > 0
        }}
        show={{
          label: 'Show',
          detail: album ? `${album.artist} · ${album.date}` : 'Find it on setlist.fm',
          done: Boolean(album)
        }}
        tag={{
          label: 'Tags',
          detail: !album
            ? 'Line up and write'
            : problems.length > 0
              ? plural(problems.length, 'thing') + ' to fix'
              : 'Ready to write',
          done: Boolean(album) && problems.length === 0
        }}
      >
        <ThemeSwitch theme={theme} onChange={setTheme} />
      </StepHeader>

      <div className={styles.shell}>
        <aside className={styles.sidebar} aria-label="Library">
          <section aria-label="Audio folder" className={styles.sideSection}>
            <h2 className="panel-title">
              <FolderIcon /> Folder
            </h2>
            <FolderBar
              folder={folders.folder}
              recent={folders.recent}
              disabled={writing}
              onChoose={() => void chooseFolder(() => window.api.audio.pickFolder())}
              onOpenRecent={(f) => void chooseFolder(() => window.api.audio.openRecent(f))}
            />
            {folderError && <p className="error">{folderError}</p>}
            {folders.folder && files.length === 0 && (
              <p className="error">
                There are no audio files (FLAC, MP3, AAC, M4A) in that folder.
              </p>
            )}
          </section>

          {/* Before a show is open, the folder's files are listed here to play. */}
          {!album && files.length > 0 && (
            <section aria-label="Files" className={styles.sideSection}>
              <h2 className="panel-title">
                <FolderIcon /> Files
              </h2>
              <FolderFiles files={files} playback={playback} />
            </section>
          )}
        </aside>

        <main className={styles.content}>
          {/* Kept mounted while a show is open, so "Change show" comes back to the same search. */}
          <section aria-label="Find the show" hidden={showing}>
            {album && (
              <div className="actions">
                <button type="button" onClick={() => setView('show')}>
                  ← Back to {album.albumTitle.trim() || 'the open show'}
                </button>
              </div>
            )}
            <div className="panel">
              <h2 className="panel-title">
                <SearchIcon /> Find the show
              </h2>
              <ShowFinder
                key={finder.key}
                initial={finder.initial}
                autoSearch={finder.autoSearch}
                note={finder.note}
                onOpen={openShow}
                onSearch={closeShow}
              />
            </div>
          </section>

          {result && album && (
            <section aria-label="Album" hidden={!showing} className={styles.album}>
              <ShowHero
                show={result.show}
                artist={album.artist}
                date={album.date}
                title={album.albumTitle}
                trackCount={describeTrackCount(album.tracks)}
                onChangeShow={() => setView('find')}
              />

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
                // A new show or folder starts the panel fresh; writing stays
                // disabled (not unmounted) while there are problems.
                <AudioExport
                  key={`${lookupId}:${folderId}`}
                  album={album}
                  onChange={setAlbum}
                  problems={problems}
                  folder={folders.folder}
                  playback={playback}
                  onStopPlayback={player.stop}
                  onRefreshPlayback={player.refresh}
                  onRescan={folders.rescan}
                  onWritingChange={setWriting}
                />
              )}
            </section>
          )}
        </main>
      </div>

      <PlayerBar
        file={player.file}
        playing={player.playing}
        error={player.error}
        bindAudio={player.bindAudio}
        events={player.events}
        autoNext={player.autoNext}
        hasNext={player.hasNext}
        onAutoNext={player.setAutoNext}
        onToggle={() => {
          if (player.file) player.toggle(player.file)
        }}
        onSkip={player.skip}
        onNext={player.playNext}
        onStop={player.stop}
      />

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
    </div>
  )
}
