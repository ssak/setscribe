// @vitest-environment jsdom
// App: starting, opening folders, recent folders, the API key and help. Setup: test-utils/app-harness.tsx.
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import App from './App'
import { deferred } from './test-utils/api-mock'
import { gdFolder, mock, sourceBar, choose, start } from './test-utils/app-harness'

describe('App: before a folder is opened', () => {
  it('points to Choose folder, the only way to start', () => {
    start()
    const panel = screen.getByRole('region', { name: 'Start' })
    expect(panel).toHaveTextContent('Choose folder to pick the show.')
    // The header's button is the only one that chooses a folder.
    expect(screen.getAllByRole('button', { name: /folder…$/ })).toHaveLength(1)
    // Searching needs a folder to tag.
    expect(screen.queryByRole('button', { name: /Find the show/ })).toBeNull()
    expect(screen.queryByRole('table', { name: 'Tracks' })).toBeNull()
  })
})

describe('App: opening a folder', () => {
  it('shows its files’ own tags straight away, ready to type over', async () => {
    const user = start()
    await choose(user, gdFolder)
    expect(sourceBar()).toHaveTextContent('Tag Source')
    expect(sourceBar()).toHaveTextContent('Grateful Dead · 1977-05-08, from the folder.')
    expect(screen.getByLabelText('Title of track 1')).toHaveValue('tuning')
    expect(screen.getByLabelText('Title of track 2')).toHaveValue('Minglewood')
    expect(screen.getByLabelText('Shared artist')).toHaveValue('Grateful Dead')
    expect(screen.getByLabelText('Shared genre')).toHaveValue('Rock')
    expect(screen.getByRole('heading', { name: '2 files' })).toBeInTheDocument()
    // The search is filled in but not run.
    expect(mock.api.setlist.findArtists).not.toHaveBeenCalled()
  })

  it('starts over from the next folder, closing what was open', async () => {
    const user = start()
    await choose(user, gdFolder)
    await user.type(screen.getByLabelText('Title of track 1'), '!')
    await choose(user, {
      folder: '/music/misc',
      files: [{ name: 'a.flac', title: 'A song', tags: {} }]
    })
    expect(screen.getByLabelText('Title of track 1')).toHaveValue('A song')
    expect(screen.getAllByLabelText(/^Title of track/)).toHaveLength(1)
  })

  it('does nothing when the picker is cancelled, and shows its errors', async () => {
    const user = start()
    mock.api.audio.pickFolder.mockResolvedValueOnce(null)
    await user.click(screen.getByRole('button', { name: 'Choose folder…' }))
    expect(screen.queryByRole('table', { name: 'Tracks' })).toBeNull()
    mock.api.audio.pickFolder.mockRejectedValueOnce(new Error('EACCES'))
    await user.click(screen.getByRole('button', { name: 'Choose folder…' }))
    expect(await screen.findByText('EACCES')).toBeInTheDocument()
  })

  it('says when the folder has no audio files', async () => {
    const user = start()
    await choose(user, { folder: '/empty', files: [] })
    expect(
      screen.getByText('There are no audio files (FLAC, MP3, AAC, M4A) in that folder.')
    ).toBeInTheDocument()
    expect(screen.queryByRole('table', { name: 'Tracks' })).toBeNull()
  })

  it('stops playback when another folder is chosen', async () => {
    const user = start()
    await choose(user, gdFolder)
    await user.click(screen.getByRole('button', { name: 'Play d1t01.flac' }))
    await choose(user, { folder: '/music/b', files: [{ name: 'b.flac', tags: {} }] })
    expect(document.querySelector('audio')!.hasAttribute('src')).toBe(false)
  })

  it('reloads the files, keeping the edits, and shows why it couldn’t', async () => {
    const user = start()
    await choose(user, gdFolder)
    await user.type(screen.getByLabelText('Title of track 2'), ' Blues')
    mock.api.audio.rescan.mockResolvedValueOnce({
      ...gdFolder,
      files: [...gdFolder.files, { name: 'd1t03.flac', tags: {} }]
    })
    await user.click(screen.getByRole('button', { name: /Reload/ }))
    expect(await screen.findByText('d1t03.flac')).toBeInTheDocument()
    expect(screen.getByLabelText('Title of track 2')).toHaveValue('Minglewood Blues')

    mock.api.audio.rescan.mockRejectedValueOnce(new Error('ENOENT: the folder is gone'))
    await user.click(screen.getByRole('button', { name: /Reload/ }))
    expect(await screen.findByText('ENOENT: the folder is gone')).toBeInTheDocument()
  })

  it('locks the folder buttons while tags are being written', async () => {
    const user = start()
    // An album title is needed before writing.
    await choose(user, {
      ...gdFolder,
      files: gdFolder.files.map((f) => ({ ...f, tags: { ...f.tags, ALBUM: ['Barton Hall'] } }))
    })
    const pending = deferred<unknown>()
    mock.api.audio.write.mockReturnValueOnce(pending.promise)
    await user.click(screen.getByRole('button', { name: 'Review & write' }))
    await user.click(screen.getByRole('button', { name: /^Write \d+ fields? to/ }))
    expect(screen.getByRole('button', { name: 'Choose folder…', hidden: true })).toBeDisabled()
    await act(async () => pending.resolve([]))
    expect(screen.getByRole('button', { name: 'Choose folder…', hidden: true })).toBeEnabled()
  })
})

