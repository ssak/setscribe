// Request pacing: setlist.fm allows about 2 requests a second. Requests wait
// their turn; ones the user is waiting on ('high') go before background ones
// ('low', e.g. counting each year's shows).

/** 'high' for requests the user is waiting on, 'low' for background ones. */
export type Priority = 'high' | 'low'

/**
 * Waits.
 *
 * @param ms - Milliseconds to wait.
 * @returns Resolves after that long.
 */
export const sleep = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms))

/** Lets requests go one at a time, at least `gapMs` apart, high priority first. */
export class Pacer {
  /** Each waiting request's go-ahead, in order, by priority. */
  private readonly waiting: Record<Priority, (() => void)[]> = { high: [], low: [] }
  /** True while {@link pump} is letting requests go. */
  private pumping = false
  /** When the last request was let go (ms since the epoch). */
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
        const waitMs = this.lastStart + this.gapMs - Date.now()
        if (waitMs > 0) await sleep(waitMs)
        const next = this.waiting.high.shift() ?? this.waiting.low.shift()!
        this.lastStart = Date.now()
        next()
      }
    } finally {
      this.pumping = false
    }
  }
}
