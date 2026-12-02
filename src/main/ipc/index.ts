// Wiring IPC channels to the services that answer them.

import { BrowserWindow, type IpcMainInvokeEvent } from 'electron'
import { CONVERT_PROGRESS, WRITE_PROGRESS } from '../../shared/ipc'
import type { ApiKeyStore } from '../api-key'
import type { AudioFolderSession } from '../audio-folder'
import type { EtreeService } from '../etree'
import { notifyConverted } from '../notify'
import type { SetlistService } from '../setlistfm'
import { saveTextFile } from '../text-export'
import { handle } from './handle'

export interface Services {
  setlist: SetlistService
  /** etreedb.org, which needs no API key. */
  etree: EtreeService
  folders: AudioFolderSession
  keys: ApiKeyStore
  /** Checks a key with setlist.fm before it's saved; throws if it isn't accepted. */
  verifyKey: (key: string) => Promise<void>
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
 * @param services - The setlist.fm and etreedb.org services, the audio folder session, the API key store and how to check a key.
 */
export function registerIpcHandlers({ setlist, etree, folders, keys, verifyKey }: Services): void {
  handle('setlist:find-artists', (_e, name, page) => setlist.findArtists(name, page))
  handle('setlist:year-range', (_e, mbid) => setlist.yearRange(mbid))
  handle('setlist:count-year', (_e, mbid, year) => setlist.countYear(mbid, year))
  handle('setlist:shows', (_e, mbid, query) => setlist.shows(mbid, query))
  handle('setlist:open', (_e, id, artist) => setlist.open(id, artist))
  handle('setlist:save-text', (e, album) => saveTextFile(windowOf(e), album))
  handle('etree:find-artists', (_e, name) => etree.findArtists(name))
  handle('etree:year-range', (_e, id) => etree.yearRange(id))
  handle('etree:count-year', (_e, id, year) => etree.countYear(id, year))
  handle('etree:shows', (_e, id, query) => etree.shows(id, query))
  handle('etree:open', (_e, id, artist, shnid) => etree.open(id, artist, shnid))
  handle('etree:open-source', (_e, shnid, artist) => etree.openSource(shnid, artist))
  handle('audio:pick-folder', (e) => folders.pick(windowOf(e)))
  handle('audio:recent-folders', () => folders.recentFolders())
  handle('audio:open-recent', (_e, folder) => folders.openRecent(folder))
  handle('audio:rescan', () => folders.rescan())
  handle('audio:pick-setlist', (e, suggested) => folders.pickSetlist(windowOf(e), suggested))
  handle('audio:write', (e, request) =>
    folders.write(request, (progress) => e.sender.send(WRITE_PROGRESS, progress))
  )
  handle('audio:rename', (_e, request) => folders.rename(request))
  handle('audio:convert', async (e, request) => {
    const outcome = await folders.convert(request, (progress) =>
      e.sender.send(CONVERT_PROGRESS, progress)
    )
    if (outcome.savedIn) notifyConverted(windowOf(e), outcome.savedIn)
    return outcome
  })
  handle('audio:cancel-convert', () => folders.cancelConvert())
  handle('audio:output-folder', () => folders.outputFolder())
  handle('audio:pick-output-folder', (e) => folders.pickOutputFolder(windowOf(e)))
  handle('key:status', () => keys.status())
  handle('key:save', async (_e, key) => {
    await verifyKey(key)
    return keys.save(key)
  })
  handle('key:remove', () => keys.remove())
}
