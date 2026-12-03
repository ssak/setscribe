// Conversions that run in the background (ripping a CD, or converting from
// any folder that can't be written to): the one running, with its progress,
// and a notice for each that has finished, kept until it's opened or dismissed.

import { useEffect, useRef, useState } from 'react'
import type { ConvertOutcome, ConvertRequest } from '../../../shared/types'
import { cleanError } from '../../../shared/errors'
import { splitPath } from '../folder/FolderBar'

/** What's known about a background conversion from the start. */
interface Job {
  /** The folder being converted (the CD). */
  folder: string
  /** The name of the folder the files are saved in. */
  label: string
  /** True for an audio CD: it speaks of ripping tracks. */
  audioCd: boolean
}

/** The background conversion that's running. */
export interface RunningConversion extends Job {
  /** Files finished. */
  done: number
  /** Files to convert. */
  total: number
  /** The file being converted now. */
  file?: string
  /** True once Cancel is clicked, until it stops. */
  cancelling: boolean
}

/** How a background conversion ended. */
type Ending = Job & ({ kind: 'done'; outcome: ConvertOutcome } | { kind: 'error'; message: string })

/** A finished background conversion, kept until opened or dismissed. */
export type ConversionNotice = Ending & { id: number }

/** The background conversions, and how to start, cancel and dismiss them. */
export interface BackgroundConversion {
  /** The conversion running, or null. */
  running: RunningConversion | null
  /** Finished conversions, newest first. */
  notices: ConversionNotice[]
  /**
   * Starts a conversion in the background. Only one runs at a time.
   *
   * @param request - What to convert.
   * @param audioCd - True for an audio CD.
   */
  start: (request: ConvertRequest, audioCd: boolean) => void
  /** Stops the running one after the file being converted (which is discarded). */
  cancel: () => void
  /**
   * Removes a finished conversion's notice.
   *
   * @param id - The notice.
   */
  dismiss: (id: number) => void
  /**
   * Removes the notices for files saved in a folder (once it's opened).
   *
   * @param folder - The folder's path.
   */
  dismissFolder: (folder: string) => void
}

/**
 * Runs conversions in the background and keeps a notice for each that ends.
 *
 * @returns The running conversion, the notices, and how to start, cancel and dismiss.
 */
export function useBackgroundConversion(): BackgroundConversion {
  const [running, setRunning] = useState<RunningConversion | null>(null)
  const [notices, setNotices] = useState<ConversionNotice[]>([])
  const nextId = useRef(0)

  useEffect(
    () =>
      window.api.audio.onConvertProgress(({ done, total, file }) =>
        setRunning((current) =>
          current ? { ...current, done, total, ...(file ? { file } : {}) } : current
        )
      ),
    []
  )

  /**
   * Adds a notice, newest first.
   *
   * @param notice - The notice, without its id.
   */
  function notify(notice: Ending): void {
    const id = ++nextId.current
    setNotices((list) => [{ ...notice, id }, ...list])
  }

  return {
    running,
    notices,
    start(request, audioCd) {
      const job: Job = {
        folder: request.folder,
        label:
          request.originals.mode === 'copy'
            ? request.originals.name
            : splitPath(request.folder).name,
        audioCd
      }
      setRunning({ ...job, done: 0, total: request.files.length, cancelling: false })
      window.api.audio
        .convert(request)
        .then(
          (outcome) => notify({ ...job, kind: 'done', outcome }),
          (err) => notify({ ...job, kind: 'error', message: cleanError(err) })
        )
        .finally(() => setRunning(null))
    },
    cancel() {
      setRunning((current) => (current ? { ...current, cancelling: true } : current))
      void window.api.audio.cancelConvert()
    },
    dismiss(id) {
      setNotices((list) => list.filter((notice) => notice.id !== id))
    },
    dismissFolder(folder) {
      setNotices((list) =>
        list.filter((notice) => notice.kind !== 'done' || notice.outcome.savedIn !== folder)
      )
    }
  }
}
