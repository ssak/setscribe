/**
 * Lists what must be fixed in the album before it can be exported.
 *
 * @param props - The component's props.
 * @param props.problems - The problems, e.g. a track with no title.
 * @returns The list, or nothing when there are no problems.
 */
export function ProblemsNote({ problems }: { problems: string[] }): React.JSX.Element | null {
  if (problems.length === 0) return null
  return (
    <div className="warning" role="status">
      {problems.map((p) => (
        <p key={p}>{p}</p>
      ))}
    </div>
  )
}
