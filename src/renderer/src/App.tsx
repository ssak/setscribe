// The whole page: the header (folder, rip inbox, help, key, theme), the tags or a
// start panel, the player, and the app's dialogs.

import { useState } from 'react'
import { plural } from '../../shared/text'
import type { ConvertRequest, ConvertResult } from '../../shared/types'
import { ApiKeyPrompt } from './ApiKeyPrompt'
import { ConvertPanel } from './convert/ConvertPanel'
import { RipInbox } from './convert/RipInbox'
import { RipProgress } from './convert/RipProgress'
import { describeFiles, pendingConversions } from './convert/convert-options'
import convertStyles from './convert/ConvertPanel.module.css'
import { useBackgroundConversion } from './convert/useBackgroundConversion'
import { FolderBar, splitPath } from './folder/FolderBar'
import { useFolderFlow } from './folder/useFolderFlow'
import { NO_FILES, nextPlayable } from './editor/pairing'
import { PlayerBar } from './player/PlayerBar'
import { useAudioFolder } from './folder/useAudioFolder'
import { useTrackPlayer } from './player/useTrackPlayer'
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

/**
 * The whole app, tagging first: open a folder and its files' tags show at
 * once, ready to edit. New tags can come from etree or setlist.fm (searched
 * in a dialog), a setlist text file kept with the recording, or be typed by hand;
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
  const apiKey = useApiKeyPrompt()
  const help = useHelpDialog()
  // Rips (and conversions from other folders that can't be written to) run in the background.
  const background = useBackgroundConversion()
  const flow = useFolderFlow({ show, folders, player, background })
  const { finder, textFiles } = flow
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

  /**
   * After converting in place: closes the dialog and shows the new files.
   *
   * @param results - What was converted.
   */
  function finishConversion(results: ConvertResult[]): void {
    setConverting(false)
    void flow.afterConversion(results)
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
  const convertible = folders.folder?.convertible
  const convertProps = {
    files: pending,
    about: convertible?.about,
    deletePermanently: convertible?.deletePermanently,
    readOnly: convertible?.readOnly,
    textFiles: textFiles.map((textFile) => textFile.name),
    onBusyChange: setWriting,
    onFinished: finishConversion,
    blocked: ripping,
    ...(convertible?.readOnly
      ? {
          onStart: (request: ConvertRequest) => {
            setConverting(false)
            background.start(request, Boolean(folders.folder?.audioCd))
          }
        }
      : {})
  }
  /** Opens a folder chosen in the system's folder dialog. */
  const chooseFromPicker = (): void => void flow.chooseFolder(() => window.api.audio.pickFolder())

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
              onOpenRecent={(recentFolder) =>
                void flow.chooseFolder(() => window.api.audio.openRecent(recentFolder))
              }
              onReload={() => void folders.reload()}
            />
          </section>
          <div className={styles.controls}>
            <RipInbox
              running={background.running}
              onShowRunning={() => setShowingRip(true)}
              notices={background.notices}
              onOpen={(notice) => void flow.openConverted(notice.outcome.savedIn!)}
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
                  audioCd={folders.folder.audioCd}
                  {...convertProps}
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
              onSearch={() => flow.setFinding(true)}
              onText={flow.openTextFile}
              searchHint={searchHint}
              textHint={textHint}
            />
          ) : (
            (!folders.folder || rippingThis) && (
              <section aria-label="Start" className={`panel ${styles.welcome}`}>
                <h2>
                  Tag a show
                  <HelpTip topic="start" />
                </h2>
                <p className="muted">
                  <strong>Choose folder</strong> to pick the show. Its files show with the tags they
                  have now. Then fill in new tags from etree, setlist.fm or a setlist text file, or
                  type them yourself, and write them to the files.
                </p>
              </section>
            )
          )}
        </main>

        <PlayerBar player={player} />

        {/* Kept alive while closed, so reopening it comes back to the same search. */}
        <FinderDialog open={flow.finding} onClose={() => flow.setFinding(false)}>
          <ShowFinder
            key={finder.key}
            initial={finder.initial}
            note={finder.note}
            hasKey={Boolean(apiKey.status?.source)}
            onOpen={(found) => {
              flow.openShow(found)
              flow.setFinding(false)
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
              onClose={() => setConverting(false)}
              {...convertProps}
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
