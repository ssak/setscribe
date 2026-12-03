import { useEffect, useEffectEvent, useState } from 'react'
import { commonTag, describeHints, shnidHint, showHints } from '../../shared/folder-hints'
import { plural } from '../../shared/text'
import type {
  AudioFileInfo,
  AudioFolder,
  ConvertRequest,
  ConvertResult,
  LookupResult
} from '../../shared/types'
import { lookupFromFiles, lookupFromText, rankSetlistFiles } from './sources'
import { ApiKeyPrompt } from './ApiKeyPrompt'
import { ConvertPanel } from './convert/ConvertPanel'
import { RipInbox } from './convert/RipInbox'
import { RipProgress } from './convert/RipProgress'
import { describeFiles, pendingConversions } from './convert/convert-options'
import convertStyles from './convert/ConvertPanel.module.css'
import { useBackgroundConversion } from './convert/useBackgroundConversion'
import { FolderBar, splitPath } from './folder/FolderBar'
import { NO_FILES, nextPlayable } from './editor/pairing'
import { PlayerBar } from './player/PlayerBar'
import { useAudioFolder } from './folder/useAudioFolder'
import { useTrackPlayer } from './player/useTrackPlayer'
import { cleanError } from './errors'
import { FinderDialog } from './finder/FinderDialog'
import { HelpContext, useHelpDialog } from './help'
import { HelpDialog } from './HelpDialog'
import { HelpTip } from './HelpTip'
import { Modal } from './Modal'
import { FolderIcon, HelpIcon, KeyIcon } from './icons'
import { ShowFinder } from './finder/ShowFinder'
import { TagEditor } from './editor/TagEditor'
import { useTheme } from './theme'
import { ThemeSwitch } from './ThemeSwitch'
import { TitlePrompt } from './finder/TitlePrompt'
import { useApiKeyPrompt } from './useApiKeyPrompt'
import { useOpenShow } from './finder/useOpenShow'
import styles from './App.module.css'

/** How the show finder starts: fresh, or filled in from a folder. */
interface FinderSetup {
  /** Changes to restart the finder with these values. */
  key: number
  initial?: { band?: string; date?: string; shnid?: number }
  note?: string
}

/**
 * The whole app, tagging first: open a folder and its files' tags show at
 * once, ready to edit. New tags can come from setlist.fm (searched in a
 * dialog), a setlist text file kept with the recording, or be typed by hand;
 * values every file shares are edited once; Review & write writes them (and
 * renames the files, or saves an Mp3tag text file instead).
 *
 * @returns The page.
 */
