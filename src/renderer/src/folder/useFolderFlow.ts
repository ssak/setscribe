// Opening folders and filling in their tags: from the picker, the recent list
// or a finished rip, after converting, and from a setlist text file. Also
// fills the show search in from what each folder suggests.

import { useEffect, useEffectEvent, useState } from 'react'
import { cleanError } from '../../../shared/errors'
import { commonTag, describeHints, shnidHint, showHints } from '../../../shared/folder-hints'
import type {
  AudioFileInfo,
  AudioFolder,
  ConvertResult,
  LookupResult,
  SetlistFile
} from '../../../shared/types'
import type { BackgroundConversion } from '../convert/useBackgroundConversion'
import { NO_FILES } from '../editor/pairing'
import type { OpenShow } from '../finder/useOpenShow'
import type { TrackPlayer } from '../player/useTrackPlayer'
import { lookupFromFiles, lookupFromText, rankSetlistFiles } from '../sources'
import { splitPath } from './FolderBar'
import type { AudioFolderState } from './useAudioFolder'

/** How the show finder starts: fresh, or filled in from a folder. */
export interface FinderSetup {
  /** Changes to restart the finder with these values. */
  key: number
  /** What to fill the search in with. */
  initial?: { band?: string; date?: string; shnid?: number }
  /** Where those values came from, shown above the search. */
  note?: string
}

/** What the folder steps use. */
interface Deps {
  show: OpenShow
  folders: AudioFolderState
  player: Pick<TrackPlayer, 'stop'>
  background: Pick<BackgroundConversion, 'dismissFolder'>
}

/** The folder steps, and the finder's state they set. */
export interface FolderFlow {
  /** How the finder starts. */
  finder: FinderSetup
  /** Whether the finder dialog is open. */
  finding: boolean
  /** Opens or closes the finder dialog. */
  setFinding: (open: boolean) => void
  /** The open folder's setlist text files, most likely first. */
  textFiles: SetlistFile[]
  /** Opens a folder from the picker or the recent menu. */
  chooseFolder: (get: () => Promise<AudioFolder | null>) => Promise<void>
  /** Opens the folder a rip saved its files in. */
  openConverted: (path: string) => Promise<void>
  /** Shows the new files after converting in place. */
  afterConversion: (results: ConvertResult[]) => Promise<void>
  /** Opens a show found by the search. */
  openShow: (found: LookupResult) => void
  /** Fills the tags in from a setlist text file; returns why it can't, if it can't. */
  openTextFile: (choose?: boolean) => Promise<string | undefined>
}

/**
 * Opens folders and shows their tags: a folder's own tags straight away, a
 * setlist text file's after converting, and the search filled in (but not
 * run) from what the folder suggests.
 *
 * @param deps - The open show, the folders, the player and the background conversions.
 * @param deps.show - The open show.
 * @param deps.folders - The open folder and how to open others.
 * @param deps.player - Stopped when another folder opens.
 * @param deps.background - Its notice is dismissed when a ripped folder opens.
 * @returns The finder's state and the folder steps.
 */
export function useFolderFlow({ show, folders, player, background }: Deps): FolderFlow {
  const [finder, setFinder] = useState<FinderSetup>({ key: 0 })
  const [finding, setFinding] = useState(false)
  const files = folders.folder?.files ?? NO_FILES
  const folderName = folders.folder ? splitPath(folders.folder.folder).name : ''
  const textFiles = rankSetlistFiles(folders.folder?.setlists ?? [], files.length)

  /**
   * Opens a show from the search or a text file. Neither knows the genre, so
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
        (folder.setlists ?? []).map((setlistFile) => setlistFile.name)
      )
    }
    const anyHint = Boolean(hints.band || hints.date || hints.shnid)
    setFinder((previous) => ({
      key: previous.key + 1,
      initial: anyHint
        ? { band: hints.band?.value, date: hints.date?.value, shnid: hints.shnid?.value }
        : undefined,
      note: describeHints(hints) ?? undefined
    }))
  }

  /**
   * Opens a folder (from the picker or the recent menu): its files' own tags
   * show straight away, and the search is filled in from what the folder
   * suggests (but not run). Nothing happens if the picker is cancelled;
   * errors are shown (from `folders.error`).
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
   * Shows a folder's newly converted files. Files converted from SHN and the
   * like have no tags, so the tags come from a text file in the folder that
   * lists the tracks (the best fit, as Open text file would select) or,
   * without one, the search opens, filled in from the folder's name but not run.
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
   * After converting in place: reads the folder again and shows the new files.
   *
   * @param results - What was converted.
   * @returns Resolves when the new files show (or the folder couldn't be read).
   */
  async function afterConversion(results: ConvertResult[]): Promise<void> {
    const updated = await folders.rescan().catch(() => null)
    if (!updated) return
    showConverted(
      updated,
      results.some((result) => result.ok)
    )
  }

  /**
   * Opens the folder a background conversion (a rip) saved its files in,
   * ready to tag, and removes its notice.
   *
   * @param path - The folder's path.
   * @returns Resolves when it's open (or couldn't be).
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
  async function openTextFile(choose = false): Promise<string | undefined> {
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

  return {
    finder,
    finding,
    setFinding,
    textFiles,
    chooseFolder,
    openConverted,
    afterConversion,
    openShow: (found) => openShow(found),
    openTextFile
  }
}
