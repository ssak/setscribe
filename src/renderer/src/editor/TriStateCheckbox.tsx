// A checkbox that can also show as partly ticked.

interface Props {
  /** Accessible name. */
  label: string
  checked: boolean
  /** Show as partly ticked (only when not checked). */
  indeterminate?: boolean
  disabled?: boolean
  /** Called with the new ticked state. */
  onChange: (checked: boolean) => void
}

/**
 * A checkbox that can also show a partly-ticked state, for "select all"
 * boxes when only some cells are selected.
 *
 * @param props - The component's props.
 * @param props.label - Accessible name.
 * @param props.checked - Whether it's ticked.
 * @param props.indeterminate - Show as partly ticked (only when not checked).
 * @param props.disabled - Whether it's locked.
 * @param props.onChange - Called with the new ticked state.
 * @returns The checkbox.
 */
export function TriStateCheckbox({
  label,
  checked,
  indeterminate,
  disabled,
  onChange
}: Props): React.JSX.Element {
  return (
    <input
      type="checkbox"
      aria-label={label}
      checked={checked}
      disabled={disabled}
      // The partly-ticked state can only be set on the element, not as an attribute.
      ref={(input) => {
        if (input) input.indeterminate = !!indeterminate && !checked
      }}
      onChange={(event) => onChange(event.target.checked)}
    />
  )
}
