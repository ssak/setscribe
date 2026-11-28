// Saving the album as an Mp3tag import file.

import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { app, dialog, type BrowserWindow } from 'electron'
import { formatMp3tagLines } from '../shared/mp3tag'
import type { Album } from '../shared/types'

/**
 * Makes a string safe to use as a file name on Windows, macOS and Linux.
 *
 * @param name - Proposed name, e.g. the album title.
 * @returns The name with < > : " / \ | ? * and control characters replaced by "_", trimmed; "setlist" if nothing is left.
 */
export function safeFileName(name: string): string {
  // eslint-disable-next-line no-control-regex -- control chars are invalid in file names
  return name.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').trim() || 'setlist'
}

/**
 * Asks where to save the Mp3tag rows, then writes them as UTF-8 with a BOM and
 * CRLF line endings, so Mp3tag on Windows reads non-ASCII titles correctly.
 *
 * @param win - Window to attach the Save dialog to (null: no parent).
 * @param album - The album to export (already checked by the IPC layer).
 * @returns The saved file's path, or null if the user cancelled.
 * @throws If the file can't be written.
 */
export async function saveTextFile(
  win: BrowserWindow | null,
  album: Album
): Promise<string | null> {
  const options: Electron.SaveDialogOptions = {
    title: 'Save Mp3tag import file',
    defaultPath: join(app.getPath('documents'), `${safeFileName(album.albumTitle)}.txt`),
    filters: [{ name: 'Text files', extensions: ['txt'] }]
  }
  const { canceled, filePath } = win
    ? await dialog.showSaveDialog(win, options)
    : await dialog.showSaveDialog(options)
  if (canceled || !filePath) return null
  const lines = formatMp3tagLines(album)
  await writeFile(filePath, '﻿' + lines.join('\r\n') + '\r\n', 'utf8')
  return filePath
}
