// Running a conversion: progress while it runs, then each file's result.

import { useEffect, useState } from 'react'
import type { ConvertRequest, ConvertResult } from '../../../shared/types'
import { cleanError } from '../../../shared/errors'

/** Where a conversion stands. */
export type ConvertState =
  | { kind: 'idle' }
  | { kind: 'converting'; done: number; total: number; file?: string }
  | { kind: 'done'; results: ConvertResult[] }
  | { kind: 'error'; message: string }

/** A conversion's state, and how to start and cancel it. */
export interface Converter {
  state: ConvertState
  /** True once Cancel is clicked, until the conversion stops. */
  cancelling: boolean
  /** Starts converting. */
  convert: (request: ConvertRequest) => Promise<void>
  /** Stops after the file being converted (which is discarded). */
  cancel: () => void
}

/**
 * Runs conversions in the chosen folder and follows their progress.
 *
 * @param onBusyChange - Told when converting starts and ends, so the folder can't be changed meanwhile.
 * @returns The state, and how to start and cancel.
 */
export function useConverter(onBusyChange: (busy: boolean) => void): Converter {
  const [state, setState] = useState<ConvertState>({ kind: 'idle' })
  const [cancelling, setCancelling] = useState(false)

  useEffect(
    () =>
      window.api.audio.onConvertProgress(({ done, total, file }) =>
        setState((current) =>
          current.kind === 'converting'
            ? { ...current, done, total, ...(file ? { file } : {}) }
            : current
        )
      ),
    []
  )

  return {
    state,
    cancelling,
    /**
     * Converts files, following the progress, and keeps the results or the error.
     *
     * @param request - What to convert.
     * @returns Resolves when the conversion has ended.
     */
    async convert(request) {
      setCancelling(false)
      setState({ kind: 'converting', done: 0, total: request.files.length })
      onBusyChange(true)
      try {
        setState({ kind: 'done', results: (await window.api.audio.convert(request)).results })
      } catch (err) {
        setState({ kind: 'error', message: cleanError(err) })
      } finally {
        onBusyChange(false)
      }
    },
    /** Asks the main process to stop after the file being converted. */
    cancel() {
      setCancelling(true)
      void window.api.audio.cancelConvert()
    }
  }
}
