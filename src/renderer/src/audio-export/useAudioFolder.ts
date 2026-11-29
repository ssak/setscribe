import { useEffect, useState } from 'react'
import type { AudioFolder } from '../../../shared/types'

export interface AudioFolderState {
  /** The open folder and its files, or null before one is chosen. */
  folder: AudioFolder | null
  /** Folders opened before, newest first (for the recent menu). */
  recent: string[]
  /**
   * Opens a folder fetched by `get` (the picker or the recent menu), then
   * refreshes the recent list.
   *
   * @param get - Fetches the folder, or null if the user cancelled.
   * @returns The folder, or null if cancelled.
   * @throws If fetching the folder fails.
   */
  open(get: () => Promise<AudioFolder | null>): Promise<AudioFolder | null>
  /**
   * Reads the open folder again, e.g. after writing tags.
   *
   * @returns Resolves when the folder is updated.
   * @throws If reading fails.
   */
  rescan(): Promise<void>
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
 * Keeps track of the open audio folder and the recently opened ones.
 *
 * @returns The folder, the recent list, and ways to open or re-read a folder.
 */
export function useAudioFolder(): AudioFolderState {
  const [folder, setFolder] = useState<AudioFolder | null>(null)
  const [recent, setRecent] = useState<string[]>([])

  useEffect(() => {
    let live = true
    void fetchRecent().then((folders) => {
      if (live) setRecent(folders)
    })
    return () => {
      live = false
    }
  }, [])

  return {
    folder,
    recent,
    /**
     * Opens a folder and refreshes the recent list.
     *
     * @param get - Fetches the folder, or null if the user cancelled.
     * @returns The folder, or null if cancelled.
     */
    async open(get) {
      const opened = await get()
      if (!opened) return null
      setFolder(opened)
      setRecent(await fetchRecent())
      return opened
    },
    /**
     * Reads the open folder again.
     */
    async rescan() {
      const updated = await window.api.audio.rescan()
      if (updated) setFolder(updated)
    }
  }
}
