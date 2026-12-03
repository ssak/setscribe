// The header's folder controls: Choose folder…, the recent-folders menu, Reload and the path.

import type { AudioFolder } from '../../../shared/types'
import { ReloadIcon } from '../icons'

interface Props {
  /** The open folder, if any. */
  folder: AudioFolder | null
  /** Folders opened before, newest first. */
  recent: string[]
  /** Blocks every control (while writing). */
  disabled: boolean
  /** Opens the system's folder dialog. */
  onChoose: () => void
  /** Opens a folder from the recent menu. */
  onOpenRecent: (folder: string) => void
  /** Reads the open folder's files again from disk. */
  onReload: () => void
}

/**
 * Splits a path into its last part and the folder holding it, for display.
 *
 * @param path - A folder path (/ or \ separated).
 * @returns The folder's name and its parent's path.
 */
export function splitPath(path: string): { name: string; parent: string } {
  const trimmed = path.replace(/[\\/]+$/, '')
  const separatorAt = Math.max(trimmed.lastIndexOf('/'), trimmed.lastIndexOf('\\'))
  if (separatorAt < 0) return { name: trimmed, parent: '' }
  return {
    name: trimmed.slice(separatorAt + 1),
    // A folder at the root ("/music") has the root ("/") as its parent.
    parent: trimmed.slice(0, separatorAt) || trimmed.slice(0, 1)
  }
}

/**
 * The folder button, a menu of recently opened folders, a button that reads
 * the open folder again, and the chosen folder's path.
 *
 * @param props - The component's props.
 * @param props.folder - The chosen folder, if any.
 * @param props.recent - Folders opened before, newest first.
 * @param props.disabled - Whether choosing is blocked (while writing).
 * @param props.onChoose - Called when the button is clicked.
 * @param props.onOpenRecent - Called with a folder picked from the recent menu.
 * @param props.onReload - Called when Reload is clicked.
 * @returns The bar.
 */
export function FolderBar({
  folder,
  recent,
  disabled,
  onChoose,
  onOpenRecent,
  onReload
}: Props): React.JSX.Element {
  const others = recent.filter((recentFolder) => recentFolder !== folder?.folder)
  return (
    <div className="actions">
      <button onClick={onChoose} disabled={disabled}>
        Choose folder…
      </button>
      {others.length > 0 && (
        <select
          aria-label="Recent folders"
          value=""
          disabled={disabled}
          // Chromium shows a select's focus highlight even after a click, so it
          // stays lit once the menu closes. Like the buttons beside it, show it
          // only for keyboard use: data-pointer (see index.css) hides it until
          // a key is pressed or the menu loses focus.
          onPointerDown={(event) => {
            event.currentTarget.dataset.pointer = ''
          }}
          onKeyDown={(event) => {
            delete event.currentTarget.dataset.pointer
          }}
          onBlur={(event) => {
            delete event.currentTarget.dataset.pointer
          }}
          onChange={(event) => {
            // The folder opens, so nothing's left to do in the menu.
            event.target.blur()
            if (event.target.value) onOpenRecent(event.target.value)
          }}
        >
          <option value="">Recent folders…</option>
          {others.map((recentFolder) => {
            const { name, parent } = splitPath(recentFolder)
            return (
              <option key={recentFolder} value={recentFolder} title={recentFolder}>
                {parent ? `${name}  —  ${parent}` : name}
              </option>
            )
          })}
        </select>
      )}
      {folder && (
        <button
          type="button"
          onClick={onReload}
          disabled={disabled}
          title="Read the folder’s files again, e.g. after changing them in another program"
        >
          <ReloadIcon size={14} /> Reload
        </button>
      )}
      {folder && <span className="notice path">{folder.folder}</span>}
    </div>
  )
}
