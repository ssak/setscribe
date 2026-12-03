// Turning anything thrown into a message fit to show, in either process.

/**
 * Turns anything thrown into a message fit to show. Errors from the main
 * process reach the page with plain messages (see shared/ipc.ts).
 *
 * @param err - Anything thrown.
 * @returns The error's message, or the value as text.
 */
export function cleanError(err: unknown): string {
  return err instanceof Error ? err.message : String(err)
}