export default function App(): React.JSX.Element {
  const show = useOpenShow()
  const { result, album } = show
  const [theme, setTheme] = useTheme()
  const folders = useAudioFolder()
  const files = folders.folder?.files ?? NO_FILES
  const player = useTrackPlayer((name) => nextPlayable(files, name))
  const [writing, setWriting] = useState(false)
  const [finder, setFinder] = useState<FinderSetup>({ key: 0 })
  const [finding, setFinding] = useState(false)
  const apiKey = useApiKeyPrompt()
  const help = useHelpDialog()
  // Rips (and conversions from other folders that can't be written to) run in the background.
  const background = useBackgroundConversion()
  const ripping = background.running !== null
  const [showingRip, setShowingRip] = useState(false)
  // While the open folder is being ripped, its progress is in the inbox and the start panel shows.
  const rippingThis =
    folders.folder !== null && background.running?.folder === folders.folder.folder
  // The progress dialog goes with the rip, so the next one doesn't open it.
  if (showingRip && !ripping) setShowingRip(false)

  const folderName = folders.folder ? splitPath(folders.folder.folder).name : ''
  // Files that can't be tagged until they're converted (SHN, APE…).
  const pending = folders.folder ? pendingConversions(folders.folder) : []
  const [converting, setConverting] = useState(false)
  const textFiles = rankSetlistFiles(folders.folder?.setlists ?? [], files.length)

  /**
   * Opens a show from setlist.fm or a text file. Neither knows the genre, so
   * the one the folder's files share is kept (an empty genre would remove it).
   *
   * @param found - The show.
   * @param list - The folder's files (when they've just changed).
   */
  function openShow(found: LookupResult, list: AudioFileInfo[] = files): void {
    const genre = found.genre ?? commonTag(list, ['GENRE'])
    show.open(genre ? { ...found, genre } : found)
  }

  /**
   * Shows a folder's own tags, ready to edit (or nothing, without files).
   *
   * @param name - The folder's name.
   * @param list - Its files.
   */
  function openOwnTags(name: string, list: AudioFileInfo[]): void {
    if (list.length > 0) show.open(lookupFromFiles(name, list))
    else show.close()
  }

  /**
   * Opens a folder (from the picker or the recent menu): its files' own tags
   * show straight away, and the setlist.fm search is filled in from what the
   * folder suggests (but not run). Nothing happens if the picker is
   * cancelled; errors are shown (from `folders.error`).
   *
   * @param get - Fetches the folder, or null if the user cancelled.
   * @returns Resolves when the folder is open (or the picker was cancelled).
   */
  async function chooseFolder(get: () => Promise<AudioFolder | null>): Promise<void> {
    const opened = await folders.open(get)
    if (!opened) return
    player.stop()
    const name = splitPath(opened.folder).name
    fillSearch(name, opened)
    openOwnTags(name, opened.files)
  }

  /**
   * Fills the search in from what the folder suggests (but doesn't run it):
   * the band and date, and the recording's shnid.
   *
   * @param name - The folder's name.
   * @param folder - The folder as read.
   */
  function fillSearch(name: string, folder: AudioFolder): void {
    const hints = {
      ...showHints(name, folder.files),
      shnid: shnidHint(
        name,
        (folder.setlists ?? []).map((s) => s.name)
      )
    }
    const known = Boolean(hints.band || hints.date || hints.shnid)
    setFinder((f) => ({
      key: f.key + 1,
      initial: known
        ? { band: hints.band?.value, date: hints.date?.value, shnid: hints.shnid?.value }
        : undefined,
      note: describeHints(hints) ?? undefined
    }))
  }

  /**
   * After converting in place: reads the folder again and shows the new files.
   *
   * @param results - What was converted.
   */
  async function finishConversion(results: ConvertResult[]): Promise<void> {
    setConverting(false)
    const updated = await folders.rescan().catch(() => null)
    if (updated)
      showConverted(
        updated,
        results.some((r) => r.ok)
      )
  }

  /**
   * Shows a folder's newly converted files. Files converted from SHN and the
   * like have no tags, so the tags come from a text file in the folder that
   * lists the tracks (the best fit, as Open text file would select) or,
   * without one, the setlist.fm search opens, filled in from the folder's
   * name but not run.
   *
   * @param folder - The folder, as read after converting.
   * @param anyConverted - True if any file converted.
   */
  function showConverted(folder: AudioFolder, anyConverted: boolean): void {
    const name = splitPath(folder.folder).name
    const [best] = rankSetlistFiles(folder.setlists ?? [], folder.files.length)
    if (best && folder.files.length > 0) {
      openShow(lookupFromText(name, folder.files, best), folder.files)
      return
    }
    openOwnTags(name, folder.files)
    if (anyConverted && folder.files.length > 0) {
      fillSearch(name, folder)
      setFinding(true)
    }
  }

  /**
   * Opens the folder a background conversion (a rip) saved its files in,
   * ready to tag, and removes its notice.
   *
   * @param path - The folder's path.
   */
  async function openConverted(path: string): Promise<void> {
    const opened = await folders.open(() => window.api.audio.openRecent(path))
    if (!opened) return
    background.dismissFolder(path)
    player.stop()
    fillSearch(splitPath(path).name, opened)
    showConverted(opened, true)
  }

  // A finished rip's system notification was clicked.
  const onOpenConverted = useEffectEvent((path: string) => void openConverted(path))
  useEffect(() => window.api.audio.onOpenConverted(onOpenConverted), [])

  /**
   * Fills in the tags from a setlist text file: the most likely one in the
   * folder straight away, or the one chosen in a file picker (with the most
   * likely one selected) when asked to choose or when there's none.
   *
   * @param choose - True to pick the file, even when one is likely.
   * @returns Why the chosen file can't be used, if it can't.
   */
  async function useTextFile(choose = false): Promise<string | undefined> {
    if (!choose && textFiles[0]) {
      openShow(lookupFromText(folderName, files, textFiles[0]))
      return undefined
    }
    try {
      const chosen = await window.api.audio.pickSetlist(textFiles[0]?.name ?? null)
      if (!chosen) return undefined
      if (chosen.setlist.tracks.length === 0) return `${chosen.name} doesn’t list a setlist.`
      openShow(lookupFromText(folderName, files, chosen))
      return undefined
    } catch (err) {
      return cleanError(err)
    }
  }

  const playback = { file: player.file, playing: player.playing, onToggle: player.toggle }
  const searchHint = finder.initial
    ? `${[
        finder.initial.band,
        finder.initial.date,
        finder.initial.shnid && `shnid ${finder.initial.shnid}`
      ]
        .filter(Boolean)
        .join(' · ')}, from the folder.`
    : undefined
  const textHint = textFiles[0]
    ? `Opens ${textFiles[0].name}, which lists ${plural(textFiles[0].setlist.tracks.length, 'track')}.`
    : undefined
  // A folder that can't be written to (a CD) is converted in the background;
  // while that runs, no other conversion can start.
  const backgroundProps = {
    blocked: ripping,
    ...(folders.folder?.convertible?.readOnly
      ? {
          onStart: (request: ConvertRequest) => {
            setConverting(false)
            background.start(request, Boolean(folders.folder?.audioCd))
          }
        }
      : {})
  }
  const chooseFromPicker = (): void => void chooseFolder(() => window.api.audio.pickFolder())

  return (
    <HelpContext.Provider value={help.show}>
      <div className={styles.app}>
        <header className={styles.header}>
          <div className={styles.brand}>
            <span className={styles.logo} aria-hidden="true">
              <span />
              <span />
              <span />
              <span />
            </span>
            <h1>SetScribe</h1>
          </div>
          <section aria-label="Audio folder" className={styles.folder}>
            {folders.folder && (
              <span className={styles.folderName}>
                <FolderIcon /> {folderName}
              </span>
            )}
            <FolderBar
              folder={folders.folder}
              recent={folders.recent}
              disabled={writing}
              onChoose={chooseFromPicker}
              onOpenRecent={(f) => void chooseFolder(() => window.api.audio.openRecent(f))}
              onReload={() => void folders.reload()}
            />
          </section>
          <div className={styles.controls}>
            <RipInbox
              running={background.running}
              onShowRunning={() => setShowingRip(true)}
              notices={background.notices}
              onOpen={(notice) => void openConverted(notice.outcome.savedIn!)}
              onDismiss={background.dismiss}
            />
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
          </div>
        </header>

        <main className={styles.content}>
          {folders.error && <p className="error">{folders.error}</p>}
          {folders.folder &&
            files.length === 0 &&
            (rippingThis ? null : pending.length > 0 ? (
              <section aria-label="Convert files" className={`panel ${styles.welcome}`}>
                <h2>
                  {folders.folder.audioCd
                    ? 'Rip the CD to FLAC, MP3 or WAV'
                    : 'Convert to FLAC or MP3'}
                  <HelpTip topic="convert" />
                </h2>
                <ConvertPanel
                  key={folders.openId}
                  folder={folders.folder.folder}
                  files={pending}
                  about={folders.folder.convertible?.about}
                  deletePermanently={folders.folder.convertible?.deletePermanently}
                  readOnly={folders.folder.convertible?.readOnly}
                  audioCd={folders.folder.audioCd}
                  textFiles={textFiles.map((t) => t.name)}
                  onBusyChange={setWriting}
                  onFinished={(results) => void finishConversion(results)}
                  {...backgroundProps}
                />
              </section>
            ) : (
              <p className="error">
                {folders.folder.audioCd
                  ? 'These .cda files stand for an audio CD’s tracks; SetScribe can rip them only on Windows.'
                  : 'There are no audio files (FLAC, MP3, AAC, M4A) in that folder.'}
              </p>
            ))}
          {files.length > 0 && pending.length > 0 && (
            <p className={`notice ${styles.convertNote}`}>
              {describeFiles(pending)} here can’t be played or tagged until they’re converted.{' '}
              <button type="button" disabled={writing} onClick={() => setConverting(true)}>
                Convert…
              </button>
            </p>
          )}

          {result && album && folders.folder ? (
            <TagEditor
              key={`${show.lookupId}:${folders.openId}`}
              result={result}
              album={album}
              onChange={show.setAlbum}
              folder={folders.folder}
              playback={playback}
              player={player}
              onRescan={async () => void (await folders.rescan())}
              onWritingChange={setWriting}
              onSearch={() => setFinding(true)}
              onText={useTextFile}
              searchHint={searchHint}
              textHint={textHint}
            />
          ) : (
            (!folders.folder || rippingThis) && (
              <section aria-label="Start" className={`panel ${styles.welcome}`}>
                <h2>
                  Open a show’s folder to see its tags
                  <HelpTip topic="start" />
                </h2>
                <p className="muted">
                  Use <strong>Choose folder…</strong> at the top. Its files’ tags show straight
                  away; then fill in new ones from setlist.fm, from a setlist text file kept with
                  the recording, or by hand, and write them.
                </p>
              </section>
            )
          )}
        </main>

        <PlayerBar player={player} />

        {/* Kept alive while closed, so reopening it comes back to the same search. */}
        <FinderDialog open={finding} onClose={() => setFinding(false)}>
          <ShowFinder
            key={finder.key}
            initial={finder.initial}
            note={finder.note}
            hasKey={Boolean(apiKey.status?.source)}
            onOpen={(found) => {
              openShow(found)
              setFinding(false)
            }}
          />
        </FinderDialog>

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

        {converting && folders.folder && pending.length > 0 && (
          <Modal
            title="Convert to FLAC or MP3"
            className={convertStyles.dialog}
            onCancel={() => {
              if (!writing) setConverting(false)
            }}
          >
            <ConvertPanel
              folder={folders.folder.folder}
              files={pending}
              about={folders.folder.convertible?.about}
              deletePermanently={folders.folder.convertible?.deletePermanently}
              readOnly={folders.folder.convertible?.readOnly}
              textFiles={textFiles.map((t) => t.name)}
              onBusyChange={setWriting}
              onFinished={(results) => void finishConversion(results)}
              onClose={() => setConverting(false)}
              {...backgroundProps}
            />
          </Modal>
        )}

        {showingRip && background.running && (
          <RipProgress
            running={background.running}
            onCancel={background.cancel}
            onClose={() => setShowingRip(false)}
          />
        )}

        {help.open && <HelpDialog topic={help.open.topic} onClose={help.close} />}
      </div>
    </HelpContext.Provider>
  )
}
