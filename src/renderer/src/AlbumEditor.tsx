import type { AudioFileInfo } from '../../shared/types'
import type { EditableAlbum } from './album'
import { AlbumFields } from './AlbumFields'
import type { FilePlayback } from './audio-export/FileSummary'
import { TrackTable } from './TrackTable'

interface Props {
  album: EditableAlbum
  onChange: (album: EditableAlbum) => void
  /**
   * The chosen folder's files, in folder order, shown to the left of the
   * tracks (track N is written to file N), and what's playing.
   */
  side?: { files: AudioFileInfo[]; playback: FilePlayback }
}

/**
 * Edits the downloaded album before exporting: its details, then its tracks
 * (beside the folder's files, when there are any).
 *
 * @param props - The component's props.
 * @param props.album - The album being edited.
 * @param props.onChange - Called with the updated album on every change.
 * @param props.side - The folder's files (in folder order) and playback, if a folder is chosen.
 * @returns The editor.
 */
export function AlbumEditor({ album, onChange, side }: Props): React.JSX.Element {
  return (
    <div>
      <AlbumFields album={album} onChange={onChange} />
      <TrackTable album={album} onChange={onChange} side={side} />
    </div>
  )
}
