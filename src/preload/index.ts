// The bridge between the page and the main process, exposed as `window.api`.
// Every call goes through the IPC contract in shared/ipc.ts.

import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import {
  CONVERT_PROGRESS,
  CONVERTED_OPEN,
  KEY_NEEDED,
  WRITE_PROGRESS,
  type Channel,
  type ChannelArgs,
  type ChannelResult,
  type ConvertProgress,
  type IpcResult,
  type WriteProgress
} from '../shared/ipc'
import type {
  Album,
  ApiKeyStatus,
  ArtistSearch,
  AudioFolder,
  AudioRenameRequest,
  AudioRenameResult,
  AudioWriteRequest,
  AudioWriteResult,
  ConvertRequest,
  ConvertOutcome,
  LookupResult,
  SetlistFile,
  ShowQuery,
  ShowSummary,
  KeyNeededReason,
  YearRange
} from '../shared/types'

/**
 * Calls a main-process channel and unwraps its result.
 *
 * @param channel - The channel.
 * @param args - Its arguments.
 * @returns The handler's value.
 * @throws An Error with the handler's message if it failed.
 */
async function call<C extends Channel>(
  channel: C,
  ...args: ChannelArgs<C>
): Promise<ChannelResult<C>> {
  const result = (await ipcRenderer.invoke(channel, ...args)) as IpcResult<ChannelResult<C>>
  if (!result.ok) throw new Error(result.message)
  return result.value
}

