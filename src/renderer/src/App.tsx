import { useEffect, useState } from 'react'
import { describeHints, showHints, type ShowHints } from '../../shared/folder-hints'
import type { ApiKeyStatus, AudioFolder } from '../../shared/types'
import type { EditableAlbum } from './album'
import { albumProblems } from './album'
import { AlbumPanel, type ExportMode } from './AlbumPanel'
import { ApiKeyPrompt, type KeyPromptReason } from './ApiKeyPrompt'
import { FolderBar, splitPath } from './audio-export/FolderBar'
import { FolderFiles } from './audio-export/FolderFiles'
import { nextPlayable } from './audio-export/pairing'
import { PlayerBar } from './audio-export/PlayerBar'
import { useAudioFolder } from './audio-export/useAudioFolder'
import { useTrackPlayer } from './audio-export/useTrackPlayer'
import { cleanError } from './errors'
import { HelpContext, type HelpTopic } from './help'
import { HelpDialog } from './HelpDialog'
import { HelpTip } from './HelpTip'
import { FolderIcon, HelpIcon, KeyIcon, SearchIcon } from './icons'
import { ShowFinder } from './ShowFinder'
import { describeSteps, StepHeader } from './StepHeader'
import { useTheme } from './theme'
import { ThemeSwitch } from './ThemeSwitch'
import { TitlePrompt } from './TitlePrompt'
import { useOpenShow } from './useOpenShow'
import styles from './App.module.css'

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
  const show = useOpenShow()
  const { result, album } = show
  const [mode, setMode] = useState<ExportMode>('audio')
  const [theme, setTheme] = useTheme()
  const folders = useAudioFolder()
  const files = folders.folder?.files ?? NO_FILES
  const player = useTrackPlayer((name) => nextPlayable(files, name))
  /** Changes for each folder opened, so the audio panel starts fresh. */
  const [folderId, setFolderId] = useState(0)
  const [folderError, setFolderError] = useState<string | null>(null)
  const [writing, setWriting] = useState(false)
  const [finder, setFinder] = useState<FinderSetup>({ key: 0, autoSearch: false })
  const [keyStatus, setKeyStatus] = useState<ApiKeyStatus | null>(null)
  const [keyPrompt, setKeyPrompt] = useState<KeyPromptReason | null>(null)
  /** The album as it was last written in full; the steps start over while it's unchanged. */
  const [written, setWritten] = useState<EditableAlbum | null>(null)
  /** Help, when open: at a section, or at the top. */
  const [help, setHelp] = useState<{ topic?: HelpTopic } | null>(null)

  // F1 opens help, as in most desktop apps.
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== 'F1') return
      e.preventDefault()
      setHelp((open) => open ?? {})
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // Ask for a setlist.fm API key at the start if there's none, and whenever
  // the main process needs one (none, or the saved one was rejected). An open
  // dialog isn't replaced.
  useEffect(() => {
    let live = true
    void window.api.key.status().then((status) => {
      if (!live) return
      setKeyStatus(status)
      if (!status.source) setKeyPrompt((open) => open ?? 'missing')
    })
    const unsubscribe = window.api.key.onNeeded((reason) => setKeyPrompt((open) => open ?? reason))
    return () => {
      live = false
      unsubscribe()
    }
  }, [])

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
    show.close()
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

  /**
   * Reads the open folder's files again (e.g. after they were changed in
   * another program), keeping the open show, its line-up and the search.
   * Errors are shown.
   *
   * @returns Resolves when the folder has been read.
   */
  async function reloadFolder(): Promise<void> {
    try {
      await folders.rescan()
      setFolderError(null)
    } catch (err) {
      setFolderError(cleanError(err))
    }
  }

  const playback = { file: player.file, playing: player.playing, onToggle: player.toggle }
  const steps = describeSteps({
    folderName: folders.folder ? splitPath(folders.folder.folder).name : '',
    fileCount: files.length,
    show: album,
    problemCount: album ? albumProblems(album).length : 0,
    finished: album !== null && album === written
  })

  return (
    <HelpContext.Provider value={(topic) => setHelp({ topic })}>
      <div className={styles.app}>
        <StepHeader
          {...steps}
          controls={
            <>
              <button
                type="button"
                className="header-control"
                aria-label="Help"
                title="Help (F1)"
                onClick={() => setHelp({})}
              >
                <HelpIcon />
              </button>
              <button
                type="button"
                className="header-control"
                aria-label="setlist.fm API key"
                title="setlist.fm API key"
                onClick={() => setKeyPrompt('change')}
              >
                <KeyIcon />
              </button>
              <ThemeSwitch theme={theme} onChange={setTheme} />
            </>
          }
        />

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
                onReload={() => void reloadFolder()}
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
            <section aria-label="Find the show" hidden={show.showing}>
              {album && (
                <div className="actions">
                  <button type="button" onClick={() => show.setView('show')}>
                    ← Back to {album.albumTitle.trim() || 'the open show'}
                  </button>
                </div>
              )}
              <div className="panel">
                <h2 className="panel-title">
                  <SearchIcon /> Find the show
                  <HelpTip topic="start" />
                </h2>
                <ShowFinder
                  key={finder.key}
                  initial={finder.initial}
                  autoSearch={finder.autoSearch}
                  note={finder.note}
                  onOpen={show.open}
                  onSearch={show.close}
                />
              </div>
            </section>

            {result && album && (
              <section aria-label="Album" hidden={!show.showing} className={styles.album}>
                <AlbumPanel
                  result={result}
                  album={album}
                  onChange={show.setAlbum}
                  mode={mode}
                  onMode={setMode}
                  folder={folders.folder}
                  resetKey={`${show.lookupId}:${folderId}`}
                  player={player}
                  playback={playback}
                  onRescan={folders.rescan}
                  onWritingChange={setWriting}
                  onWritten={() => setWritten(album)}
                  onChangeShow={() => show.setView('find')}
                />
              </section>
            )}
          </main>
        </div>

        <PlayerBar player={player} />

        {show.promptOpen && result && (
          <TitlePrompt
            initial={result.suggestedTitle}
            issues={result.titleIssues}
            onConfirm={show.confirmTitle}
            onCancel={show.dismissPrompt}
          />
        )}

        {keyPrompt && (
          <ApiKeyPrompt
            reason={keyPrompt}
            status={keyStatus}
            onDone={(status) => {
              setKeyStatus(status)
              setKeyPrompt(null)
            }}
            onCancel={() => setKeyPrompt(null)}
          />
        )}

        {help && <HelpDialog topic={help.topic} onClose={() => setHelp(null)} />}
      </div>
    </HelpContext.Provider>
  )
}
