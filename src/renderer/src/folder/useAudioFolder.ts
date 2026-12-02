import { useEffect, useState } from 'react'
import type { AudioFolder } from '../../../shared/types'
import { cleanError } from '../errors'

export interface AudioFolderState {
  /** The open folder and its files, or null before one is chosen. */
  folder: AudioFolder | null
  /** Folders opened before, newest first (for the recent menu). */
  recent: string[]
  /** Changes each time a folder is opened, so what shows it can start fresh. */
  openId: number
  /** Why the last open or reload failed, or null. */
  error: string | null
  /**
   * Opens a folder fetched by `get` (the picker or the recent menu), then
   * refreshes the recent list. A failure is kept in `error`.
   *
   * @param get - Fetches the folder, or null if the user cancelled.
   * @returns The folder, or null if cancelled or it failed.
   */
  open(get: () => Promise<AudioFolder | null>): Promise<AudioFolder | null>
  /**
   * Reads the open folder again (e.g. after its files were changed in another
   * program). A failure is kept in `error`.
   *
   * @returns Resolves when the folder has been read.
   */
  reload(): Promise<void>
  /**
   * Reads the open folder again, e.g. after writing tags.
   *
   * @returns Resolves when the folder is updated.
   * @throws If reading fails (the caller reports it).
   */
  rescan(): Promise<AudioFolder | null>
}

/**
 * Fetches the recent-folder list, treating failure as an empty list (the
 * menu is a convenience, so its absence isn't an error).
 *
 * @returns Folder paths, newest first.
 */
function fetchRecent(): Promise<string[]> {
  return window.api.audio.recentFolders().catch((): string[] => [])
}

/**
 * Keeps track of the open audio folder, the recently opened ones, and what
 * went wrong opening or reading one.
 *
 * @returns The folder, the recent list, and ways to open or re-read a folder.
 */
export function useAudioFolder(): AudioFolderState {
  const [folder, setFolder] = useState<AudioFolder | null>(null)
  const [recent, setRecent] = useState<string[]>([])
  const [openId, setOpenId] = useState(0)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let live = true
    void fetchRecent().then((folders) => {
      if (live) setRecent(folders)
    })
    return () => {
      live = false
    }
  }, [])

  /**
   * Reads the open folder again. After converting files from a CD, the open
   * folder is the one they were saved in: that counts as opening a folder.
   */
  async function rescan(): Promise<AudioFolder | null> {
    const updated = await window.api.audio.rescan()
    if (!updated) return updated
    const moved = updated.folder !== folder?.folder
    setFolder(updated)
    if (moved) {
      setOpenId((n) => n + 1)
      setRecent(await fetchRecent())
    }
    return updated
  }

  return {
    folder,
    recent,
    openId,
    error,
    /**
     * Opens a folder and refreshes the recent list.
     *
     * @param get - Fetches the folder, or null if the user cancelled.
     * @returns The folder, or null if cancelled or it failed.
     */
    async open(get) {
      try {
        const opened = await get()
        if (!opened) return null
        setFolder(opened)
        setError(null)
        setOpenId((n) => n + 1)
        setRecent(await fetchRecent())
        return opened
      } catch (err) {
        setError(cleanError(err))
        return null
      }
    },
    /**
     * Reads the open folder again, keeping any failure in `error`.
     */
    async reload() {
      try {
        await rescan()
        setError(null)
      } catch (err) {
        setError(cleanError(err))
      }
    },
    rescan
  }
}
