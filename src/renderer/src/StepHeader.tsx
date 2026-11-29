import { CheckIcon, FolderIcon, SearchIcon, TagIcon } from './icons'
import styles from './StepHeader.module.css'

/** One step of the work, as the header shows it. */
export interface Step {
  label: string
  /** What's been chosen or what's left, shown under the label. */
  detail: string
  done: boolean
}

interface Props {
  folder: Step
  show: Step
  tag: Step
  /** Shown at the end of the header (e.g. the theme switch). */
  children?: React.ReactNode
}

const ICONS = [FolderIcon, SearchIcon, TagIcon]

/**
 * The app's header: its name, and the three steps (folder, show, tags) with
 * the first one not yet done marked as current.
 *
 * @param props - The component's props.
 * @param props.folder - Choosing the folder.
 * @param props.show - Finding the show.
 * @param props.tag - Writing the tags.
 * @param props.children - Shown at the end of the header.
 * @returns The header.
 */
export function StepHeader({ folder, show, tag, children }: Props): React.JSX.Element {
  const steps = [folder, show, tag]
  const current = steps.findIndex((s) => !s.done)
  return (
    <header className={styles.header}>
      <div
        className={styles.brand}
        title="Choose the folder with a show’s audio files, find the show on setlist.fm (the search is filled in from the folder where it can be), line the setlist up with your files, then write the tags (FLAC, MP3, AAC or ALAC), or save an Mp3tag import file instead."
      >
        <span className={styles.logo} aria-hidden="true">
          <span />
          <span />
          <span />
          <span />
        </span>
        <div>
          <h1>Setsage</h1>
          <p className={styles.tagline}>Tag live shows from setlist.fm</p>
        </div>
      </div>
      <div className={styles.end}>
        <ol className={styles.steps} aria-label="Progress">
          {steps.map((s, i) => {
            const Icon = s.done ? CheckIcon : ICONS[i]
            const state = s.done ? styles.done : i === current ? styles.current : ''
            return (
              <li
                key={s.label}
                className={`${styles.step} ${state}`}
                aria-current={i === current ? 'step' : undefined}
              >
                <span className={styles.badge}>
                  <Icon size={14} />
                </span>
                <span className={styles.text}>
                  <span className={styles.label}>{s.label}</span>
                  <span className={styles.detail}>{s.detail}</span>
                </span>
              </li>
            )
          })}
        </ol>
        {children}
      </div>
    </header>
  )
}
