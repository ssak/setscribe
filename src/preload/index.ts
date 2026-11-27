import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import type {
  ExportRequest,
  FlacFolder,
  FlacWriteRequest,
  FlacWriteResult,
  LookupResult,
  SetlistQuery
} from '../shared/setlist-types'

const api = {
  setlist: {
    /** Look up a show on setlist.fm. */
    lookup: (query: SetlistQuery): Promise<LookupResult> =>
      ipcRenderer.invoke('setlist:lookup', query),
    /** Show a Save dialog and write the Mp3tag rows. Resolves to the saved path, or null if cancelled. */
    saveText: (req: ExportRequest): Promise<string | null> =>
      ipcRenderer.invoke('setlist:save-text', req)
  },
  flac: {
    /** Show a folder picker and list the .flac files in it. Null if cancelled. */
    pickFolder: (): Promise<FlacFolder | null> => ipcRenderer.invoke('flac:pick-folder'),
    /** Re-read the chosen folder (e.g. after writing). Null if no folder was chosen. */
    rescan: (): Promise<FlacFolder | null> => ipcRenderer.invoke('flac:rescan'),
    /** Write tags into the chosen folder's files, one setlist song per paired file. */
    write: (req: FlacWriteRequest): Promise<FlacWriteResult[]> =>
      ipcRenderer.invoke('flac:write', req),
    /** Subscribe to write progress. Returns an unsubscribe function. */
    onProgress: (cb: (p: { done: number; total: number }) => void): (() => void) => {
      const handler = (_e: IpcRendererEvent, p: { done: number; total: number }): void => cb(p)
      ipcRenderer.on('flac:progress', handler)
      return () => ipcRenderer.removeListener('flac:progress', handler)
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
