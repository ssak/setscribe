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
 * "Insert above": a bold plus (the new track) above a filled row (this track).
 *
 * @returns The icon, hidden from screen readers.
 */
export function InsertAboveIcon(): React.JSX.Element {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 14 14"
      aria-hidden="true"
      stroke="currentColor"
      fill="none"
    >
      <path d="M7 0.9 V6.7 M4.1 3.8 H9.9" strokeWidth="2.2" strokeLinecap="round" />
      <rect
        x="1"
        y="8.5"
        width="12"
        height="4.5"
        rx="1"
        fill="currentColor"
        fillOpacity="0.4"
        stroke="none"
      />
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
 * A circular arrow: reload.
 *
 * @param props - See {@link LineIconProps}.
 * @returns The icon.
 */
export function ReloadIcon(props: LineIconProps): React.JSX.Element {
  return (
    <LineIcon {...props}>
      <path d="M20 12a8 8 0 1 1-2.3-5.7" />
      <path d="M20 4v4.5h-4.5" />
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
 * A sun, for the light theme.
 *
 * @param props - See {@link LineIconProps}.
 * @returns The icon.
 */
export function SunIcon(props: LineIconProps): React.JSX.Element {
  return (
    <LineIcon {...props}>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
    </LineIcon>
  )
}

/**
 * A crescent moon, for the dark theme.
 *
 * @param props - See {@link LineIconProps}.
 * @returns The icon.
 */
export function MoonIcon(props: LineIconProps): React.JSX.Element {
  return (
    <LineIcon {...props}>
      <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" />
    </LineIcon>
  )
}

/**
 * A play (triangle) or pause (two bars) icon, drawn so it looks the same on
 * every system (the ▶/⏸ characters depend on the fonts installed).
 *
 * @param props - The component's props.
 * @param props.playing - Show the pause icon instead of play.
 * @returns The icon, hidden from screen readers (the button has a label).
 */
export function PlayIcon({ playing }: { playing: boolean }): React.JSX.Element {
  return (
    <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true" focusable="false">
      {playing ? (
        <>
          <rect x="1.5" y="1" width="2.5" height="8" fill="currentColor" />
          <rect x="6" y="1" width="2.5" height="8" fill="currentColor" />
        </>
      ) : (
        <path d="M2 1 L9 5 L2 9 Z" fill="currentColor" />
      )}
    </svg>
  )
}

/**
 * A key: the setlist.fm API key.
 *
 * @param props - See {@link LineIconProps}.
 * @returns The icon.
 */
export function KeyIcon(props: LineIconProps): React.JSX.Element {
  return (
    <LineIcon {...props}>
      <circle cx="7.5" cy="15.5" r="4.5" />
      <path d="M10.7 12.3 L21 2 M15.5 7.5 l3 3 M18.5 4.5 l2.5 2.5" />
    </LineIcon>
  )
}

/**
 * A question mark in a circle: help.
 *
 * @param props - See {@link LineIconProps}.
 * @returns The icon.
 */
export function HelpIcon(props: LineIconProps): React.JSX.Element {
  return (
    <LineIcon {...props}>
      <circle cx="12" cy="12" r="9.5" />
      <path d="M9.3 9.2a2.8 2.8 0 0 1 5.4 1c0 1.9-2.7 2.5-2.7 4" />
      <circle cx="12" cy="17.3" r="0.6" fill="currentColor" />
    </LineIcon>
  )
}

/**
 * An "i" in a circle: a tip that opens help.
 *
 * @param props - See {@link LineIconProps}.
 * @returns The icon.
 */
export function InfoIcon(props: LineIconProps): React.JSX.Element {
  return (
    <LineIcon {...props}>
      <circle cx="12" cy="12" r="9.5" />
      <path d="M12 11v6" />
      <circle cx="12" cy="7.6" r="0.6" fill="currentColor" />
    </LineIcon>
  )
}
