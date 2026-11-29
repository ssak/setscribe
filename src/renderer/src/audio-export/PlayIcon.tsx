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
