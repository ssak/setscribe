// @vitest-environment jsdom
import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ConvertibleFile } from '../../../shared/types'
import { deferred, mockApi } from '../test-utils/api-mock'
import { ConvertPanel } from './ConvertPanel'

const files: ConvertibleFile[] = [
  { name: 'd1t01.shn', format: 'shn' },
  { name: 'd1t02.shn', format: 'shn' }
]
let mock: ReturnType<typeof mockApi>

beforeEach(() => {
  localStorage.clear()
  mock = mockApi()
})

/**
 * Renders the panel.
 *
 * @param props - Overrides.
 * @returns The callbacks and a user.
 */
function open(props: Partial<Parameters<typeof ConvertPanel>[0]> = {}): {
  onBusyChange: ReturnType<typeof vi.fn>
  onFinished: ReturnType<typeof vi.fn>
  user: ReturnType<typeof userEvent.setup>
} {
  const onBusyChange = vi.fn()
  const onFinished = vi.fn()
  render(
    <ConvertPanel
      folder="/music/gd84"
      files={files}
      about={{ sampleRate: 44100, channels: 2, bits: 16 }}
      onBusyChange={onBusyChange}
      onFinished={onFinished}
      {...props}
    />
  )
  return { onBusyChange, onFinished, user: userEvent.setup() }
}

const convertButton = (): HTMLElement => screen.getByRole('button', { name: 'Convert 2 files' })

describe('ConvertPanel: choices', () => {
  it('says what was found, and starts with FLAC level 5 and a subfolder named after the format', () => {
    open()
    expect(screen.getByText('2 SHN files')).toBeInTheDocument()
    expect(screen.getByText(/16-bit 44.1 kHz stereo/)).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: 'FLAC (lossless)' })).toBeChecked()
    expect(screen.getByRole('combobox', { name: 'Compression' })).toHaveValue('5')
    expect(screen.getByRole('radio', { name: 'Move them into a subfolder' })).toBeChecked()
    expect(screen.getByRole('textbox', { name: 'Subfolder name' })).toHaveValue('shn')
    expect(screen.getByText(/text and checksum files are copied there too/)).toBeInTheDocument()
  })

  it('leaves out what ffmpeg couldn’t read', () => {
    open({ about: undefined })
    expect(screen.queryByText(/kHz/)).toBeNull()
  })

  it('asks for MP3 at a quality, keeping the originals, and remembers the choices', async () => {
    const { user } = open()
    mock.api.audio.convert.mockResolvedValue({ results: [] })
    await user.click(screen.getByRole('radio', { name: 'MP3' }))
    expect(screen.queryByRole('combobox', { name: 'Compression' })).toBeNull()
    await user.selectOptions(screen.getByRole('combobox', { name: 'Quality' }), '320')
    await user.click(screen.getByRole('radio', { name: 'Leave them where they are' }))
    expect(screen.queryByRole('textbox', { name: 'Subfolder name' })).toBeNull()
    await user.click(convertButton())
    expect(mock.api.audio.convert).toHaveBeenCalledWith({
      folder: '/music/gd84',
      files: ['d1t01.shn', 'd1t02.shn'],
      output: { format: 'mp3', quality: '320' },
      originals: { mode: 'keep' }
    })
    expect(localStorage.getItem('setscribe.convert.format')).toBe('"mp3"')
    expect(localStorage.getItem('setscribe.convert.originals')).toBe('"keep"')
  })

  it('asks for FLAC at the chosen level, into the named subfolder', async () => {
    const { user } = open()
    mock.api.audio.convert.mockResolvedValue({ results: [] })
    await user.click(screen.getByRole('radio', { name: 'MP3' }))
    await user.click(screen.getByRole('radio', { name: 'FLAC (lossless)' }))
    await user.selectOptions(screen.getByRole('combobox', { name: 'Compression' }), '8')
    await user.clear(screen.getByRole('textbox', { name: 'Subfolder name' }))
    await user.type(screen.getByRole('textbox', { name: 'Subfolder name' }), 'old shn')
    await user.click(screen.getByRole('radio', { name: 'Leave them where they are' }))
    await user.click(screen.getByRole('radio', { name: 'Move them into a subfolder' }))
    await user.click(convertButton())
    expect(mock.api.audio.convert).toHaveBeenCalledWith(
      expect.objectContaining({
        output: { format: 'flac', level: 8 },
        originals: { mode: 'subfolder', name: 'old shn' }
      })
    )
  })

  it('can move the originals to the trash, warning that MP3 is lossy', async () => {
    const { user } = open()
    mock.api.audio.convert.mockResolvedValue({ results: [] })
    await user.click(screen.getByRole('radio', { name: 'Move them to the trash (Recycle Bin)' }))
    expect(screen.getByText(/one that can’t go to the trash stays put/)).toBeInTheDocument()
    await user.click(screen.getByRole('radio', { name: 'MP3' }))
    expect(screen.getByText(/MP3 is lossy/)).toHaveClass('warning')
    await user.click(convertButton())
    expect(mock.api.audio.convert).toHaveBeenCalledWith(
      expect.objectContaining({ originals: { mode: 'trash' } })
    )
    expect(localStorage.getItem('setscribe.convert.originals')).toBe('"trash"')
  })

  it('says plainly when the originals would be deleted for good (WSL)', async () => {
    const { user } = open({ deletePermanently: true })
    await user.click(screen.getByRole('radio', { name: 'Delete them permanently' }))
    const warning = screen.getByText(/no Recycle Bin for these files/)
    expect(warning).toHaveClass('warning')
    expect(warning).not.toHaveTextContent('MP3 is lossy')
    await user.click(screen.getByRole('radio', { name: 'MP3' }))
    expect(screen.getByText(/no Recycle Bin for these files/)).toHaveTextContent(
      'MP3 is lossy, so no lossless copy will be left.'
    )
    mock.api.audio.convert.mockResolvedValue({
      results: [
        { file: 'd1t01.shn', ok: true, output: 'd1t01.mp3', trashed: true },
        { file: 'd1t02.shn', ok: true, output: 'd1t02.mp3', notTrashed: 'EBUSY' }
      ]
    })
    await user.click(convertButton())
    expect(screen.getByRole('status')).toHaveTextContent(
      '1 original deleted. 1 original couldn’t be deleted, so it was left in place.'
    )
  })

  it('won’t convert into a subfolder name that can’t be used', async () => {
    const { user } = open()
    await user.clear(screen.getByRole('textbox', { name: 'Subfolder name' }))
    await user.type(screen.getByRole('textbox', { name: 'Subfolder name' }), 'a/b')
    expect(screen.getByText('That can’t be used as a folder name.')).toBeInTheDocument()
    expect(convertButton()).toBeDisabled()
  })

  it('offers Not now when it can be closed', async () => {
    const onClose = vi.fn()
    const { user } = open({ onClose })
    await user.click(screen.getByRole('button', { name: 'Not now' }))
    expect(onClose).toHaveBeenCalled()
  })
})