/** What the page can ask the main process to do, exposed as `window.api`. */
const api = {
  setlist: {
    /**
     * Finds bands matching a name on setlist.fm.
     *
     * @param name - What the user typed.
     * @param page - Results page for "More bands…" (omit for a new search).
     * @returns `exact` when one band is clearly meant, otherwise `candidates` to choose from, plus `nextPage` when there are more.
     */
    findArtists: (name: string, page?: number): Promise<ArtistSearch> =>
      call('setlist:find-artists', name, page),
    /**
     * Finds the first and last years a band has shows.
     *
     * @param mbid - The band's MusicBrainz id.
     * @returns The first and last years, or null if the band has no shows.
     */
    yearRange: (mbid: string): Promise<YearRange | null> => call('setlist:year-range', mbid),
    /**
     * Counts a band's shows in a year (a low-priority, cached request).
     *
     * @param mbid - The band's MusicBrainz id.
     * @param year - The year.
     * @returns The number of shows.
     */
    countYear: (mbid: string, year: number): Promise<number> =>
      call('setlist:count-year', mbid, year),
    /**
     * Lists a band's shows on a date, or in a year (and month).
     *
     * @param mbid - The band's MusicBrainz id.
     * @param query - `{ date: 'yyyy-mm-dd' }` or `{ year, month? }`.
     * @returns Matching shows, oldest first.
     */
    shows: (mbid: string, query: ShowQuery): Promise<ShowSummary[]> =>
      call('setlist:shows', mbid, query),
    /**
     * Loads a show's details and songs.
     *
     * @param id - The setlist.fm setlist id.
     * @param artist - Artist name to use if the setlist doesn't say.
     * @returns The show, its tracks and a suggested album title (with any issues).
     */
    open: (id: string, artist: string): Promise<LookupResult> => call('setlist:open', id, artist),
    /**
     * Shows a Save dialog and writes the album as Mp3tag import rows.
     *
     * @param album - The (edited) album.
     * @returns The saved file's path, or null if the user cancelled.
     */
    saveText: (album: Album): Promise<string | null> => call('setlist:save-text', album)
  },
  etree: {
    /**
     * Finds bands on etreedb.org whose names contain what was typed.
     *
     * @param name - What the user typed.
     * @returns `exact` when one band has that name, and the bands to choose from.
     */
    findArtists: (name: string): Promise<ArtistSearch> => call('etree:find-artists', name),
    /**
     * Finds the first and last years a band has dated shows on etreedb.org.
     *
     * @param id - etree's artist id.
     * @returns The years, or null if none.
     */
    yearRange: (id: string): Promise<YearRange | null> => call('etree:year-range', id),
    /**
     * Counts a band's shows in a year on etreedb.org.
     *
     * @param id - etree's artist id.
     * @param year - The year.
     * @returns The number of shows.
     */
    countYear: (id: string, year: number): Promise<number> => call('etree:count-year', id, year),
    /**
     * Lists a band's shows on a date, or in a year (and month), on etreedb.org.
     *
     * @param id - etree's artist id.
     * @param query - `{ date: 'yyyy-mm-dd' }` or `{ year, month? }`.
     * @returns Matching shows, oldest first.
     */
    shows: (id: string, query: ShowQuery): Promise<ShowSummary[]> => call('etree:shows', id, query),
    /**
     * Opens a show from etreedb.org, with its set lists as the tracks — or the
     * folder's recording's own track list, if it's one of the show's.
     *
     * @param id - "etree-<performance id>", as listed.
     * @param artist - The band's name, if the show doesn't say.
     * @param shnid - The folder's shnid, if known.
     * @returns The show, its tracks and a suggested album title.
     */
    open: (id: string, artist: string, shnid?: number): Promise<LookupResult> =>
      call('etree:open', id, artist, shnid),
    /**
     * Opens one recording from etreedb.org, with its info file's track list.
     *
     * @param shnid - The recording's id.
     * @param artist - The band's name, if the show doesn't say.
     * @returns The show, its tracks and a suggested album title.
     */
    openSource: (shnid: number, artist: string): Promise<LookupResult> =>
      call('etree:open-source', shnid, artist)
  },
  audio: {
    /**
     * Shows a folder picker and reads every audio file in the chosen folder.
     *
     * @returns Each file's format, codec, existing tags and track number, or null if cancelled.
     */
    pickFolder: (): Promise<AudioFolder | null> => call('audio:pick-folder'),
    /**
     * Lists folders opened recently (newest first) that still exist.
     *
     * @returns Folder paths.
     */
    recentFolders: (): Promise<string[]> => call('audio:recent-folders'),
    /**
     * Reopens a recently opened folder without the folder picker.
     *
     * @param folder - A path from {@link recentFolders}.
     * @returns The folder's files, as for pickFolder.
     */
    openRecent: (folder: string): Promise<AudioFolder> => call('audio:open-recent', folder),
    /**
     * Reads the chosen folder again (e.g. after writing).
     *
     * @returns The folder's files, or null if no folder has been chosen.
     */
    rescan: (): Promise<AudioFolder | null> => call('audio:rescan'),
    /**
     * Shows a file picker in the chosen folder and reads the file chosen as a setlist.
     *
     * @param suggested - The name of the file to select first, if any.
     * @returns The file's name and its setlist, or null if cancelled.
     */
    pickSetlist: (suggested: string | null): Promise<SetlistFile | null> =>
      call('audio:pick-setlist', suggested),
    /**
     * Writes the selected fields into files in the chosen folder.
     *
     * @param request - The folder and, for each file, the fields and values to write (empty removes).
     * @returns One result per file: ok, or the error that stopped it.
     */
    write: (request: AudioWriteRequest): Promise<AudioWriteResult[]> =>
      call('audio:write', request),
    /**
     * Renames files in the chosen folder. A file whose new name is taken keeps its name.
     *
     * @param request - The folder and, for each file, its current and new name.
     * @returns One result per file: ok, or why it kept its name.
     */
    rename: (request: AudioRenameRequest): Promise<AudioRenameResult[]> =>
      call('audio:rename', request),
    /**
     * Converts files in the chosen folder to FLAC or MP3, or a CD's tracks to
     * WAV in another folder (see onConvertProgress).
     *
     * @param request - The folder, the files, the output and where the originals go.
     * @returns Each file's result, and the folder they were saved in when not beside the originals.
     */
    convert: (request: ConvertRequest): Promise<ConvertOutcome> => call('audio:convert', request),
    /**
     * Stops the conversion that's running.
     *
     * @returns Resolves once asked.
     */
    cancelConvert: (): Promise<void> => call('audio:cancel-convert'),
    /**
     * Gives the folder files converted from a CD are saved in.
     *
     * @returns Its path, or null if none is chosen (or it's gone).
     */
    outputFolder: (): Promise<string | null> => call('audio:output-folder'),
    /**
     * Shows a folder picker to choose where files converted from a CD are saved, and remembers it.
     *
     * @returns The chosen folder, or null if the user cancelled.
     */
    pickOutputFolder: (): Promise<string | null> => call('audio:pick-output-folder'),
    /**
     * Subscribes to conversion progress.
     *
     * @param listener - Called before each file and when all are done.
     * @returns Unsubscribes.
     */
    onConvertProgress: (listener: (progress: ConvertProgress) => void): (() => void) => {
      /**
       * Passes a progress message on to the subscriber.
       *
       * @param _event - The IPC event (unused).
       * @param progress - Files done, the total, and the file being converted.
       */
      const handler = (_event: IpcRendererEvent, progress: ConvertProgress): void =>
        listener(progress)
      ipcRenderer.on(CONVERT_PROGRESS, handler)
      return () => ipcRenderer.removeListener(CONVERT_PROGRESS, handler)
    },
    /**
     * Subscribes to requests to open a folder files were saved in (a finished
     * rip's system notification was clicked).
     *
     * @param listener - Called with the folder's path.
     * @returns Unsubscribes.
     */
    onOpenConverted: (listener: (folder: string) => void): (() => void) => {
      /**
       * Passes the folder on to the subscriber.
       *
       * @param _event - The IPC event (unused).
       * @param folder - The folder's path.
       */
      const handler = (_event: IpcRendererEvent, folder: string): void => listener(folder)
      ipcRenderer.on(CONVERTED_OPEN, handler)
      return () => ipcRenderer.removeListener(CONVERTED_OPEN, handler)
    },
    /**
     * Subscribes to progress while tags are written.
     *
     * @param listener - Called after each file with how many are done out of the total.
     * @returns A function that unsubscribes.
     */
    onProgress: (listener: (progress: WriteProgress) => void): (() => void) => {
      /**
       * Passes a progress message on to the subscriber.
       *
       * @param _event - The IPC event (unused).
       * @param progress - Files done and total.
       */
      const handler = (_event: IpcRendererEvent, progress: WriteProgress): void =>
        listener(progress)
      ipcRenderer.on(WRITE_PROGRESS, handler)
      return () => ipcRenderer.removeListener(WRITE_PROGRESS, handler)
    }
  },
  key: {
    /**
     * Says where the setlist.fm API key comes from (never the key itself).
     *
     * @returns The environment, a saved key, or none, and whether a saved key is encrypted.
     */
    status: (): Promise<ApiKeyStatus> => call('key:status'),
    /**
     * Checks a key with setlist.fm and, if it's accepted, saves it.
     *
     * @param key - The key the user entered.
     * @returns The new status.
     */
    save: (key: string): Promise<ApiKeyStatus> => call('key:save', key),
    /**
     * Deletes the saved key.
     *
     * @returns The new status.
     */
    remove: (): Promise<ApiKeyStatus> => call('key:remove'),
    /**
     * Subscribes to the main process asking for a key.
     *
     * @param listener - Called with why a key is needed.
     * @returns A function that unsubscribes.
     */
    onNeeded: (listener: (reason: KeyNeededReason) => void): (() => void) => {
      /**
       * Passes the request on to the subscriber.
       *
       * @param _event - The IPC event (unused).
       * @param reason - Why a key is needed.
       */
      const handler = (_event: IpcRendererEvent, reason: KeyNeededReason): void => listener(reason)
      ipcRenderer.on(KEY_NEEDED, handler)
      return () => ipcRenderer.removeListener(KEY_NEEDED, handler)
    }
  }
}

export type Api = typeof api

contextBridge.exposeInMainWorld('api', api)
