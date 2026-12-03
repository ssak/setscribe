// Telling the user a rip (or other conversion saved elsewhere) has finished
// while SetScribe isn't in front: a system notification and a flashing
// taskbar button. Each finished rip gets its own notification.

import { basename } from 'node:path'
import { Notification, type BrowserWindow } from 'electron'
import { CONVERTED_OPEN } from '../shared/ipc'

/** Notifications still showing; referenced here so they aren't garbage-collected before a click. */
const openNotifications = new Set<Notification>()

/**
 * Tells the user the files saved in a folder are ready to tag. Nothing is
 * shown while the window is focused (the page shows its own notice).
 * Otherwise the taskbar button flashes and, where the system supports them,
 * a notification appears; clicking it brings the window forward and asks the
 * page to open the folder.
 *
 * @param win - The window the conversion was asked from (null if it closed).
 * @param folder - The folder the new files were saved in.
 */
export function notifyConverted(win: BrowserWindow | null, folder: string): void {
  if (!win || win.isDestroyed() || win.isFocused()) return
  win.flashFrame(true)
  if (!Notification.isSupported()) return
  const notification = new Notification({
    title: 'SetScribe',
    body: `“${basename(folder)}” is ready to tag.`
  })
  openNotifications.add(notification)
  notification.on('click', () => {
    openNotifications.delete(notification)
    if (win.isDestroyed()) return
    if (win.isMinimized()) win.restore()
    win.focus()
    win.webContents.send(CONVERTED_OPEN, folder)
  })
  notification.on('close', () => openNotifications.delete(notification))
  notification.show()
}
