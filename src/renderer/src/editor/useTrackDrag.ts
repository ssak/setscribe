import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react'
import { insertionIndex, movesItem } from './track-list'

/** A drag in progress: the row being dragged and where it would land. */
export interface DragState {
  from: number
  /** Insertion index (0…n). */
  to: number
}

export interface TrackDrag {
  drag: DragState | null
  /** What the last move did, for a screen-reader live region. */
  message: string
  /**
   * Callback ref for a row, so its position can be measured while dragging.
   *
   * @param index - The row's position.
   * @returns The ref callback.
   */
  rowRef(index: number): (row: HTMLElement | null) => void
  /**
   * Callback ref for a row's drag handle, so focus can follow a moved row.
   *
   * @param id - The row's stable id.
   * @returns The ref callback.
   */
  handleRef(id: number): (handle: HTMLElement | null) => void
  /**
   * Event handlers for a row's drag handle: press to start dragging (the
   * rest of the drag is followed on the window), or press ↑/↓ to move one place.
   *
   * @param index - The row's position.
   * @param id - The row's stable id.
   * @returns Handlers to spread onto the handle.
   */
  handleProps(
    index: number,
    id: number
  ): {
    onPointerDown(e: React.PointerEvent): void
    onKeyDown(e: React.KeyboardEvent): void
  }
}

/** How a row looks while a track is being dragged. */
export interface DropMarks {
  /** It's the row being dragged. */
  dragging: boolean
  /** The dragged row would land just above it. */
  before: boolean
  /** The dragged row would land just below it (only ever the last row). */
  after: boolean
}

/**
 * Works out how a row should look during a drag: the dragged row is dimmed,
 * and a line marks where it would land, unless dropping there changes nothing.
 *
 * @param drag - The drag in progress, or null.
 * @param index - The row's position.
 * @param count - Number of rows.
 * @returns Which marks the row gets.
 */
export function dropMarks(drag: DragState | null, index: number, count: number): DropMarks {
  if (!drag) return { dragging: false, before: false, after: false }
  const moves = movesItem(drag.from, drag.to)
  return {
    dragging: index === drag.from,
    before: moves && drag.to === index,
    after: moves && drag.to === count && index === count - 1
  }
}

/** How close to the window's top or bottom edge (px) a drag scrolls the page. */
const EDGE = 48

/**
 * Lets rows be reordered by dragging a handle (mouse, touch or pen) or with
 * the arrow keys on a focused handle.
 *
 * @param count - Number of rows.
 * @param onMove - Called to move a row: from its index to an insertion index (0…count).
 * @returns The drag state (for the drop indicator) and what to attach to rows and handles.
 */
export function useTrackDrag(count: number, onMove: (from: number, to: number) => void): TrackDrag {
  const [drag, setDrag] = useState<DragState | null>(null)
  /** Row elements by position, and handles by id; only read in event handlers. */
  const rows = useRef(new Map<number, HTMLElement>())
  const handles = useRef(new Map<number, HTMLElement>())
  /** A handle to focus after a keyboard move (moving a row's element blurs it). */
  const pendingFocus = useRef<number | null>(null)
  const [message, setMessage] = useState('')

  useLayoutEffect(() => {
    if (pendingFocus.current === null) return
    handles.current.get(pendingFocus.current)?.focus()
    pendingFocus.current = null
  })

  /**
   * Moves a row (if it actually changes place) and announces where it went.
   *
   * @param from - The row's index.
   * @param to - The insertion index.
   * @returns True if the row moved (false if it would stay put or `to` is out of range).
   */
  const commit = (from: number, to: number): boolean => {
    if (to < 0 || to > count || !movesItem(from, to)) return false
    onMove(from, to)
    const position = to > from ? to : to + 1
    setMessage(`Moved track ${from + 1} to position ${position} of ${count}.`)
    return true
  }

  /**
   * Finds where the pointer would drop the row.
   *
   * @param y - Pointer position (viewport).
   * @returns The insertion index.
   */
  const targetAt = (y: number): number => {
    const mids = Array.from({ length: count }, (_, i) => {
      const r = rows.current.get(i)?.getBoundingClientRect()
      return r ? r.top + r.height / 2 : Infinity
    })
    return insertionIndex(mids, y)
  }

  /**
   * Updates the drop point, scrolling when near the window's edge.
   *
   * @param e - The pointer event.
   */
  const onPointerMove = useEffectEvent((e: PointerEvent): void => {
    if (!drag) return
    if (e.clientY < EDGE) window.scrollBy(0, -12)
    else if (e.clientY > window.innerHeight - EDGE) window.scrollBy(0, 12)
    const to = targetAt(e.clientY)
    if (to !== drag.to) setDrag({ ...drag, to })
  })

  /**
   * Drops the row where the line shows.
   */
  const onPointerUp = useEffectEvent((): void => {
    if (drag) commit(drag.from, drag.to)
    setDrag(null)
  })

  // Follow the drag on the whole window, so it doesn't matter where the
  // pointer goes (pointer capture isn't reliable for every input source).
  const dragging = drag !== null
  useEffect(() => {
    if (!dragging) return
    /**
     * Abandons the drag, leaving the order unchanged.
     */
    const cancel = (): void => setDrag(null)
    /**
     * Cancels the drag on Escape.
     *
     * @param e - The key event.
     */
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape') return
      e.preventDefault()
      cancel()
    }
    /**
     * Passes pointer moves to the latest handler.
     *
     * @param e - The pointer event.
     */
    const move = (e: PointerEvent): void => {
      onPointerMove(e)
    }
    /**
     * Passes the release to the latest handler.
     */
    const up = (): void => {
      onPointerUp()
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', cancel)
    window.addEventListener('blur', cancel)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', cancel)
      window.removeEventListener('blur', cancel)
      window.removeEventListener('keydown', onKey)
    }
  }, [dragging])

  return {
    drag,
    message,
    /**
     * Registers a row for measuring.
     *
     * @param index - The row's position.
     * @returns A ref callback that stores (or forgets) the row's element.
     */
    rowRef: (index) => (row) => {
      if (row) rows.current.set(index, row)
      else rows.current.delete(index)
    },
    /**
     * Registers a row's handle so focus can follow the row.
     *
     * @param id - The row's stable id.
     * @returns A ref callback that stores (or forgets) the handle.
     */
    handleRef: (id) => (handle) => {
      if (handle) handles.current.set(id, handle)
      else handles.current.delete(id)
    },
    /**
     * Builds the handlers for one row's handle.
     *
     * @param index - The row's position.
     * @param id - The row's stable id.
     * @returns The pointer and key handlers.
     */
    handleProps: (index, id) => ({
      /**
       * Starts a drag with the main button.
       *
       * @param e - The pointer event.
       */
      onPointerDown(e) {
        if (e.button !== 0) return
        e.preventDefault()
        setDrag({ from: index, to: index })
      },
      /**
       * Moves the row one place with ↑/↓ (not during a pointer drag).
       *
       * @param e - The key event.
       */
      onKeyDown(e) {
        if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return
        e.preventDefault()
        if (drag) return
        if (commit(index, e.key === 'ArrowUp' ? index - 1 : index + 2)) pendingFocus.current = id
      }
    })
  }
}
