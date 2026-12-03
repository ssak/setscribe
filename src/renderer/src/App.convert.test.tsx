// @vitest-environment jsdom
// App: converting SHN and other formats. Setup: test-utils/app-harness.tsx.
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { deferred } from './test-utils/api-mock'
import {
  choose,
  finder,
  gdFolder,
  mock,
  sourceBar,
  start,
  type User
} from './test-utils/app-harness'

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

    const reply = deferred<unknown>()
    mock.api.audio.convert.mockReturnValue(reply.promise)
    await user.click(within(panel).getByRole('button', { name: 'Convert 2 files' }))
    // The folder can't be changed meanwhile.
    expect(screen.getByRole('button', { name: 'Choose folder…' })).toBeDisabled()
    await act(async () =>
      reply.resolve({
        results: [
          { file: 'd1t01.shn', ok: true, output: 'd1t01.flac', checksum: 'none', moved: true },
          { file: 'd1t02.shn', ok: true, output: 'd1t02.flac', checksum: 'none', moved: true }
        ]
      })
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
    mock.api.audio.convert.mockResolvedValue({
      results: [
        { file: 'd1t01.shn', ok: true, output: 'd1t01.flac', checksum: 'ok', moved: true },
        { file: 'd1t02.shn', ok: true, output: 'd1t02.flac', checksum: 'ok', moved: true }
      ]
    })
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
      within(panel).getByRole('heading', { name: /Rip the CD to FLAC, MP3 or WAV/ })
    ).toBeInTheDocument()
    expect(within(panel).getByRole('button', { name: 'Rip 1 track' })).toBeInTheDocument()
  })

  it('stays put if the folder can’t be read again', async () => {
    const user = start()
    await choose(user, shnFolder)
    mock.api.audio.convert.mockResolvedValue({
      results: [{ file: 'd1t01.shn', ok: false, error: 'Bad.' }]
    })
    await user.click(screen.getByRole('button', { name: 'Convert 2 files' }))
    mock.api.audio.rescan.mockRejectedValueOnce(new Error('gone'))
    await user.click(screen.getByRole('button', { name: 'Close' }))
    expect(screen.queryByRole('table', { name: 'Tracks' })).toBeNull()
  })

  it('doesn’t open the search when nothing converted', async () => {
    const user = start()
    await choose(user, shnFolder)
    mock.api.audio.convert.mockResolvedValue({
      results: [{ file: 'd1t01.shn', ok: false, error: 'Bad.' }]
    })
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
    const reply = deferred<unknown>()
    mock.api.audio.convert.mockReturnValue(reply.promise)
    await user.click(screen.getByRole('button', { name: 'Convert 1 file' }))
    // Escape doesn't close it while converting.
    fireEvent(screen.getByRole('dialog'), new Event('cancel', { cancelable: true }))
    expect(screen.getByRole('dialog', { name: 'Convert to FLAC or MP3' })).toBeInTheDocument()
    await act(async () =>
      reply.resolve({
        results: [{ file: 'd1t02.shn', ok: true, output: 'd1t02.flac', checksum: 'none' }]
      })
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

describe('App: ripping a CD in the background', () => {
  const cd = {
    folder: 'F:\\',
    files: [],
    audioCd: true,
    convertible: {
      files: [
        { name: 'Track01.cda', format: 'cda' },
        { name: 'Track02.cda', format: 'cda' }
      ],
      readOnly: true
    },
    setlists: [{ name: 'gd84-12-29.txt', setlist: { tracks: [] } }]
  }
  const ripped = (name = 'gd84-12-29'): unknown => ({
    results: [
      { file: 'Track01.cda', ok: true, output: 'Track01.flac', checksum: 'none' },
      { file: 'Track02.cda', ok: true, output: 'Track02.flac', checksum: 'none' }
    ],
    savedIn: `/music/${name}`
  })
  const savedFolder = {
    folder: '/music/gd84-12-29',
    files: [
      { name: 'Track01.flac', tags: {} },
      { name: 'Track02.flac', tags: {} }
    ],
    setlists: [
      {
        name: 'gd84-12-29.txt',
        setlist: {
          artist: 'Grateful Dead',
          date: '1984-12-29',
          tracks: [
            { title: 'Shakedown Street', disc: 1, track: 1 },
            { title: 'Mama Tried', disc: 1, track: 2 }
          ]
        }
      }
    ]
  }
  const inboxButton = (): HTMLElement => screen.getByRole('button', { name: /^Rips/ })
  const inbox = (): HTMLElement => screen.getByRole('region', { name: 'Rips' })
  const progress = (): HTMLElement => screen.getByRole('dialog', { name: 'Ripping the CD' })
  const ripButton = (): HTMLElement => screen.getByRole('button', { name: 'Rip 2 tracks' })

  /**
   * Opens the CD and starts ripping it, with the remembered output folder.
   *
   * @param user - The user-event instance.
   * @param reply - What the rip gives back.
   */
  async function rip(user: User, reply: Promise<unknown>): Promise<void> {
    mock.api.audio.outputFolder.mockResolvedValue('/music')
    mock.api.audio.convert.mockReturnValueOnce(reply)
    if (!screen.queryByText(cd.folder)) await choose(user, cd)
    await screen.findByText('/music')
    await user.click(ripButton())
  }

  /**
   * Rips the CD, waits until it's in the inbox, and opens the inbox.
   *
   * @param user - The user-event instance.
   * @param outcome - What the rip gives back.
   */
  async function ripAndOpenInbox(user: User, outcome: unknown = ripped()): Promise<void> {
    await rip(user, Promise.resolve(outcome))
    await waitFor(() => expect(inboxButton()).toHaveAccessibleName('Rips: 1 waiting'))
    if (!screen.queryByRole('region', { name: 'Rips' })) await user.click(inboxButton())
  }

  it('moves the rip to the inbox once started, then waits there to be opened', async () => {
    const user = start()
    expect(inboxButton()).toHaveAccessibleName('Rips')
    const reply = deferred<unknown>()
    await rip(user, reply.promise)
    expect(mock.api.audio.convert).toHaveBeenCalledWith(
      expect.objectContaining({ originals: { mode: 'copy', name: 'gd84-12-29' } })
    )
    // The rip panel goes; the inbox opens to show where the rip went.
    expect(screen.queryByRole('region', { name: 'Convert files' })).toBeNull()
    expect(screen.queryByRole('button', { name: /^Rip / })).toBeNull()
    expect(screen.getByRole('region', { name: 'Start' })).toHaveTextContent(
      'Open a show’s folder to see its tags'
    )
    expect(inboxButton()).toHaveAccessibleName('Rips: 1 in progress')
    expect(inbox()).toHaveTextContent('Ripping gd84-12-29: track 1 of 2…')
    act(() => mock.emitConvertProgress({ done: 1, total: 2, file: 'Track02.cda' }))
    expect(inbox()).toHaveTextContent('Ripping gd84-12-29: track 2 of 2…')

    // The folder bar stays usable.
    expect(screen.getByRole('button', { name: 'Choose folder…' })).toBeEnabled()
    await choose(user, gdFolder)
    expect(await screen.findByLabelText('Title of track 1')).toHaveValue('tuning')
    expect(screen.queryByRole('region', { name: 'Rips' })).toBeNull()

    await act(async () => reply.resolve(ripped()))
    // The badge counts it; nothing opens by itself.
    expect(inboxButton()).toHaveAccessibleName('Rips: 1 waiting')
    expect(inboxButton()).toHaveTextContent('1')
    expect(screen.getByLabelText('Title of track 1')).toHaveValue('tuning')

    await user.click(inboxButton())
    expect(inboxButton()).toHaveAttribute('aria-expanded', 'true')
    expect(inbox()).toHaveTextContent('Ripped 2 tracks. Saved in gd84-12-29/.')
    mock.api.audio.openRecent.mockResolvedValueOnce(savedFolder)
    await user.click(within(inbox()).getByRole('button', { name: 'Open gd84-12-29' }))
    expect(mock.api.audio.openRecent).toHaveBeenCalledWith('/music/gd84-12-29')
    expect(screen.queryByRole('region', { name: 'Rips' })).toBeNull()
    await waitFor(() => expect(sourceBar()).toHaveTextContent('from gd84-12-29.txt'))
    expect(screen.getByLabelText('Title of track 1')).toHaveValue('Shakedown Street')
    expect(inboxButton()).toHaveAccessibleName('Rips')
    expect(inboxButton()).not.toHaveTextContent(/\d/)
  })

  it('reopens the rip’s progress from the inbox, hides it again, and cancels it there', async () => {
    const user = start()
    const reply = deferred<unknown>()
    await rip(user, reply.promise)
    act(() => mock.emitConvertProgress({ done: 0, total: 2, file: 'Track01.cda' }))
    await user.click(within(inbox()).getByRole('button', { name: /^Ripping gd84-12-29/ }))
    expect(screen.queryByRole('region', { name: 'Rips' })).toBeNull()
    expect(within(progress()).getByRole('status')).toHaveTextContent(
      'Ripping gd84-12-29: track 1 of 2… (Track01.cda)'
    )
    // Hide puts it away again; the rip carries on.
    await user.click(within(progress()).getByRole('button', { name: 'Hide' }))
    expect(mock.api.audio.cancelConvert).not.toHaveBeenCalled()
    expect(screen.queryByRole('dialog', { name: 'Ripping the CD' })).toBeNull()

    await user.click(inboxButton())
    await user.click(within(inbox()).getByRole('button', { name: /^Ripping gd84-12-29/ }))
    fireEvent(progress(), new Event('cancel', { cancelable: true }))
    expect(screen.queryByRole('dialog', { name: 'Ripping the CD' })).toBeNull()

    await user.click(inboxButton())
    await user.click(within(inbox()).getByRole('button', { name: /^Ripping gd84-12-29/ }))
    await user.click(within(progress()).getByRole('button', { name: 'Cancel the rip' }))
    expect(mock.api.audio.cancelConvert).toHaveBeenCalled()
    expect(within(progress()).getByRole('status')).toHaveTextContent('Cancelling gd84-12-29…')
    expect(within(progress()).getByRole('button', { name: 'Cancel the rip' })).toBeDisabled()
    // It closes by itself once the rip ends, and the failure waits in the inbox.
    await act(async () => reply.reject(new Error('Choose where to save the files first.')))
    expect(screen.queryByRole('dialog', { name: 'Ripping the CD' })).toBeNull()
    await user.click(inboxButton())
    expect(inbox()).toHaveTextContent('gd84-12-29: Choose where to save the files first.')
    // The CD's rip panel is back.
    expect(ripButton()).toBeEnabled()
  })

  it('counts each finished rip, newest first, until each is opened or dismissed', async () => {
    const user = start()
    await rip(user, Promise.resolve(ripped()))
    await waitFor(() => expect(ripButton()).toBeEnabled())

    const name = screen.getByRole('textbox', { name: 'Folder name' })
    await user.clear(name)
    await user.type(name, 'second')
    await rip(
      user,
      Promise.resolve({
        results: [
          { file: 'Track01.cda', ok: false, error: 'The disc couldn’t be read.' },
          { file: 'Track02.cda', ok: false, error: 'Cancelled.' }
        ]
      })
    )
    await waitFor(() => expect(inboxButton()).toHaveAccessibleName('Rips: 2 waiting'))
    expect(inboxButton()).toHaveTextContent('2')
    const dismiss = within(inbox()).getAllByRole('button', { name: /^Dismiss/ })
    expect(dismiss.map((b) => b.getAttribute('aria-label'))).toEqual([
      'Dismiss second',
      'Dismiss gd84-12-29'
    ])
    expect(inbox()).toHaveTextContent('Ripped 0 of 2 tracks.')
    expect(within(inbox()).getByRole('list', { name: 'Not saved in second' })).toHaveTextContent(
      'Track01.cda: The disc couldn’t be read.'
    )
    // Nothing was saved, so there's nothing to open.
    expect(within(inbox()).queryByRole('button', { name: 'Open second' })).toBeNull()

    await user.click(within(inbox()).getByRole('button', { name: 'Dismiss second' }))
    expect(inboxButton()).toHaveAccessibleName('Rips: 1 waiting')
    await user.click(within(inbox()).getByRole('button', { name: 'Dismiss gd84-12-29' }))
    expect(inboxButton()).toHaveAccessibleName('Rips')
    expect(inbox()).toHaveTextContent('Nothing waiting.')
  })

  it('closes the list with Escape, a click elsewhere, or the button again', async () => {
    const user = start()
    await ripAndOpenInbox(user)
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('region', { name: 'Rips' })).toBeNull()
    await user.click(inboxButton())
    // A click inside keeps it open.
    await user.click(inbox())
    expect(inbox()).toBeInTheDocument()
    await user.click(screen.getByRole('heading', { name: /Rip the CD/ }))
    expect(screen.queryByRole('region', { name: 'Rips' })).toBeNull()
    await user.click(inboxButton())
    await user.keyboard('a')
    expect(inbox()).toBeInTheDocument()
    await user.click(inboxButton())
    expect(screen.queryByRole('region', { name: 'Rips' })).toBeNull()
  })

  it('opens the folder when the system notification is clicked', async () => {
    const user = start()
    await rip(user, Promise.resolve(ripped()))
    await waitFor(() => expect(inboxButton()).toHaveAccessibleName('Rips: 1 waiting'))
    mock.api.audio.openRecent.mockResolvedValueOnce(savedFolder)
    await act(async () => mock.emitOpenConverted('/music/gd84-12-29'))
    await waitFor(() => expect(sourceBar()).toHaveTextContent('from gd84-12-29.txt'))
    expect(inboxButton()).toHaveAccessibleName('Rips')
  })

  it('keeps it in the inbox if the folder can’t be opened', async () => {
    const user = start()
    await ripAndOpenInbox(user)
    mock.api.audio.openRecent.mockRejectedValueOnce(
      new Error('The folder can’t be found any more.')
    )
    await user.click(within(inbox()).getByRole('button', { name: 'Open gd84-12-29' }))
    expect(await screen.findByText(/can’t be found any more/)).toBeInTheDocument()
    expect(inboxButton()).toHaveAccessibleName('Rips: 1 waiting')
  })

  it('opens the search when the folder has no text file listing the tracks', async () => {
    const user = start()
    await ripAndOpenInbox(user)
    mock.api.audio.openRecent.mockResolvedValueOnce({ ...savedFolder, setlists: [] })
    await user.click(within(inbox()).getByRole('button', { name: 'Open gd84-12-29' }))
    await waitFor(() => expect(finder()).toBeInTheDocument())
    expect(within(finder()).getByLabelText('Date (optional)')).toHaveValue('1984-12-29')
  })

  it('closes the Convert dialog once a conversion from a CD starts', async () => {
    const user = start()
    mock.api.audio.outputFolder.mockResolvedValue('/music')
    mock.api.audio.convert.mockReturnValueOnce(new Promise(() => {}))
    await choose(user, {
      folder: '/media/cd/gd84',
      files: [{ name: 'd1t01.flac', title: 'Bertha', tags: {} }],
      convertible: { files: [{ name: 'd1t02.shn', format: 'shn' }], readOnly: true }
    })
    await user.click(screen.getByRole('button', { name: 'Convert…' }))
    const dialog = screen.getByRole('dialog', { name: 'Convert to FLAC or MP3' })
    await within(dialog).findByText('/music')
    await user.click(within(dialog).getByRole('button', { name: 'Convert 1 file' }))
    expect(screen.queryByRole('dialog', { name: 'Convert to FLAC or MP3' })).toBeNull()
    expect(inbox()).toHaveTextContent('Converting gd84: file 1 of 1…')
  })

  it('speaks of converting for a data CD', async () => {
    const user = start()
    mock.api.audio.outputFolder.mockResolvedValue('/music')
    mock.api.audio.convert.mockReturnValueOnce(new Promise(() => {}))
    await choose(user, {
      folder: '/media/cd/gd84-12-29',
      files: [],
      convertible: {
        files: [
          { name: 'd1t01.shn', format: 'shn' },
          { name: 'd1t02.shn', format: 'shn' }
        ],
        readOnly: true
      }
    })
    await screen.findByText('/music')
    await user.click(screen.getByRole('button', { name: 'Convert 2 files' }))
    expect(screen.queryByRole('region', { name: 'Convert files' })).toBeNull()
    await user.click(within(inbox()).getByRole('button', { name: /^Converting gd84-12-29/ }))
    const dialog = screen.getByRole('dialog', { name: 'Converting' })
    expect(within(dialog).getByRole('status')).toHaveTextContent(
      'Converting gd84-12-29: file 1 of 2…'
    )
    expect(within(dialog).getByRole('button', { name: 'Cancel converting' })).toBeEnabled()
  })

  it('makes another CD wait until the rip is done', async () => {
    const user = start()
    await rip(user, new Promise(() => {}))
    await choose(user, { ...cd, folder: 'G:\\' })
    await screen.findByText('/music')
    expect(ripButton()).toBeDisabled()
    expect(screen.getByText('A CD is being ripped. This can start once it’s done.')).toBeVisible()
  })

  it('keeps conversions in a folder that can be written to waiting until it’s done', async () => {
    const user = start()
    await rip(user, new Promise(() => {}))
    await choose(user, {
      folder: '/music/gd84',
      files: [{ name: 'd1t01.flac', title: 'Bertha', tags: {} }],
      convertible: { files: [{ name: 'd1t02.shn', format: 'shn' }] }
    })
    await user.click(screen.getByRole('button', { name: 'Convert…' }))
    const dialog = screen.getByRole('dialog', { name: 'Convert to FLAC or MP3' })
    expect(within(dialog).getByRole('button', { name: 'Convert 1 file' })).toBeDisabled()
  })
})
