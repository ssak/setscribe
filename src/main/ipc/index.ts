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

/** The services the IPC channels are answered by. */
export interface Services {
  setlist: SetlistService
  /** etreedb.org, which needs no API key. */
  etree: EtreeService
  /** The picked folder: its dialogs, writes, renames and conversions. */
  folders: AudioFolderSession
  /** The setlist.fm API key. */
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
  handle('setlist:find-artists', (_event, name, page) => setlist.findArtists(name, page))
  handle('setlist:year-range', (_event, mbid) => setlist.yearRange(mbid))
  handle('setlist:count-year', (_event, mbid, year) => setlist.countYear(mbid, year))
  handle('setlist:shows', (_event, mbid, query) => setlist.shows(mbid, query))
  handle('setlist:open', (_event, id, artist) => setlist.open(id, artist))
  handle('setlist:save-text', (event, album) => saveTextFile(windowOf(event), album))
  handle('etree:find-artists', (_event, name) => etree.findArtists(name))
  handle('etree:year-range', (_event, id) => etree.yearRange(id))
  handle('etree:count-year', (_event, id, year) => etree.countYear(id, year))
  handle('etree:shows', (_event, id, query) => etree.shows(id, query))
  handle('etree:open', (_event, id, artist, shnid) => etree.open(id, artist, shnid))
  handle('etree:open-source', (_event, shnid, artist) => etree.openSource(shnid, artist))
  handle('audio:pick-folder', (event) => folders.pick(windowOf(event)))
  handle('audio:recent-folders', () => folders.recentFolders())
  handle('audio:open-recent', (_event, folder) => folders.openRecent(folder))
  handle('audio:rescan', () => folders.rescan())
  handle('audio:pick-setlist', (event, suggested) =>
    folders.pickSetlist(windowOf(event), suggested)
  )
  handle('audio:write', (event, request) =>
    folders.write(request, (progress) => event.sender.send(WRITE_PROGRESS, progress))
  )
  handle('audio:rename', (_event, request) => folders.rename(request))
  handle('audio:convert', async (event, request) => {
    const outcome = await folders.convert(request, (progress) =>
      event.sender.send(CONVERT_PROGRESS, progress)
    )
    if (outcome.savedIn) notifyConverted(windowOf(event), outcome.savedIn)
    return outcome
  })
  handle('audio:cancel-convert', () => folders.cancelConvert())
  handle('audio:output-folder', () => folders.outputFolder())
  handle('audio:pick-output-folder', (event) => folders.pickOutputFolder(windowOf(event)))
  handle('key:status', () => keys.status())
  handle('key:save', async (_event, key) => {
    await verifyKey(key)
    return keys.save(key)
  })
  handle('key:remove', () => keys.remove())
}
