// @vitest-environment jsdom
import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import type { LookupResult } from '../../shared/setlist-types'
import App from './App'
import { deferred, mockApi } from './test-utils/api-mock'

const fits: LookupResult = {
  show: {
    artist: 'Grateful Dead',
    date: '1977-05-08',
    venue: 'Barton Hall',
    city: 'Ithaca',
    state: 'NY'
  },
  tracks: [
    { title: 'Minglewood', track: 1, disk: 1 },
    { title: 'Scarlet Begonias', track: 2, disk: 2 }
  ],
  suggestedTitle: '1977-05-08 Barton Hall - Ithaca, NY',
  titleIssues: []
}

const london: LookupResult = {
  ...fits,
  show: { ...fits.show, date: '1972-04-07', venue: 'Wembley', city: 'London', state: undefined },
  suggestedTitle: '1972-04-07 Wembley - London, United Kingdom',
  titleIssues: ['There’s no state for this venue (country: United Kingdom).']
}

let mock: ReturnType<typeof mockApi>
beforeEach(() => {
  mock = mockApi()
})

async function lookUp(result: LookupResult): Promise<ReturnType<typeof userEvent.setup>> {
  const user = userEvent.setup()
  mock.api.setlist.lookup.mockResolvedValueOnce(result)
  render(<App />)
  await user.click(screen.getByRole('button', { name: 'Look up' }))
  await screen.findByText(/songs$/)
  return user
}

describe('App: looking up a show', () => {
  it('searches for Grateful Dead by default with no date', async () => {
    await lookUp(fits)
    expect(mock.api.setlist.lookup).toHaveBeenCalledWith({ band: 'Grateful Dead', date: '' })
  })

  it('sends the typed band and date, and treats a blank band as the default', async () => {
    const user = userEvent.setup()
    mock.api.setlist.lookup.mockResolvedValue(fits)
    render(<App />)
    const band = screen.getByLabelText('Band')
    await user.clear(band)
    await user.type(band, 'Phish')
    fireEvent.change(screen.getByLabelText('Date'), { target: { value: '1997-12-31' } })
    await user.click(screen.getByRole('button', { name: 'Look up' }))
    expect(mock.api.setlist.lookup).toHaveBeenLastCalledWith({ band: 'Phish', date: '1997-12-31' })

    await user.clear(band)
    await user.click(screen.getByRole('button', { name: 'Look up' }))
    expect(mock.api.setlist.lookup).toHaveBeenLastCalledWith({
      band: undefined,
      date: '1997-12-31'
    })
  })

  it('only shows the "leave the date empty" hint while the date is empty', () => {
    render(<App />)
    expect(screen.getByText(/Leave the date empty/)).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Date'), { target: { value: '1977-05-08' } })
    expect(screen.queryByText(/Leave the date empty/)).not.toBeInTheDocument()
  })

  it('disables the button while looking up', async () => {
    const user = userEvent.setup()
    const pending = deferred<LookupResult>()
    mock.api.setlist.lookup.mockReturnValueOnce(pending.promise)
    render(<App />)
    await user.click(screen.getByRole('button', { name: 'Look up' }))
    expect(screen.getByRole('button', { name: 'Looking up…' })).toBeDisabled()
    pending.resolve(fits)
    expect(await screen.findByRole('button', { name: 'Look up' })).toBeEnabled()
  })

  it('shows lookup errors without the IPC wrapper text', async () => {
    const user = userEvent.setup()
    mock.api.setlist.lookup.mockRejectedValueOnce(
      new Error("Error invoking remote method 'setlist:lookup': Error: No setlist found for Phish")
    )
    render(<App />)
    await user.click(screen.getByRole('button', { name: 'Look up' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('No setlist found for Phish')
  })
})

describe('App: album title', () => {
  it('uses the title straight away when it fits the format', async () => {
    await lookUp(fits)
    expect(screen.getByRole('heading', { name: fits.suggestedTitle })).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByText('Grateful Dead · 2 songs')).toBeInTheDocument()
  })

  it('asks for the title when it doesn’t fit, prefilled with the suggestion', async () => {
    await lookUp(london)
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByText(london.titleIssues[0])).toBeInTheDocument()
    expect(within(dialog).getByLabelText('Album title')).toHaveValue(london.suggestedTitle)
    expect(screen.getByText('Set an album title to export this show.')).toBeInTheDocument()
  })

  it('uses the title the user confirms', async () => {
    const user = await lookUp(london)
    const input = within(screen.getByRole('dialog')).getByLabelText('Album title')
    await user.clear(input)
    await user.type(input, '1972-04-07 Empire Pool - Wembley, England')
    await user.click(screen.getByRole('button', { name: 'Use this title' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(
      screen.getByRole('heading', { name: '1972-04-07 Empire Pool - Wembley, England' })
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Copy rows' })).toBeInTheDocument()
  })

  it('keeps exports locked after cancelling, and can ask again with the same reasons', async () => {
    const user = await lookUp(london)
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.getByRole('heading', { name: 'No album title yet' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Copy rows' })).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Set album title…' }))
    expect(within(screen.getByRole('dialog')).getByText(london.titleIssues[0])).toBeInTheDocument()
  })

  it('lets the user edit a title that already fits', async () => {
    const user = await lookUp(fits)
    await user.click(screen.getByRole('button', { name: 'Edit title' }))
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).queryByRole('list')).not.toBeInTheDocument()
    const input = within(dialog).getByLabelText('Album title')
    expect(input).toHaveValue(fits.suggestedTitle)
    await user.type(input, ' (SBD)')
    await user.click(screen.getByRole('button', { name: 'Use this title' }))
    expect(
      screen.getByRole('heading', { name: `${fits.suggestedTitle} (SBD)` })
    ).toBeInTheDocument()
  })

  it('clears the old title when a new show is looked up', async () => {
    const user = await lookUp(fits)
    mock.api.setlist.lookup.mockResolvedValueOnce(london)
    await user.click(screen.getByRole('button', { name: 'Look up' }))
    expect(await screen.findByRole('dialog')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: fits.suggestedTitle })).not.toBeInTheDocument()
  })
})

describe('App: export choice', () => {
  it('defaults to the text export and can switch to FLAC files', async () => {
    const user = await lookUp(fits)
    expect(screen.getByRole('radio', { name: 'Text file for Mp3tag' })).toBeChecked()
    expect(screen.getByRole('button', { name: 'Save as .txt…' })).toBeInTheDocument()

    await user.click(screen.getByRole('radio', { name: 'Write to FLAC files' }))
    expect(screen.getByRole('button', { name: 'Choose folder…' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Save as .txt…' })).not.toBeInTheDocument()

    await user.click(screen.getByRole('radio', { name: 'Text file for Mp3tag' }))
    expect(screen.getByRole('button', { name: 'Save as .txt…' })).toBeInTheDocument()
  })

  it('passes the confirmed title to the export', async () => {
    const user = await lookUp(fits)
    mock.api.setlist.saveText.mockResolvedValueOnce(null)
    await user.click(screen.getByRole('button', { name: 'Save as .txt…' }))
    expect(mock.api.setlist.saveText).toHaveBeenCalledWith({
      show: fits.show,
      albumTitle: fits.suggestedTitle,
      tracks: fits.tracks
    })
  })
})