describe('App: recent folders', () => {
  const recentMenu = (): HTMLSelectElement =>
    screen.getByRole('combobox', { name: 'Recent folders' })

  it('offers no menu until a folder has been opened', async () => {
    render(<App />)
    await act(async () => {})
    expect(mock.api.audio.recentFolders).toHaveBeenCalledOnce()
    expect(screen.queryByRole('combobox', { name: 'Recent folders' })).toBeNull()
  })

  it('lists folders opened before, by name and location', async () => {
    // A drive's root (e.g. a whole SD card on Windows) has no location to show.
    mock.api.audio.recentFolders.mockResolvedValue([
      '/music/gd77-05-08',
      '/music/gd85-09-03',
      'M:\\'
    ])
    render(<App />)
    await screen.findByRole('combobox', { name: 'Recent folders' })
    expect(
      within(recentMenu())
        .getAllByRole('option')
        .map((o) => o.textContent)
    ).toEqual(['Recent folders…', 'gd77-05-08  —  /music', 'gd85-09-03  —  /music', 'M:'])
  })

  it('reopens a recent folder without the picker, showing its tags', async () => {
    const user = userEvent.setup()
    mock.api.audio.recentFolders.mockResolvedValue(['/music/gd77-05-08'])
    mock.api.audio.openRecent.mockResolvedValueOnce({
      folder: '/music/gd77-05-08',
      files: [{ name: '01.flac', title: 'Bertha', tags: {} }]
    })
    render(<App />)
    await user.selectOptions(
      await screen.findByRole('combobox', { name: 'Recent folders' }),
      '/music/gd77-05-08'
    )
    expect(await screen.findByLabelText('Title of track 1')).toHaveValue('Bertha')
    expect(mock.api.audio.openRecent).toHaveBeenCalledWith('/music/gd77-05-08')
    expect(mock.api.audio.pickFolder).not.toHaveBeenCalled()
    // The open folder isn't offered again.
    expect(screen.queryByRole('combobox', { name: 'Recent folders' })).toBeNull()
  })

  it('lets go of focus once a recent folder is picked, so the menu isn’t left highlighted', async () => {
    const user = userEvent.setup()
    mock.api.audio.recentFolders.mockResolvedValue(['/music/gd77-05-08', '/music/gd85-09-03'])
    mock.api.audio.openRecent.mockResolvedValueOnce({
      folder: '/music/gd77-05-08',
      files: [{ name: '01.flac' }]
    })
    render(<App />)
    const menu = await screen.findByRole('combobox', { name: 'Recent folders' })
    await user.click(menu)
    expect(menu).toHaveFocus()
    await user.selectOptions(menu, '/music/gd77-05-08')
    await screen.findByText('/music/gd77-05-08')
    expect(screen.getByRole('combobox', { name: 'Recent folders' })).toBe(menu)
    expect(menu).not.toHaveFocus()
  })

  it('does nothing when the menu’s placeholder is chosen', async () => {
    mock.api.audio.recentFolders.mockResolvedValue(['/music/a'])
    render(<App />)
    fireEvent.change(await screen.findByRole('combobox', { name: 'Recent folders' }), {
      target: { value: '' }
    })
    expect(mock.api.audio.openRecent).not.toHaveBeenCalled()
  })

  it('hides the menu’s focus highlight after a click, but not for the keyboard', async () => {
    const user = userEvent.setup()
    mock.api.audio.recentFolders.mockResolvedValue(['/music/a'])
    render(<App />)
    const menu = await screen.findByRole('combobox', { name: 'Recent folders' })
    await user.click(menu)
    expect(menu).toHaveFocus()
    expect(menu).toHaveAttribute('data-pointer')
    await user.keyboard('{ArrowUp}')
    expect(menu).not.toHaveAttribute('data-pointer')
    await user.click(menu)
    await user.tab()
    await user.tab({ shift: true })
    expect(menu).toHaveFocus()
    expect(menu).not.toHaveAttribute('data-pointer')
  })

  it('refreshes the menu after a folder is chosen', async () => {
    const user = userEvent.setup()
    mock.api.audio.recentFolders
      .mockResolvedValueOnce([])
      .mockResolvedValue(['/music/new', '/music/older'])
    render(<App />)
    mock.api.audio.pickFolder.mockResolvedValueOnce({ folder: '/music/new', files: [] })
    await user.click(screen.getByRole('button', { name: 'Choose folder…' }))
    await screen.findByRole('combobox', { name: 'Recent folders' })
    expect(within(recentMenu()).getAllByRole('option')).toHaveLength(2)
  })

  it('shows why a recent folder couldn’t be opened', async () => {
    const user = userEvent.setup()
    mock.api.audio.recentFolders.mockResolvedValue(['/music/gone'])
    mock.api.audio.openRecent.mockRejectedValueOnce(
      new Error('The folder “/music/gone” can’t be found any more.')
    )
    render(<App />)
    await user.selectOptions(
      await screen.findByRole('combobox', { name: 'Recent folders' }),
      '/music/gone'
    )
    expect(
      await screen.findByText('The folder “/music/gone” can’t be found any more.')
    ).toBeInTheDocument()
  })

  it('carries on without the menu if the list can’t be read', async () => {
    mock.api.audio.recentFolders.mockRejectedValue(new Error('nope'))
    render(<App />)
    await act(async () => {})
    expect(screen.getByRole('button', { name: 'Choose folder…' })).toBeEnabled()
    expect(screen.queryByText('nope')).toBeNull()
  })
})

