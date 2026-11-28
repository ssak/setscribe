// @vitest-environment jsdom
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ExportRequest } from '../../shared/setlist-types'
import { TextExport } from './TextExport'
import { mockApi } from './test-utils/api-mock'

const request: ExportRequest = {
  albumTitle: 'Album',
  artist: 'Grateful Dead',
  albumArtist: 'Grateful Dead',
  date: '1977-05-08',
  tracks: [
    { title: 'Minglewood', track: 1, disk: 1 },
    { title: 'Scarlet Begonias', track: 2, disk: 2 }
  ]
}

let mock: ReturnType<typeof mockApi>
beforeEach(() => {
  mock = mockApi()
})

describe('TextExport', () => {
  it('previews exactly the rows that will be saved', () => {
    render(<TextExport request={request} />)
    expect(screen.getByLabelText('Preview').textContent).toBe(
      '1977-05-08|Album|Minglewood|1|1\n1977-05-08|Album|Scarlet Begonias|2|2'
    )
  })

  it('updates the preview when the album is edited', () => {
    const { rerender } = render(<TextExport request={request} />)
    rerender(
      <TextExport request={{ ...request, albumTitle: 'Edited', tracks: [request.tracks[1]] }} />
    )
    expect(screen.getByLabelText('Preview').textContent).toBe(
      '1977-05-08|Edited|Scarlet Begonias|2|2'
    )
  })

  it('copies the Mp3tag rows to the clipboard', async () => {
    const user = userEvent.setup()
    render(<TextExport request={request} />)
    await user.click(screen.getByRole('button', { name: 'Copy rows' }))
    expect(await navigator.clipboard.readText()).toBe(
      '1977-05-08|Album|Minglewood|1|1\n1977-05-08|Album|Scarlet Begonias|2|2'
    )
    expect(screen.getByText('Copied to clipboard.')).toBeInTheDocument()
  })

  it('says when copying fails', async () => {
    const user = userEvent.setup()
    vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValueOnce(new Error('Not allowed'))
    render(<TextExport request={request} />)
    await user.click(screen.getByRole('button', { name: 'Copy rows' }))
    expect(screen.getByText('Couldn’t copy: Not allowed')).toBeInTheDocument()
  })

  it('saves through the main process and shows where', async () => {
    const user = userEvent.setup()
    mock.api.setlist.saveText.mockResolvedValueOnce('/home/me/Documents/Album.txt')
    render(<TextExport request={request} />)
    await user.click(screen.getByRole('button', { name: 'Save as .txt…' }))
    expect(mock.api.setlist.saveText).toHaveBeenCalledWith(request)
    expect(screen.getByText('Saved to /home/me/Documents/Album.txt')).toBeInTheDocument()
  })

  it('shows nothing when the save dialog is cancelled', async () => {
    const user = userEvent.setup()
    mock.api.setlist.saveText.mockResolvedValueOnce(null)
    render(<TextExport request={request} />)
    await user.click(screen.getByRole('button', { name: 'Save as .txt…' }))
    expect(screen.queryByText(/Saved to/)).not.toBeInTheDocument()
  })

  it('says when saving fails, without the IPC wrapper text', async () => {
    const user = userEvent.setup()
    mock.api.setlist.saveText.mockRejectedValueOnce(
      new Error(
        "Error invoking remote method 'setlist:save-text': Error: EACCES: permission denied"
      )
    )
    render(<TextExport request={request} />)
    await user.click(screen.getByRole('button', { name: 'Save as .txt…' }))
    expect(screen.getByText('Couldn’t save: EACCES: permission denied')).toBeInTheDocument()
  })
})
