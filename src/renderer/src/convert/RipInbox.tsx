// The inbox in the header: the rip that's running (a click shows its
// progress), and finished rips (and other conversions saved elsewhere)
// waiting to be opened, counted on a badge, each with Open and Dismiss.

import { useEffect, useRef, useState } from 'react'
import { InboxIcon } from '../icons'
import { summary } from './convert-options'
import { describeProgress } from './RipProgress'
import type { ConversionNotice, RunningConversion } from './useBackgroundConversion'
import styles from './RipInbox.module.css'

interface Props {
  /** The rip running, or null. */
  running: RunningConversion | null
  /** Shows the running rip's progress (in a dialog). */
  onShowRunning: () => void
  /** Finished conversions, newest first. */
  notices: ConversionNotice[]
  /** Opens the folder a finished conversion saved its files in. */
  onOpen: (notice: ConversionNotice & { kind: 'done' }) => void
  /** Removes a notice. */
  onDismiss: (id: number) => void
}

/**
 * Says what a notice's conversion did: how many files converted and where
 * they were saved, or why it failed.
 *
 * @param props - The component's props.
 * @param props.notice - The notice.
 * @returns The text, and any files that didn't convert.
 */
function NoticeText({ notice }: { notice: ConversionNotice }): React.JSX.Element {
  if (notice.kind === 'error') {
    return (
      <p className="error">
        <strong>{notice.label}</strong>: {notice.message}
      </p>
    )
  }
  const { results, savedIn } = notice.outcome
  const failed = results.filter((result) => !result.ok)
  return (
    <>
      <p>
        <strong>{notice.label}</strong>
      </p>
      <p className={failed.length > 0 ? 'error' : 'muted'}>
        {summary(
          results,
          null,
          false,
          savedIn ? notice.label : null,
          notice.audioCd ? 'Ripped' : 'Converted',
          notice.audioCd ? 'track' : 'file'
        )}
      </p>
      {failed.length > 0 && (
        <ul aria-label={`Not saved in ${notice.label}`} className={styles.failed}>
          {failed.map((result) => (
            <li key={result.file}>
              <strong>{result.file}</strong>: {result.error}
            </li>
          ))}
        </ul>
      )}
    </>
  )
}

/**
 * Names the inbox button for what it holds.
 *
 * @param waiting - Finished rips waiting.
 * @param running - True while one is running.
 * @returns E.g. "Rips: 2 waiting, 1 in progress".
 */
function inboxLabel(waiting: number, running: boolean): string {
  const parts = [waiting > 0 ? `${waiting} waiting` : '', running ? '1 in progress' : '']
  const held = parts.filter(Boolean).join(', ')
  return held ? `Rips: ${held}` : 'Rips'
}

/**
 * The inbox button, with a badge counting the finished rips not yet opened
 * or dismissed, and the list it opens: the running rip first, then the
 * finished ones. It opens by itself when a rip starts, to show where it
 * went. Escape or a click elsewhere closes the list.
 *
 * @param props - The component's props.
 * @param props.running - The rip running, or null.
 * @param props.onShowRunning - Shows its progress (the list closes).
 * @param props.notices - Finished conversions, newest first.
 * @param props.onOpen - Opens a finished conversion's folder (the list closes).
 * @param props.onDismiss - Removes a notice.
 * @returns The button and, when open, the list.
 */
export function RipInbox({
  running,
  onShowRunning,
  notices,
  onOpen,
  onDismiss
}: Props): React.JSX.Element {
  const [open, setOpen] = useState(false)
  const inboxRef = useRef<HTMLDivElement>(null)
  const count = notices.length
  // Opens the list when a rip starts (checked while rendering, as React suggests
  // for state that follows a prop).
  const [wasRunning, setWasRunning] = useState(false)
  if (wasRunning !== (running !== null)) {
    setWasRunning(running !== null)
    if (running) setOpen(true)
  }

  useEffect(() => {
    if (!open) return
    /**
     * Closes the list on a click outside the inbox.
     *
     * @param event - The pointer event.
     */
    const onPointer = (event: PointerEvent): void => {
      if (!inboxRef.current?.contains(event.target as Node)) setOpen(false)
    }
    /**
     * Closes the list on Escape.
     *
     * @param event - The key event.
     */
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('pointerdown', onPointer)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onPointer)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  const label = inboxLabel(count, running !== null)
  return (
    <div ref={inboxRef} className={styles.inbox}>
      <button
        type="button"
        className={running ? `header-control ${styles.busy}` : 'header-control'}
        aria-label={label}
        title={label}
        aria-expanded={open}
        onClick={() => setOpen((wasOpen) => !wasOpen)}
      >
        <InboxIcon />
        {count > 0 && (
          <span className={styles.badge} aria-hidden="true">
            {count > 99 ? '99+' : count}
          </span>
        )}
      </button>
      {open && (
        <div role="region" aria-label="Rips" className={styles.panel}>
          {running && (
            <button
              type="button"
              className={styles.running}
              onClick={() => {
                setOpen(false)
                onShowRunning()
              }}
            >
              <span className={styles.runningText}>{describeProgress(running)}</span>
              <progress max={running.total} value={running.done} />
              <span className="muted small">Click to see the progress or cancel.</span>
            </button>
          )}
          {count === 0 ? (
            !running && (
              <p className="muted">
                Nothing waiting. When a CD has been ripped, it’s listed here to open.
              </p>
            )
          ) : (
            <ul className={styles.list}>
              {notices.map((notice) => (
                <li key={notice.id} className={styles.item}>
                  <div className={styles.text}>
                    <NoticeText notice={notice} />
                  </div>
                  <div className={styles.buttons}>
                    {notice.kind === 'done' && notice.outcome.savedIn && (
                      <button
                        type="button"
                        className="primary"
                        aria-label={`Open ${notice.label}`}
                        onClick={() => {
                          setOpen(false)
                          onOpen(notice)
                        }}
                      >
                        Open
                      </button>
                    )}
                    <button
                      type="button"
                      aria-label={`Dismiss ${notice.label}`}
                      onClick={() => onDismiss(notice.id)}
                    >
                      Dismiss
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  )
}
