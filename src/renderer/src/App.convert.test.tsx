// @vitest-environment jsdom
// App: converting SHN and other formats. Setup: test-utils/app-harness.tsx.
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { deferred } from './test-utils/api-mock'
import { mock, sourceBar, finder, choose, start } from './test-utils/app-harness'

describe('App: converting SHN and other formats', () => {
  const shnFolder = {
    folder: '/music/gd84-12-29',
    files: [],
    convertible: {
      files: [
        { name: 'd1t01.shn', format: 'shn' },
        { name: 'd1t02.shn', format: 'shn' }
      ],
      about: { sampleRate: 44100, channels: 2, bits: 16 }
    }
  }
  const converted = {
    folder: '/music/gd84-12-29',
    files: [
      { name: 'd1t01.flac', title: 'Bertha', tags: {} },
      { name: 'd1t02.flac', title: 'Deal', tags: {} }
    ]
  }

  it('offers to convert a folder of only SHN files, then opens the new files to tag', async () => {
    const user = start()
    await choose(user, shnFolder)
    const panel = screen.getByRole('region', { name: 'Convert files' })
    expect(panel).toHaveTextContent('2 SHN files')
    expect(screen.queryByText(/There are no audio files/)).toBeNull()

    const reply = deferred<unknown[]>()
    mock.api.audio.convert.mockReturnValue(reply.promise)
    await user.click(within(panel).getByRole('button', { name: 'Convert 2 files' }))
    // The folder can't be changed meanwhile.
    expect(screen.getByRole('button', { name: 'Choose folder…' })).toBeDisabled()
    await act(async () =>
      reply.resolve([
        { file: 'd1t01.shn', ok: true, output: 'd1t01.flac', checksum: 'none', moved: true },
        { file: 'd1t02.shn', ok: true, output: 'd1t02.flac', checksum: 'none', moved: true }
      ])
    )
    expect(screen.getByRole('button', { name: 'Choose folder…' })).toBeEnabled()

    mock.api.audio.rescan.mockResolvedValueOnce(converted)
    await user.click(within(panel).getByRole('button', { name: 'Show the converted files' }))
    expect(await screen.findByLabelText('Title of track 1')).toHaveValue('Bertha')
    expect(screen.queryByRole('region', { name: 'Convert files' })).toBeNull()
    // Without a text file listing the tracks, the search opens, filled in from the folder's name.
    await waitFor(() => expect(finder()).toBeInTheDocument())
    expect(within(finder()).getByLabelText('Band')).toHaveValue('Grateful Dead')
    expect(within(finder()).getByLabelText('Date (optional)')).toHaveValue('1984-12-29')
    expect(mock.api.setlist.findArtists).not.toHaveBeenCalled()
  })

  it('fills the tags in from a text file listing the tracks, once converted', async () => {
    const user = start()
    await choose(user, shnFolder)
    mock.api.audio.convert.mockResolvedValue([
      { file: 'd1t01.shn', ok: true, output: 'd1t01.flac', checksum: 'ok', moved: true },
      { file: 'd1t02.shn', ok: true, output: 'd1t02.flac', checksum: 'ok', moved: true }
    ])
    await user.click(screen.getByRole('button', { name: 'Convert 2 files' }))
    mock.api.audio.rescan.mockResolvedValueOnce({
      ...converted,
      setlists: [
        {
          name: 'gd84-12-29.txt',
          setlist: {
            artist: 'Grateful Dead',
            date: '1984-12-29',
            venue: 'Civic Center',
            city: 'San Francisco',
            state: 'CA',
            tracks: [
              { title: 'Shakedown Street', disc: 1, track: 1 },
              { title: 'Mama Tried', disc: 1, track: 2 }
            ]
          }
        }
      ]
    })
    await user.click(screen.getByRole('button', { name: 'Show the converted files' }))
    await waitFor(() => expect(sourceBar()).toHaveTextContent('from gd84-12-29.txt'))
    // No file chooser: the text file was opened straight away, and the search stays closed.
    expect(mock.api.audio.pickSetlist).not.toHaveBeenCalled()
    expect(screen.queryByRole('dialog', { name: 'Find the show' })).toBeNull()
    expect(screen.getByLabelText('Title of track 1')).toHaveValue('Shakedown Street')
    expect(screen.getByLabelText('Title of track 2')).toHaveValue('Mama Tried')
    expect(screen.getByLabelText('Shared album')).toHaveValue(
      '1984-12-29 Civic Center - San Francisco, CA'
    )
  })

  it('still says there’s no audio when nothing can be converted either', async () => {
    const user = start()
    await choose(user, { folder: '/music/empty', files: [] })
    expect(screen.getByText(/There are no audio files/)).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Convert files' })).toBeNull()
  })

  it('says .cda tracks can only be ripped on Windows when they can’t be read here', async () => {
    const user = start()
    await choose(user, { folder: '/music/copied', files: [], audioCd: true })
    expect(screen.getByText(/SetScribe can rip them only on Windows/)).toBeInTheDocument()
  })

  it('offers to rip an audio CD', async () => {
    const user = start()
    mock.api.audio.outputFolder.mockResolvedValue('/music')
    await choose(user, {
      folder: 'F:\\',
      files: [],
      audioCd: true,
      convertible: { files: [{ name: 'Track01.cda', format: 'cda' }], readOnly: true }
    })
    const panel = screen.getByRole('region', { name: 'Convert files' })
    expect(
      within(panel).getByRole('heading', { name: /Rip the CD to FLAC or MP3/ })
    ).toBeInTheDocument()
    expect(within(panel).getByRole('button', { name: 'Rip 1 track' })).toBeInTheDocument()
  })

  it('saves files from a CD elsewhere, then opens that folder with the search filled in from it', async () => {
    const user = start()
    mock.api.audio.outputFolder.mockResolvedValue('/music')
    await choose(user, {
      folder: 'D:\\',
      files: [],
      convertible: { ...shnFolder.convertible, readOnly: true },
      setlists: [{ name: 'gd84-12-29.txt', setlist: { tracks: [] } }]
    })
    const panel = screen.getByRole('region', { name: 'Convert files' })
    expect(await within(panel).findByText('/music')).toBeInTheDocument()
    expect(within(panel).getByRole('textbox', { name: 'Folder name' })).toHaveValue('gd84-12-29')
    mock.api.audio.convert.mockResolvedValue([
      { file: 'd1t01.shn', ok: true, output: 'd1t01.flac', checksum: 'none' },
      { file: 'd1t02.shn', ok: true, output: 'd1t02.flac', checksum: 'none' }
    ])
    await user.click(within(panel).getByRole('button', { name: 'Convert 2 files' }))
    expect(mock.api.audio.convert).toHaveBeenCalledWith(
      expect.objectContaining({ originals: { mode: 'copy', name: 'gd84-12-29' } })
    )
    mock.api.audio.rescan.mockResolvedValueOnce({ ...converted, folder: '/music/gd84-12-29' })
    await user.click(within(panel).getByRole('button', { name: 'Show the converted files' }))
    expect(await screen.findByLabelText('Title of track 1')).toHaveValue('Bertha')
    await waitFor(() => expect(finder()).toBeInTheDocument())
    expect(within(finder()).getByLabelText('Date (optional)')).toHaveValue('1984-12-29')
  })

  it('stays put if the folder can’t be read again', async () => {
    const user = start()
    await choose(user, shnFolder)
    mock.api.audio.convert.mockResolvedValue([{ file: 'd1t01.shn', ok: false, error: 'Bad.' }])
    await user.click(screen.getByRole('button', { name: 'Convert 2 files' }))
    mock.api.audio.rescan.mockRejectedValueOnce(new Error('gone'))
    await user.click(screen.getByRole('button', { name: 'Close' }))
    expect(screen.queryByRole('table', { name: 'Tracks' })).toBeNull()
  })

  it('doesn’t open the search when nothing converted', async () => {
    const user = start()
    await choose(user, shnFolder)
    mock.api.audio.convert.mockResolvedValue([{ file: 'd1t01.shn', ok: false, error: 'Bad.' }])
    await user.click(screen.getByRole('button', { name: 'Convert 2 files' }))
    mock.api.audio.rescan.mockResolvedValueOnce(converted)
    await user.click(screen.getByRole('button', { name: 'Close' }))
    expect(await screen.findByLabelText('Title of track 1')).toHaveValue('Bertha')
    expect(screen.queryByRole('dialog', { name: 'Find the show' })).toBeNull()
  })

  it('notes SHN files beside other audio, and converts them in a dialog', async () => {
    const user = start()
    await choose(user, {
      folder: '/music/gd84',
      files: [{ name: 'd1t01.flac', title: 'Bertha', tags: {} }],
      convertible: {
        files: [
          { name: 'd1t01.shn', format: 'shn' },
          { name: 'd1t02.shn', format: 'shn' }
        ]
      }
    })
    // d1t01.shn already has its FLAC, so only one file is left to convert.
    const note = screen.getByText(/1 SHN file here can’t be played or tagged/)
    await user.click(within(note).getByRole('button', { name: 'Convert…' }))
    const dialog = screen.getByRole('dialog', { name: 'Convert to FLAC or MP3' })
    await user.click(within(dialog).getByRole('button', { name: 'Not now' }))
    expect(screen.queryByRole('dialog', { name: 'Convert to FLAC or MP3' })).toBeNull()

    await user.click(within(note).getByRole('button', { name: 'Convert…' }))
    const reply = deferred<unknown[]>()
    mock.api.audio.convert.mockReturnValue(reply.promise)
    await user.click(screen.getByRole('button', { name: 'Convert 1 file' }))
    // Escape doesn't close it while converting.
    fireEvent(screen.getByRole('dialog'), new Event('cancel', { cancelable: true }))
    expect(screen.getByRole('dialog', { name: 'Convert to FLAC or MP3' })).toBeInTheDocument()
    await act(async () =>
      reply.resolve([{ file: 'd1t02.shn', ok: true, output: 'd1t02.flac', checksum: 'none' }])
    )
    mock.api.audio.rescan.mockResolvedValueOnce(converted)
    await user.click(screen.getByRole('button', { name: 'Show the converted files' }))
    expect(await screen.findByLabelText('Title of track 2')).toHaveValue('Deal')
    expect(screen.queryByRole('dialog', { name: 'Convert to FLAC or MP3' })).toBeNull()
  })

  it('closes the dialog with Escape when not converting', async () => {
    const user = start()
    await choose(user, {
      folder: '/music/gd84',
      files: [{ name: 'a.flac', title: 'A', tags: {} }],
      convertible: { files: [{ name: 'b.shn', format: 'shn' }] }
    })
    await user.click(screen.getByRole('button', { name: 'Convert…' }))
    fireEvent(screen.getByRole('dialog'), new Event('cancel', { cancelable: true }))
    expect(screen.queryByRole('dialog', { name: 'Convert to FLAC or MP3' })).toBeNull()
  })
})
