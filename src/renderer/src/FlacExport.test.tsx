// @vitest-environment jsdom
import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import type { FlacFileInfo } from '../../shared/flac-match'
import type { ExportRequest, FlacFolder } from '../../shared/setlist-types'
import { FlacExport } from './FlacExport'
import { deferred, mockApi } from './test-utils/api-mock'

const request: ExportRequest = {
  show: {
    artist: 'Grateful Dead',
    date: '1977-05-08',
    venue: 'Barton Hall',
    city: 'Ithaca',
    state: 'NY'
  },
  albumTitle: '1977-05-08 Barton Hall - Ithaca, NY',
  tracks: [
    { title: 'Minglewood', track: 1, disk: 1 },
    { title: 'Loser', track: 2, disk: 1 },
    { title: 'Scarlet Begonias', track: 3, disk: 2 }
  ]
}

const files: FlacFileInfo[] = [
  { name: '01.flac', title: 'Wrong title', trackNumber: 1, numberSource: 'tag' },
  { name: 'gd77d1t02.flac', trackNumber: 2, discNumber: 1, numberSource: 'filename' },
  { name: 'extra.flac', title: 'Crowd' },
  { name: 'bad.flac', trackNumber: 3, numberSource: 'filename', error: 'Not a FLAC file' }
]
const folder: FlacFolder = { folder: '/music/gd77-05-08', files }

let mock: ReturnType<typeof mockApi>
beforeEach(() => {
  mock = mockApi()
})

async function openFolder(f: FlacFolder = folder): Promise<ReturnType<typeof userEvent.setup>> {
  const user = userEvent.setup()
  mock.api.flac.pickFolder.mockResolvedValueOnce(f)
  render(<FlacExport request={request} />)
  await user.click(screen.getByRole('button', { name: 'Choose folder…' }))
  await screen.findByRole('table')
  return user
}

const select = (file: string): HTMLSelectElement =>
  screen.getByRole('combobox', { name: `Song for ${file}` })
const writeButton = (): HTMLElement => screen.getByRole('button', { name: /^Write tags to/ })
const row = (file: string): HTMLElement => screen.getByText(file).closest('tr')!

describe('FlacExport: choosing a folder', () => {
  it('starts with just the folder button', () => {
    render(<FlacExport request={request} />)
    expect(screen.getByRole('button', { name: 'Choose folder…' })).toBeInTheDocument()
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
  })

  it('does nothing when the picker is cancelled', async () => {
    const user = userEvent.setup()
    mock.api.flac.pickFolder.mockResolvedValueOnce(null)
    render(<FlacExport request={request} />)
    await user.click(screen.getByRole('button', { name: 'Choose folder…' }))
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
  })

  it('shows an error from the picker', async () => {
    const user = userEvent.setup()
    mock.api.flac.pickFolder.mockRejectedValueOnce(new Error('EACCES'))
    render(<FlacExport request={request} />)
    await user.click(screen.getByRole('button', { name: 'Choose folder…' }))
    expect(await screen.findByText('EACCES')).toBeInTheDocument()
  })

  it('says when the folder has no FLAC files', async () => {
    const user = userEvent.setup()
    mock.api.flac.pickFolder.mockResolvedValueOnce({ folder: '/empty', files: [] })
    render(<FlacExport request={request} />)
    await user.click(screen.getByRole('button', { name: 'Choose folder…' }))
    expect(await screen.findByText('There are no .flac files in that folder.')).toBeInTheDocument()
    expect(screen.getByText('/empty')).toBeInTheDocument()
  })
})

