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

/** Props shared by the line icons below. */
interface LineIconProps {
  /** Width and height in pixels (default 16). */
  size?: number
}

/**
 * Draws a 24×24 line icon (Feather-style strokes) at the given size.
 *
 * @param props - The component's props.
 * @param props.size - Width and height in pixels.
 * @param props.children - The icon's paths.
 * @returns The icon, hidden from screen readers.
 */
function LineIcon({
  size = 16,
  children
}: LineIconProps & { children: React.ReactNode }): React.JSX.Element {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      aria-hidden="true"
      focusable="false"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {children}
    </svg>
  )
}

/**
 * A folder.
 *
 * @param props - See {@link LineIconProps}.
 * @returns The icon.
 */
export function FolderIcon(props: LineIconProps): React.JSX.Element {
  return (
    <LineIcon {...props}>
      <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
    </LineIcon>
  )
}

/**
 * A magnifying glass.
 *
 * @param props - See {@link LineIconProps}.
 * @returns The icon.
 */
export function SearchIcon(props: LineIconProps): React.JSX.Element {
  return (
    <LineIcon {...props}>
      <circle cx="11" cy="11" r="7" />
      <path d="M20 20l-3.5-3.5" />
    </LineIcon>
  )
}

/**
 * A price tag.
 *
 * @param props - See {@link LineIconProps}.
 * @returns The icon.
 */
export function TagIcon(props: LineIconProps): React.JSX.Element {
  return (
    <LineIcon {...props}>
      <path d="M20.6 13.4l-7.2 7.2a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8z" />
      <circle cx="7.5" cy="7.5" r="1.2" fill="currentColor" />
    </LineIcon>
  )
}

/**
 * A tick.
 *
 * @param props - See {@link LineIconProps}.
 * @returns The icon.
 */
export function CheckIcon(props: LineIconProps): React.JSX.Element {
  return (
    <LineIcon {...props}>
      <path d="M5 12.5l4.5 4.5L19 7.5" />
    </LineIcon>
  )
}

/**
 * Skip to next: a triangle and a bar.
 *
 * @param props - See {@link LineIconProps}.
 * @returns The icon.
 */
export function NextIcon(props: LineIconProps): React.JSX.Element {
  return (
    <LineIcon {...props}>
      <path d="M6 5l10 7-10 7z" fill="currentColor" />
      <path d="M19 5v14" />
    </LineIcon>
  )
}

/**
 * Stop: a square.
 *
 * @param props - See {@link LineIconProps}.
 * @returns The icon.
 */
export function StopIcon(props: LineIconProps): React.JSX.Element {
  return (
    <LineIcon {...props}>
      <rect x="6" y="6" width="12" height="12" rx="1.5" fill="currentColor" />
    </LineIcon>
  )
}

/**
 * Jump ahead: a clockwise arrow.
 *
 * @param props - See {@link LineIconProps}.
 * @returns The icon.
 */
export function ForwardIcon(props: LineIconProps): React.JSX.Element {
  return (
    <LineIcon {...props}>
      <path d="M20 12a8 8 0 1 1-2.3-5.7" />
      <path d="M20 4v5h-5" />
    </LineIcon>
  )
}