describe('ConvertPanel: converting', () => {
  it('shows progress, can be cancelled, and blocks the choices meanwhile', async () => {
    const reply = deferred<unknown>()
    mock.api.audio.convert.mockReturnValue(reply.promise)
    const { user, onBusyChange } = open()
    await user.click(convertButton())
    expect(onBusyChange).toHaveBeenLastCalledWith(true)
    expect(screen.getByRole('radio', { name: 'MP3' })).toBeDisabled()
    expect(screen.getByRole('status')).toHaveTextContent('Converting (1 of 2)…')
    act(() => mock.emitConvertProgress({ done: 1, total: 2, file: 'd1t02.shn' }))
    expect(screen.getByRole('status')).toHaveTextContent('Converting d1t02.shn (2 of 2)…')
    expect(screen.getByRole('progressbar')).toHaveAttribute('value', '1')
    act(() => mock.emitConvertProgress({ done: 2, total: 2 }))
    expect(screen.getByRole('status')).toHaveTextContent('(2 of 2)')

    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(mock.api.audio.cancelConvert).toHaveBeenCalled()
    expect(screen.getByRole('status')).toHaveTextContent('Cancelling…')
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled()
    await act(async () => reply.resolve({ results: [] }))
    expect(onBusyChange).toHaveBeenLastCalledWith(false)
  })

  it('ignores progress when nothing is converting', () => {
    open()
    act(() => mock.emitConvertProgress({ done: 1, total: 2, file: 'x.shn' }))
    expect(screen.queryByRole('status')).toBeNull()
  })

  it('sums up a full conversion and carries on', async () => {
    const results = [
      { file: 'd1t01.shn', ok: true, output: 'd1t01.flac', checksum: 'ok', moved: true },
      { file: 'd1t02.shn', ok: true, output: 'd1t02.flac', checksum: 'none', moved: true }
    ]
    mock.api.audio.convert.mockResolvedValue({ results: results })
    const { user, onFinished } = open()
    await user.click(convertButton())
    expect(screen.getByRole('status')).toHaveTextContent(
      'Converted 2 files. 1 matched the folder’s checksums. 2 originals moved to shn/.'
    )
    await user.click(screen.getByRole('button', { name: 'Show the converted files' }))
    expect(onFinished).toHaveBeenCalledWith(results)
  })

  it('says which originals went to the trash, and which couldn’t', async () => {
    mock.api.audio.convert.mockResolvedValue({
      results: [
        { file: 'd1t01.shn', ok: true, output: 'd1t01.flac', checksum: 'none', trashed: true },
        {
          file: 'd1t02.shn',
          ok: true,
          output: 'd1t02.flac',
          checksum: 'none',
          notTrashed: 'No trash'
        }
      ]
    })
    const { user } = open()
    await user.click(screen.getByRole('radio', { name: 'Move them to the trash (Recycle Bin)' }))
    await user.click(convertButton())
    expect(screen.getByRole('status')).toHaveTextContent(
      'Converted 2 files. 1 original moved to the trash. 1 original couldn’t be moved to the trash, so it was left in place.'
    )
  })

  it('says when several originals couldn’t go to the trash', async () => {
    mock.api.audio.convert.mockResolvedValue({
      results: [
        { file: 'd1t01.shn', ok: true, output: 'd1t01.flac', notTrashed: 'No trash' },
        { file: 'd1t02.shn', ok: true, output: 'd1t02.flac', notTrashed: 'No trash' }
      ]
    })
    const { user } = open()
    await user.click(convertButton())
    expect(screen.getByRole('status')).toHaveTextContent(
      '2 originals couldn’t be moved to the trash, so they were left in place.'
    )
  })

  it('lists the files that didn’t convert', async () => {
    mock.api.audio.convert.mockResolvedValue({
      results: [
        { file: 'd1t01.shn', ok: true, output: 'd1t01.flac', checksum: 'none' },
        { file: 'd1t02.shn', ok: false, error: 'It doesn’t match its checksum in “gd.md5”.' }
      ]
    })
    const { user } = open()
    await user.click(screen.getByRole('radio', { name: 'Leave them where they are' }))
    await user.click(convertButton())
    expect(screen.getByRole('status')).toHaveTextContent('Converted 1 of 2 files.')
    expect(screen.getByRole('list', { name: 'Files not converted' })).toHaveTextContent(
      'd1t02.shn: It doesn’t match its checksum in “gd.md5”.'
    )
  })

  it('offers Close when nothing converted', async () => {
    mock.api.audio.convert.mockResolvedValue({
      results: [{ file: 'd1t01.shn', ok: false, error: 'Bad.' }]
    })
    const { user, onFinished } = open({ files: [files[0]] })
    await user.click(screen.getByRole('button', { name: 'Convert 1 file' }))
    await user.click(screen.getByRole('button', { name: 'Close' }))
    expect(onFinished).toHaveBeenCalled()
  })

  it('shows why it couldn’t start', async () => {
    mock.api.audio.convert.mockRejectedValue(new Error('Files are already being converted.'))
    const { user } = open()
    await user.click(convertButton())
    expect(screen.getByText('Files are already being converted.')).toBeInTheDocument()
    expect(convertButton()).toBeEnabled()
  })

  it('unsubscribes from progress when closed', () => {
    const { unmount } = render(
      <ConvertPanel folder="/f" files={files} onBusyChange={vi.fn()} onFinished={vi.fn()} />
    )
    expect(mock.convertListeners()).toBe(1)
    unmount()
    expect(mock.convertListeners()).toBe(0)
  })
})

