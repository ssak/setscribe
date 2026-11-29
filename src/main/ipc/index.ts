// Wiring IPC channels to the services that answer them.

import { BrowserWindow, type IpcMainInvokeEvent } from 'electron'
import { WRITE_PROGRESS } from '../../shared/ipc'
import type { AudioFolderSession } from '../audio-folder'
import type { SetlistService } from '../setlistfm'
import { saveTextFile } from '../text-export'
import { handle } from './handle'

export interface Services {
  setlist: SetlistService
  folders: AudioFolderSession
}

/**
 * Finds the window an IPC request came from, to parent dialogs to it.
 *
 * @param event - The IPC request.
 * @returns The window, or null if it has closed.
 */
function windowOf(event: IpcMainInvokeEvent): BrowserWindow | null {
  return BrowserWindow.fromWebContents(event.sender)
}

/**
 * Registers every channel in the IPC contract.
 *
 * @param services - The setlist.fm service and the audio folder session to answer with.
 */
export function registerIpcHandlers({ setlist, folders }: Services): void {
  handle('setlist:find-artists', (_e, name, page) => setlist.findArtists(name, page))
  handle('setlist:year-range', (_e, mbid) => setlist.yearRange(mbid))
  handle('setlist:count-year', (_e, mbid, year) => setlist.countYear(mbid, year))
  handle('setlist:shows', (_e, mbid, query) => setlist.shows(mbid, query))
  handle('setlist:open', (_e, id, artist) => setlist.open(id, artist))
  handle('setlist:save-text', (e, album) => saveTextFile(windowOf(e), album))
  handle('audio:pick-folder', (e) => folders.pick(windowOf(e)))
  handle('audio:recent-folders', () => folders.recentFolders())
  handle('audio:open-recent', (_e, folder) => folders.openRecent(folder))
  handle('audio:rescan', () => folders.rescan())
  handle('audio:write', (e, request) =>
    folders.write(request, (progress) => e.sender.send(WRITE_PROGRESS, progress))
  )
}