describe('FlacExport: pairing', () => {
  it('pairs files by track number and shows where each number came from', async () => {
    await openFolder()
    expect(select('01.flac')).toHaveValue('1')
    expect(select('gd77d1t02.flac')).toHaveValue('2')
    expect(select('extra.flac')).toHaveValue('')
    expect(within(row('01.flac')).getByText(/t1/).textContent).toBe('t1 (tag)')
    expect(within(row('gd77d1t02.flac')).getByText(/d1 t2/).textContent).toBe('d1 t2 (name)')
    expect(screen.getByText('/music/gd77-05-08')).toBeInTheDocument()
  })

  it('shows each file’s current title for reference', async () => {
    await openFolder()
    expect(within(row('01.flac')).getByText('Wrong title')).toBeInTheDocument()
  })

  it('summarises the automatic matches and lists songs no file has', async () => {
    await openFolder()
    expect(screen.getByText(/^2 of 4 files matched by track number/)).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent(
      '1 song not paired with any file: 3. Scarlet Begonias'
    )
    expect(writeButton()).toHaveTextContent('Write tags to 2 files')
  })

  it('says all files matched when they line up exactly', async () => {
    await openFolder({
      folder: '/f',
      files: request.tracks.map((t) => ({ name: `${t.track}.flac`, trackNumber: t.track }))
    })
    expect(screen.getByText(/^All 3 files matched by track number/)).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('disables the song picker for files that can’t be read', async () => {
    await openFolder()
    expect(select('bad.flac')).toBeDisabled()
    expect(screen.getByText('Can’t read: Not a FLAC file')).toBeInTheDocument()
  })

  it('lets the user choose a song for an unmatched file', async () => {
    const user = await openFolder()
    await user.selectOptions(select('extra.flac'), '3')
    expect(writeButton()).toHaveTextContent('Write tags to 3 files')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('lets the user leave a file untagged', async () => {
    const user = await openFolder()
    await user.selectOptions(select('01.flac'), '')
    expect(writeButton()).toHaveTextContent('Write tags to 1 file')
    expect(row('01.flac')).toHaveClass('unpaired')
  })

  it('blocks writing when two files are set to the same song', async () => {
    const user = await openFolder()
    await user.selectOptions(select('extra.flac'), '1')
    expect(screen.getByRole('alert')).toHaveTextContent(
      /More than one file is set to the same song \(\s*#1\s*\)/
    )
    expect(select('extra.flac')).toHaveClass('invalid')
    expect(select('01.flac')).toHaveClass('invalid')
    expect(writeButton()).toBeDisabled()
  })

  it('blocks writing when nothing is paired', async () => {
    const user = await openFolder()
    await user.selectOptions(select('01.flac'), '')
    await user.selectOptions(select('gd77d1t02.flac'), '')
    expect(writeButton()).toBeDisabled()
  })

  it('can reset to the automatic pairing', async () => {
    const user = await openFolder()
    await user.selectOptions(select('01.flac'), '3')
    await user.click(screen.getByRole('button', { name: 'Reset to automatic matching' }))
    expect(select('01.flac')).toHaveValue('1')
  })

  it('lists every setlist song, with its disc, in each picker', async () => {
    await openFolder()
    const options = within(select('extra.flac'))
      .getAllByRole('option')
      .map((o) => o.textContent)
    expect(options).toEqual([
      '— don’t tag —',
      '1. Minglewood (disc 1)',
      '2. Loser (disc 1)',
      '3. Scarlet Begonias (disc 2)'
    ])
  })
})

describe('FlacExport: writing', () => {
  it('sends the paired files, shows progress, then results and refreshed titles', async () => {
    const user = await openFolder()
    const pending = deferred<unknown>()
    mock.api.flac.write.mockReturnValueOnce(pending.promise)
    mock.api.flac.rescan.mockResolvedValueOnce({
      ...folder,
      files: [{ ...files[0], title: 'Minglewood' }, ...files.slice(1)]
    })

    await user.click(writeButton())
    expect(mock.api.flac.write).toHaveBeenCalledWith({
      ...request,
      folder: '/music/gd77-05-08',
      pairs: [
        { file: '01.flac', track: 1 },
        { file: 'gd77d1t02.flac', track: 2 }
      ]
    })
    expect(screen.getByRole('button', { name: 'Writing 0 of 2…' })).toBeDisabled()
    expect(select('01.flac')).toBeDisabled()

    act(() => mock.emitProgress({ done: 1, total: 2 }))
    expect(screen.getByRole('button', { name: 'Writing 1 of 2…' })).toBeInTheDocument()

    await act(async () =>
      pending.resolve([
        { file: '01.flac', title: 'Minglewood', ok: true },
        { file: 'gd77d1t02.flac', title: 'Loser', ok: false, error: 'EBUSY' }
      ])
    )
    expect(screen.getByText('1 tagged, 1 failed (see below).')).toBeInTheDocument()
    expect(within(row('01.flac')).getByText('✓')).toBeInTheDocument()
    expect(within(row('gd77d1t02.flac')).getByText('EBUSY')).toBeInTheDocument()
    expect(mock.api.flac.rescan).toHaveBeenCalledOnce()
    expect(await within(row('01.flac')).findByText('Minglewood')).toBeInTheDocument()
  })

  it('reports success when every file was tagged', async () => {
    const user = await openFolder()
    mock.api.flac.write.mockResolvedValueOnce([
      { file: '01.flac', title: 'Minglewood', ok: true },
      { file: 'gd77d1t02.flac', title: 'Loser', ok: true }
    ])
    await user.click(writeButton())
    expect(await screen.findByText('Tagged 2 files.')).toBeInTheDocument()
  })

  it('ignores progress events when it isn’t writing', async () => {
    await openFolder()
    act(() => mock.emitProgress({ done: 5, total: 9 }))
    expect(writeButton()).toHaveTextContent('Write tags to 2 files')
  })

  it('shows an error when the write is refused', async () => {
    const user = await openFolder()
    mock.api.flac.write.mockRejectedValueOnce(
      new Error(
        "Error invoking remote method 'flac:write': Error: Choose the folder again before writing tags."
      )
    )
    await user.click(writeButton())
    expect(
      await screen.findByText('Choose the folder again before writing tags.')
    ).toBeInTheDocument()
  })

  it('stops listening for progress when it unmounts', () => {
    const { unmount } = render(<FlacExport request={request} />)
    expect(mock.progressListeners()).toBe(1)
    unmount()
    expect(mock.progressListeners()).toBe(0)
  })
})
