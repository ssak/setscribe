// Small icons drawn as SVG, so they look the same on every system (some
// symbol characters are missing from the fonts installed under WSL).

/**
 * The six-dot drag handle.
 *
 * @returns The icon, hidden from screen readers (its button has a label).
 */
export function GripIcon(): React.JSX.Element {
  return (
    <svg width="10" height="16" viewBox="0 0 10 16" aria-hidden="true" fill="currentColor">
      {[3, 8, 13].map((y) => (
        <g key={y}>
          <circle cx="2.5" cy={y} r="1.5" />
          <circle cx="7.5" cy={y} r="1.5" />
        </g>
      ))}
    </svg>
  )
}

/**
 * "Insert above": a plus with a line under it.
 *
 * @returns The icon, hidden from screen readers.
 */
export function InsertAboveIcon(): React.JSX.Element {
  return (
    <svg
      width="12"
      height="12"
      viewBox="0 0 12 12"
      aria-hidden="true"
      stroke="currentColor"
      strokeWidth="1.6"
      fill="none"
    >
      <path d="M6 1 V7 M3 4 H9 M1 10.5 H11" />
    </svg>
  )
}

/**
 * "Duplicate": two overlapping squares.
 *
 * @returns The icon, hidden from screen readers.
 */
export function DuplicateIcon(): React.JSX.Element {
  return (
    <svg
      width="12"
      height="12"
      viewBox="0 0 12 12"
      aria-hidden="true"
      stroke="currentColor"
      strokeWidth="1.3"
      fill="none"
    >
      <rect x="1" y="3.5" width="7" height="7.5" rx="1" />
      <path d="M4 3.5 V1.5 A0.5 0.5 0 0 1 4.5 1 H10.5 A0.5 0.5 0 0 1 11 1.5 V8 A0.5 0.5 0 0 1 10.5 8.5 H8" />
    </svg>
  )
}
