import type { AudioFolder } from '../../../shared/types'
import { ReloadIcon } from '../icons'

interface Props {
  folder: AudioFolder | null
  /** Folders opened before, newest first. */
  recent: string[]
  disabled: boolean
  onChoose: () => void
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
  const at = Math.max(trimmed.lastIndexOf('/'), trimmed.lastIndexOf('\\'))
  return at < 0
    ? { name: trimmed, parent: '' }
    : { name: trimmed.slice(at + 1), parent: trimmed.slice(0, at) || trimmed.slice(0, 1) }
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
  const others = recent.filter((f) => f !== folder?.folder)
  return (
    <div className="actions">
      <button onClick={onChoose} disabled={disabled}>
        {folder ? 'Choose a different folder…' : 'Choose folder…'}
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
          onPointerDown={(e) => {
            e.currentTarget.dataset.pointer = ''
          }}
          onKeyDown={(e) => {
            delete e.currentTarget.dataset.pointer
          }}
          onBlur={(e) => {
            delete e.currentTarget.dataset.pointer
          }}
          onChange={(e) => {
            // The folder opens, so nothing's left to do in the menu.
            e.target.blur()
            if (e.target.value) onOpenRecent(e.target.value)
          }}
        >
          <option value="">Recent folders…</option>
          {others.map((f) => {
            const { name, parent } = splitPath(f)
            return (
              <option key={f} value={f} title={f}>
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
