// @vitest-environment jsdom
import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { describeSteps, StepHeader, type Step } from './StepHeader'

const step = (label: string, done: boolean): Step => ({ label, detail: `${label} detail`, done })

describe('StepHeader', () => {
  it('shows the app name and each step with its detail', () => {
    render(
      <StepHeader
        folder={step('Folder', true)}
        show={step('Show', false)}
        tag={step('Tags', false)}
      />
    )
    expect(screen.getByRole('heading', { level: 1, name: 'SetScribe' })).toBeInTheDocument()
    const steps = within(screen.getByRole('list', { name: 'Progress' })).getAllByRole('listitem')
    expect(steps.map((s) => s.textContent)).toEqual([
      'FolderFolder detail',
      'ShowShow detail',
      'TagsTags detail'
    ])
  })

  it('marks the first step not yet done as current', () => {
    render(
      <StepHeader
        folder={step('Folder', true)}
        show={step('Show', false)}
        tag={step('Tags', false)}
      />
    )
    const steps = screen.getAllByRole('listitem')
    expect(steps.map((s) => s.getAttribute('aria-current'))).toEqual([null, 'step', null])
  })

  it('sets the controls apart from the steps', () => {
    render(
      <StepHeader
        folder={step('Folder', false)}
        show={step('Show', false)}
        tag={step('Tags', false)}
        controls={<button type="button">Help</button>}
      />
    )
    const controls = screen.getByRole('group', { name: 'App controls' })
    expect(within(controls).getByRole('button', { name: 'Help' })).toBeInTheDocument()
    expect(within(screen.getByRole('list', { name: 'Progress' })).queryByRole('button')).toBeNull()
  })

  it('has no controls group when there are none', () => {
    render(
      <StepHeader
        folder={step('Folder', false)}
        show={step('Show', false)}
        tag={step('Tags', false)}
      />
    )
    expect(screen.queryByRole('group', { name: 'App controls' })).toBeNull()
  })

  it('marks no step as current once all are done', () => {
    render(
      <StepHeader
        folder={step('Folder', true)}
        show={step('Show', true)}
        tag={step('Tags', true)}
      />
    )
    for (const s of screen.getAllByRole('listitem')) expect(s).not.toHaveAttribute('aria-current')
  })
})

describe('describeSteps', () => {
  const none = { folderName: '', fileCount: 0, show: null, problemCount: 0 }

  it('asks for each step before anything is done', () => {
    const steps = describeSteps(none)
    expect(steps.folder).toEqual({
      label: 'Folder',
      detail: 'Choose the show’s files',
      done: false
    })
    expect(steps.show.done).toBe(false)
    expect(steps.tag).toMatchObject({ detail: 'Line up and write', done: false })
  })

  it('names the folder and show, and counts what must be fixed', () => {
    const steps = describeSteps({
      folderName: 'gd77',
      fileCount: 3,
      show: { artist: 'Grateful Dead', date: '1977-05-08' },
      problemCount: 2
    })
    expect(steps.folder).toMatchObject({ detail: 'gd77', done: true })
    expect(steps.show).toMatchObject({ detail: 'Grateful Dead · 1977-05-08', done: true })
    expect(steps.tag).toMatchObject({ detail: '2 things to fix', done: false })
  })

  it('starts over once the show has been written', () => {
    const steps = describeSteps({
      folderName: 'gd77',
      fileCount: 3,
      show: { artist: 'Grateful Dead', date: '1977-05-08' },
      problemCount: 0,
      finished: true
    })
    expect(steps.folder).toEqual({
      label: 'Folder',
      detail: 'Tagged! Choose the next show',
      done: false
    })
    expect(steps.show).toMatchObject({ detail: 'Find it on setlist.fm', done: false })
    expect(steps.tag).toMatchObject({ detail: 'Line up and write', done: false })
  })

  it('is ready to write once there is nothing to fix', () => {
    const steps = describeSteps({ ...none, show: { artist: 'a', date: 'd' } })
    expect(steps.tag).toMatchObject({ detail: 'Ready to write', done: true })
  })
})
