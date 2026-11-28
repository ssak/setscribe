import type { AudioFolder } from '../../../shared/types'

interface Props {
  folder: AudioFolder | null
  disabled: boolean
  onChoose: () => void
}

/**
 * The folder button and the chosen folder's path.
 *
 * @param props - The component's props.
 * @param props.folder - The chosen folder, if any.
 * @param props.disabled - Whether choosing is blocked (while writing).
 * @param props.onChoose - Called when the button is clicked.
 * @returns The bar.
 */
export function FolderBar({ folder, disabled, onChoose }: Props): React.JSX.Element {
  return (
    <div className="actions">
      <button onClick={onChoose} disabled={disabled}>
        {folder ? 'Choose a different folder…' : 'Choose folder…'}
      </button>
      {folder && <span className="notice path">{folder.folder}</span>}
    </div>
  )
}
