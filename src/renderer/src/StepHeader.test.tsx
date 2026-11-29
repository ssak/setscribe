// @vitest-environment jsdom
import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { StepHeader, type Step } from './StepHeader'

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
    expect(screen.getByRole('heading', { level: 1, name: 'Setsage' })).toBeInTheDocument()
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