describe('setlist.fm API key', () => {
  const keyDialog = (): HTMLElement | null =>
    screen.queryByRole('dialog', { name: 'setlist.fm API key' })

  it('doesn’t ask when a key is set', async () => {
    render(<App />)
    await waitFor(() => expect(mock.api.key.status).toHaveBeenCalled())
    expect(keyDialog()).toBeNull()
  })

  it('doesn’t ask at startup without a key, only when a setlist.fm search needs one, and saves it', async () => {
    mock.api.key.status.mockResolvedValueOnce({ source: null, encrypted: false })
    mock.api.key.save.mockResolvedValueOnce({ source: 'saved', encrypted: true })
    const user = userEvent.setup()
    render(<App />)
    await waitFor(() => expect(mock.api.key.status).toHaveBeenCalled())
    await act(async () => {})
    expect(keyDialog()).toBeNull()
    // A setlist.fm search without a key: the main process asks for one.
    act(() => mock.emitKeyNeeded('missing'))
    expect(await screen.findByRole('dialog', { name: 'setlist.fm API key' })).toBeInTheDocument()
    await user.type(screen.getByLabelText('API key'), 'abc-123{Enter}')
    await waitFor(() => expect(keyDialog()).toBeNull())
    await user.click(screen.getByRole('button', { name: 'setlist.fm API key' }))
    expect(screen.getByText(/encrypted with your system’s protection/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Remove saved key' })).toBeInTheDocument()
  })

  it('asks when the main process needs a key, without replacing an open dialog', async () => {
    render(<App />)
    await waitFor(() => expect(mock.keyListeners()).toBe(1))
    act(() => mock.emitKeyNeeded('rejected'))
    expect(screen.getByText(/rejected the saved API key/)).toBeInTheDocument()
    act(() => mock.emitKeyNeeded('missing'))
    expect(screen.getByText(/rejected the saved API key/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Not now' }))
    expect(keyDialog()).toBeNull()
  })

  it('opens from the key button, and stops listening when closed', async () => {
    const user = userEvent.setup()
    const { unmount } = render(<App />)
    await user.click(screen.getByRole('button', { name: 'setlist.fm API key' }))
    expect(screen.getByText(/environment variable/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(keyDialog()).toBeNull()
    unmount()
    expect(mock.keyListeners()).toBe(0)
  })

  it('ignores the startup status if it arrives after closing', async () => {
    const status = deferred<{ source: null; encrypted: boolean }>()
    mock.api.key.status.mockReturnValueOnce(status.promise)
    const { unmount } = render(<App />)
    unmount()
    status.resolve({ source: null, encrypted: false })
    await status.promise
    expect(keyDialog()).toBeNull()
  })
})

describe('help', () => {
  const helpDialog = (): HTMLElement | null => screen.queryByRole('dialog', { name: 'Help' })

  it('opens from the ? button at the top, and closes', async () => {
    const user = userEvent.setup()
    render(<App />)
    await user.click(screen.getByRole('button', { name: 'Help' }))
    expect(helpDialog()).toBeInTheDocument()
    await user.click(within(helpDialog()!).getByRole('button', { name: 'Close' }))
    expect(helpDialog()).toBeNull()
  })

  it('opens with F1, but other keys don’t', () => {
    render(<App />)
    fireEvent.keyDown(window, { key: 'F2' })
    expect(helpDialog()).toBeNull()
    fireEvent.keyDown(window, { key: 'F1' })
    expect(helpDialog()).toBeInTheDocument()
    fireEvent.keyDown(window, { key: 'F1' })
    expect(screen.getAllByRole('dialog', { name: 'Help' })).toHaveLength(1)
  })

  it('opens at a section from a tip', async () => {
    const user = userEvent.setup()
    render(<App />)
    await user.click(screen.getByRole('button', { name: 'Help: Getting started' }))
    expect(screen.getByRole('region', { name: 'Getting started' })).toHaveClass('current')
  })
})
