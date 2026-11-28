// Request pacing: setlist.fm allows about 2 requests a second. Requests wait
// their turn; ones the user is waiting on ('high') go before background ones
// ('low', e.g. counting each year's shows).

export type Priority = 'high' | 'low'

/**
 * Waits.
 *
 * @param ms - Milliseconds to wait.
 * @returns Resolves after that long.
 */
export const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))

/** Lets requests go one at a time, at least `gapMs` apart, high priority first. */
export class Pacer {
  private readonly waiting: Record<Priority, (() => void)[]> = { high: [], low: [] }
  private pumping = false
  private lastStart = 0

  /**
   * @param gapMs - Minimum time between requests starting, in milliseconds.
   */
  constructor(private readonly gapMs: number) {}

  /**
   * Waits until a request may be sent.
   *
   * @param priority - 'high' for requests the user is waiting on, 'low' for background ones.
   * @returns Resolves when it's this request's turn.
   */
  turn(priority: Priority): Promise<void> {
    return new Promise((resolve) => {
      this.waiting[priority].push(resolve)
      void this.pump()
    })
  }

  /**
   * Lets waiting requests go one at a time, spaced out, high priority first.
   * Only one pump runs at a time.
   *
   * @returns Resolves when no requests are waiting.
   */
  private async pump(): Promise<void> {
    if (this.pumping) return
    this.pumping = true
    try {
      while (this.waiting.high.length > 0 || this.waiting.low.length > 0) {
        const wait = this.lastStart + this.gapMs - Date.now()
        if (wait > 0) await sleep(wait)
        const next = this.waiting.high.shift() ?? this.waiting.low.shift()!
        this.lastStart = Date.now()
        next()
      }
    } finally {
      this.pumping = false
    }
  }
}
