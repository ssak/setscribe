import { describe, expect, it } from 'vitest'
import { dropMarks } from './useTrackDrag'

const none = { dragging: false, before: false, after: false }

describe('dropMarks', () => {
  it('marks nothing when no track is being dragged', () => {
    expect(dropMarks(null, 0, 3)).toEqual(none)
  })

  it('dims the dragged row', () => {
    expect(dropMarks({ from: 1, to: 1 }, 1, 3)).toEqual({ ...none, dragging: true })
  })

  it('draws the line above the row the track would land before', () => {
    expect(dropMarks({ from: 2, to: 0 }, 0, 3)).toEqual({ ...none, before: true })
    expect(dropMarks({ from: 2, to: 0 }, 1, 3)).toEqual(none)
  })

  it('draws the line below the last row when dropping at the end', () => {
    expect(dropMarks({ from: 0, to: 3 }, 2, 3)).toEqual({ ...none, after: true })
    expect(dropMarks({ from: 0, to: 3 }, 1, 3)).toEqual(none)
  })

  it('draws no line where dropping would change nothing', () => {
    expect(dropMarks({ from: 1, to: 2 }, 2, 3)).toEqual(none)
    expect(dropMarks({ from: 2, to: 3 }, 2, 3)).toEqual({ ...none, dragging: true })
  })
})
