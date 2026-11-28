import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import type {
  ExportRequest,
  AudioFolder,
  AudioWriteRequest,
  AudioWriteResult,
  ArtistSearch,
  LookupResult,
  ShowQuery,
  ShowSummary
} from '../shared/setlist-types'

const api = {
  setlist: {
    /** Bands matching a name: `exact` when unambiguous, else candidates to choose from. */
    findArtists: (name: string, page?: number): Promise<ArtistSearch> =>
      ipcRenderer.invoke('setlist:find-artists', name, page),
    /** First and last year the band has shows; null if none. */
    yearRange: (mbid: string): Promise<{ first: number; last: number } | null> =>
      ipcRenderer.invoke('setlist:year-range', mbid),
    /** Number of shows in a year (fetched in the background, cached). */
    countYear: (mbid: string, year: number): Promise<number> =>
      ipcRenderer.invoke('setlist:count-year', mbid, year),
    /** Shows on a date, or in a year (and month), oldest first. */
    shows: (mbid: string, query: ShowQuery): Promise<ShowSummary[]> =>
      ipcRenderer.invoke('setlist:shows', mbid, query),
    /** A show's details and songs. */
    open: (id: string, artist: string): Promise<LookupResult> =>
      ipcRenderer.invoke('setlist:open', id, artist),
    /** Show a Save dialog and write the Mp3tag rows. Resolves to the saved path, or null if cancelled. */
    saveText: (req: ExportRequest): Promise<string | null> =>
      ipcRenderer.invoke('setlist:save-text', req)
  },
  audio: {
    /** Show a folder picker and list the audio files in it, with their tags. Null if cancelled. */
    pickFolder: (): Promise<AudioFolder | null> => ipcRenderer.invoke('audio:pick-folder'),
    /** Re-read the chosen folder (e.g. after writing). Null if no folder was chosen. */
    rescan: (): Promise<AudioFolder | null> => ipcRenderer.invoke('audio:rescan'),
    /** Write tags into the chosen folder's files, one setlist song per paired file. */
    write: (req: AudioWriteRequest): Promise<AudioWriteResult[]> =>
      ipcRenderer.invoke('audio:write', req),
    /** Subscribe to write progress. Returns an unsubscribe function. */
    onProgress: (cb: (p: { done: number; total: number }) => void): (() => void) => {
      const handler = (_e: IpcRendererEvent, p: { done: number; total: number }): void => cb(p)
      ipcRenderer.on('audio:progress', handler)
      return () => ipcRenderer.removeListener('audio:progress', handler)
    }
  },
  versions: {
    node: process.versions.node,
    chrome: process.versions.chrome,
    electron: process.versions.electron
  }
}

export type Api = typeof api

contextBridge.exposeInMainWorld('api', api)
