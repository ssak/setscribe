import { useState } from 'react'
import { describeHints, showHints, type ShowHints } from '../../shared/folder-hints'
import type { AudioFolder } from '../../shared/types'
import type { EditableAlbum } from './album'
import { albumProblems, lookupFromFiles, lookupFromText, rankSetlistFiles } from './album'
import { AlbumPanel, type ExportMode } from './AlbumPanel'
import { ApiKeyPrompt } from './ApiKeyPrompt'
import { FolderBar, splitPath } from './audio-export/FolderBar'
import { FolderFiles } from './audio-export/FolderFiles'
import { NO_FILES, nextPlayable } from './audio-export/pairing'
import { PlayerBar } from './audio-export/PlayerBar'
import { useAudioFolder } from './audio-export/useAudioFolder'
import { useTrackPlayer } from './audio-export/useTrackPlayer'
import { cleanError } from './errors'
import { HelpContext, useHelpDialog } from './help'
import { HelpDialog } from './HelpDialog'
import { HelpTip } from './HelpTip'
import { FolderIcon, HelpIcon, KeyIcon, SearchIcon } from './icons'
import { ShowFinder } from './ShowFinder'
import { describeSteps, StepHeader } from './StepHeader'
import { useTheme } from './theme'
import { useApiKeyPrompt } from './useApiKeyPrompt'
import { ThemeSwitch } from './ThemeSwitch'
import { TitlePrompt } from './TitlePrompt'
import { useOpenShow } from './useOpenShow'
import styles from './App.module.css'

/** How the show finder starts: fresh, or filled in from a folder. */
interface FinderSetup {
  /** Changes to restart the finder with these values. */
  key: number
  initial?: { band?: string; date?: string }
  note?: string
}

/**
 * The whole app: a header with the steps, a sidebar with the folder (its
 * files can be played straight away), and a main area that shows either the
 * search for the show on setlist.fm (filled in from the folder) or,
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
  const [writing, setWriting] = useState(false)
  const [finder, setFinder] = useState<FinderSetup>({ key: 0 })
  const apiKey = useApiKeyPrompt()
  /** The album as it was last written in full; the steps start over while it's unchanged. */
  const [written, setWritten] = useState<EditableAlbum | null>(null)
  const help = useHelpDialog()

  /**
   * Starts the page over for a newly chosen folder: closes any open show and
   * restarts the show finder with only what the folder suggests (an earlier
   * search, typed or suggested, is cleared). Nothing is searched until Find
   * shows is clicked.
   *
   * @param hints - What the folder suggests.
   */
  function resetForFolder(hints: ShowHints): void {
    const known = Boolean(hints.band || hints.date)
    show.close()
    setFinder((f) => ({
      key: f.key + 1,
      initial: known ? { band: hints.band?.value, date: hints.date?.value } : undefined,
      note: describeHints(hints) ?? undefined
    }))
  }

  /**
   * Opens a folder (from the picker or the recent menu). The page starts over
   * with just this folder: any open show is closed, its files are shown, and
   * the search is filled in from it (but not run). Nothing happens if the picker is
   * cancelled; errors are shown (by the folder bar, from `folders.error`).
   *
   * @param get - Fetches the folder, or null if the user cancelled.
   * @returns Resolves when the folder is open (or the picker was cancelled).
   */
  async function chooseFolder(get: () => Promise<AudioFolder | null>): Promise<void> {
    const opened = await folders.open(get)
    if (!opened) return
    player.stop()
    resetForFolder(showHints(splitPath(opened.folder).name, opened.files))
  }

  /**
   * Asks for the setlist text file, with the most likely one in the folder
   * selected, and opens the show it describes.
   *
   * @returns Why the chosen file can't be used, if it can't.
   */
  async function useTextFile(): Promise<string | undefined> {
    try {
      const chosen = await window.api.audio.pickSetlist(textFiles[0]?.name ?? null)
      if (!chosen) return undefined
      if (chosen.setlist.tracks.length === 0) return `${chosen.name} doesn’t list a setlist.`
      show.open(lookupFromText(folderName, files, chosen))
      return undefined
    } catch (err) {
      return cleanError(err)
    }
  }

  const playback = { file: player.file, playing: player.playing, onToggle: player.toggle }
  const folderName = folders.folder ? splitPath(folders.folder.folder).name : ''
  const textFiles = rankSetlistFiles(folders.folder?.setlists ?? [], files.length)
  const steps = describeSteps({
    folderName,
    fileCount: files.length,
    show: album,
    problemCount: album ? albumProblems(album).length : 0,
    finished: album !== null && album === written
  })

  return (
    <HelpContext.Provider value={help.show}>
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
                onClick={() => help.show()}
              >
                <HelpIcon />
              </button>
              <button
                type="button"
                className="header-control"
                aria-label="setlist.fm API key"
                title="setlist.fm API key"
                onClick={() => apiKey.ask('change')}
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
                onReload={() => void folders.reload()}
              />
              {folders.error && <p className="error">{folders.error}</p>}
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
                  onEditTags={() => show.open(lookupFromFiles(folderName, files))}
                  editTagsBlocked={
                    !folders.folder
                      ? 'Choose a folder first: Edit tags edits the tags its files already have.'
                      : files.length === 0
                        ? 'There are no audio files in this folder to edit.'
                        : undefined
                  }
                  onUseText={useTextFile}
                  useTextBlocked={
                    !folders.folder
                      ? 'Choose a folder first: Use text file reads the setlist from a text file in it.'
                      : files.length === 0
                        ? 'There are no audio files in this folder to tag.'
                        : undefined
                  }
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
                  resetKey={`${show.lookupId}:${folders.openId}`}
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

        {apiKey.prompt && (
          <ApiKeyPrompt
            reason={apiKey.prompt}
            status={apiKey.status}
            onDone={apiKey.done}
            onCancel={apiKey.cancel}
          />
        )}

        {help.open && <HelpDialog topic={help.open.topic} onClose={help.close} />}
      </div>
    </HelpContext.Provider>
  )
}
