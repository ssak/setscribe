// The small (i) button that opens help at a section.

import { HELP_TOPICS, useHelp, type HelpTopic } from './help'
import { InfoIcon } from './icons'

/**
 * A small (i) button that opens help at a section. It doesn't toggle or submit
 * whatever it sits in (e.g. a details summary or a form).
 *
 * @param props - The component's props.
 * @param props.topic - The help section to open.
 * @returns The button.
 */
export function HelpTip({ topic }: { topic: HelpTopic }): React.JSX.Element {
  const openHelp = useHelp()
  const title = HELP_TOPICS.find((helpTopic) => helpTopic.id === topic)!.title
  return (
    <button
      type="button"
      className="help-tip"
      aria-label={`Help: ${title}`}
      title={`Help: ${title}`}
      onClick={(event) => {
        event.preventDefault()
        event.stopPropagation()
        openHelp(topic)
      }}
    >
      <InfoIcon size={14} />
    </button>
  )
}