describe('ConvertPanel: from a CD (a folder that can’t be written to)', () => {
  const cd = { folder: '/media/me/gd77-05-08', readOnly: true }

  it('asks where to save the files first, naming the folder after the CD', async () => {
    const { user } = open(cd)
    expect(await screen.findByRole('button', { name: 'Choose where to save…' })).toBeInTheDocument()
    expect(screen.queryByRole('radio', { name: 'Move them into a subfolder' })).toBeNull()
    expect(screen.getByRole('textbox', { name: 'Folder name' })).toHaveValue('gd77-05-08')
    expect(convertButton()).toBeDisabled()

    mock.api.audio.pickOutputFolder.mockResolvedValueOnce(null)
    await user.click(screen.getByRole('button', { name: 'Choose where to save…' }))
    expect(convertButton()).toBeDisabled()

    mock.api.audio.pickOutputFolder.mockResolvedValueOnce('/music')
    await user.click(screen.getByRole('button', { name: 'Choose where to save…' }))
    expect(screen.getByText('/music')).toBeInTheDocument()
    expect(convertButton()).toBeEnabled()
  })

  it('uses the remembered folder, and saves the new files in the named folder', async () => {
    mock.api.audio.outputFolder.mockResolvedValue('/music')
    mock.api.audio.convert.mockResolvedValue({
      results: [
        { file: 'd1t01.shn', ok: true, output: 'd1t01.flac', checksum: 'none' },
        { file: 'd1t02.shn', ok: true, output: 'd1t02.flac', checksum: 'none' }
      ]
    })
    const { user } = open(cd)
    expect(await screen.findByText('/music')).toBeInTheDocument()
    const name = screen.getByRole('textbox', { name: 'Folder name' })
    await user.clear(name)
    await user.type(name, 'Cornell 77')
    await user.click(convertButton())
    expect(mock.api.audio.convert).toHaveBeenCalledWith(
      expect.objectContaining({ originals: { mode: 'copy', name: 'Cornell 77' } })
    )
    expect(screen.getByRole('status')).toHaveTextContent('Converted 2 files. Saved in Cornell 77/.')
  })

  it('names the folder after the setlist text file for a whole drive', async () => {
    mock.api.audio.outputFolder.mockResolvedValue('/music')
    open({ folder: 'D:\\', readOnly: true, textFiles: ['gd77-05-08.txt'] })
    expect(await screen.findByText('/music')).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'Folder name' })).toHaveValue('gd77-05-08')
  })

  it('won’t convert into a folder name that can’t be used', async () => {
    mock.api.audio.outputFolder.mockResolvedValue('/music')
    const { user } = open(cd)
    await screen.findByText('/music')
    await user.clear(screen.getByRole('textbox', { name: 'Folder name' }))
    expect(screen.getByText('That can’t be used as a folder name.')).toBeInTheDocument()
    expect(convertButton()).toBeDisabled()
  })

  it('treats a failure to read the remembered folder as none, and shows a failure to choose', async () => {
    mock.api.audio.outputFolder.mockRejectedValue(new Error('gone'))
    mock.api.audio.pickOutputFolder.mockRejectedValueOnce(new Error('No dialog'))
    const { user } = open(cd)
    await user.click(await screen.findByRole('button', { name: 'Choose where to save…' }))
    expect(screen.getByText(/No dialog/)).toBeInTheDocument()
  })

  it('changes the remembered folder', async () => {
    mock.api.audio.outputFolder.mockResolvedValue('/music')
    mock.api.audio.pickOutputFolder.mockResolvedValueOnce('/other')
    const { user } = open(cd)
    await user.click(await screen.findByRole('button', { name: 'Choose…' }))
    expect(screen.getByText('/other')).toBeInTheDocument()
  })

  it('ignores the remembered folder if closed before it arrives', async () => {
    const later = deferred<string | null>()
    mock.api.audio.outputFolder.mockReturnValue(later.promise)
    const { unmount } = render(
      <ConvertPanel
        folder="/cd"
        files={files}
        readOnly
        onBusyChange={vi.fn()}
        onFinished={vi.fn()}
      />
    )
    unmount()
    await act(async () => later.resolve('/music'))
    expect(screen.queryByText('/music')).toBeNull()
  })
})

describe('ConvertPanel: in the background', () => {
  it('hands the request over instead of converting', async () => {
    mock.api.audio.outputFolder.mockResolvedValue('/music')
    const onStart = vi.fn()
    const { user, onBusyChange } = open({ folder: '/cd/gd84', readOnly: true, onStart })
    await screen.findByText('/music')
    expect(screen.getByText(/You can open other folders meanwhile/)).toBeInTheDocument()
    await user.click(convertButton())
    expect(onStart).toHaveBeenCalledWith(
      expect.objectContaining({ folder: '/cd/gd84', originals: { mode: 'copy', name: 'gd84' } })
    )
    expect(mock.api.audio.convert).not.toHaveBeenCalled()
    expect(onBusyChange).not.toHaveBeenCalled()
  })

  it('can’t start while another conversion runs in the background', () => {
    open({ blocked: true })
    expect(convertButton()).toBeDisabled()
    expect(screen.getByText('A CD is being ripped. This can start once it’s done.')).toBeVisible()
  })
})

describe('ConvertPanel: an audio CD', () => {
  const tracks: ConvertibleFile[] = [
    { name: 'Track01.cda', format: 'cda' },
    { name: 'Track02.cda', format: 'cda' }
  ]

  it('speaks of ripping tracks, and says how each track is read', async () => {
    mock.api.audio.outputFolder.mockResolvedValue('/music')
    const reply = deferred<unknown>()
    mock.api.audio.convert.mockReturnValue(reply.promise as never)
    const { user } = open({ folder: 'F:\\', files: tracks, readOnly: true, audioCd: true })
    expect(screen.getByText('2 CD tracks')).toBeInTheDocument()
    expect(screen.getByText(/once they’re ripped/)).toBeInTheDocument()
    expect(screen.getByText(/Each track is read twice/)).toBeInTheDocument()
    expect(await screen.findByText('/music')).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'Folder name' })).toHaveValue('CD')
    await user.click(screen.getByRole('button', { name: 'Rip 2 tracks' }))
    act(() => mock.emitConvertProgress({ done: 0, total: 2, file: 'Track01.cda' }))
    expect(screen.getByRole('status')).toHaveTextContent('Ripping Track01.cda (1 of 2)…')
    await act(async () =>
      reply.resolve({
        results: [
          { file: 'Track01.cda', ok: true, output: 'Track01.flac', checksum: 'none' },
          { file: 'Track02.cda', ok: false, error: 'The disc couldn’t be read.' }
        ]
      })
    )
    expect(screen.getAllByRole('status')[0]).toHaveTextContent(
      'Ripped 1 of 2 tracks. Saved in CD/.'
    )
  })

  it('can rip to WAV, and remembers the choice', async () => {
    mock.api.audio.outputFolder.mockResolvedValue('/music')
    mock.api.audio.convert.mockReturnValue(new Promise(() => undefined))
    const { user } = open({ folder: 'F:\\', files: tracks, readOnly: true, audioCd: true })
    expect(screen.queryByText(/can’t tag WAV files/)).toBeNull()
    await user.click(screen.getByRole('radio', { name: 'WAV (uncompressed)' }))
    expect(screen.getByText(/can’t tag WAV files/)).toBeInTheDocument()
    expect(screen.getByText(/once they’re ripped to FLAC or MP3/)).toBeInTheDocument()
    expect(screen.queryByRole('combobox', { name: 'Compression' })).toBeNull()
    await screen.findByText('/music')
    await user.click(screen.getByRole('button', { name: 'Rip 2 tracks' }))
    expect(mock.api.audio.convert).toHaveBeenCalledWith(
      expect.objectContaining({
        output: { format: 'wav' },
        originals: { mode: 'copy', name: 'CD' }
      })
    )
    expect(localStorage.getItem('setscribe.convert.format')).toBe('"wav"')
  })

  it('offers WAV only when ripping a CD, falling back to FLAC otherwise', () => {
    localStorage.setItem('setscribe.convert.format', '"wav"')
    open()
    expect(screen.queryByRole('radio', { name: 'WAV (uncompressed)' })).toBeNull()
    expect(screen.getByRole('radio', { name: 'FLAC (lossless)' })).toBeChecked()
  })

  it('doesn’t mention reading twice for a CD’s WAV or AIFF tracks', () => {
    open({ readOnly: true, audioCd: true })
    expect(screen.getByRole('button', { name: 'Rip 2 tracks' })).toBeInTheDocument()
    expect(screen.queryByText(/Each track is read twice/)).toBeNull()
  })
})
