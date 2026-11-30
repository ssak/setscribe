import { plural } from '../../shared/text'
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
  /** The app's controls (help, API key, theme), set apart at the end. */
  controls?: React.ReactNode
}

const ICONS = [FolderIcon, SearchIcon, TagIcon]

/**
 * Describes the three steps from where the work is up to.
 *
 * @param state - What's done so far.
 * @param state.folderName - The chosen folder's name, if any.
 * @param state.fileCount - Audio files in it.
 * @param state.show - The open show's artist and date, if one is open.
 * @param state.problemCount - What must be fixed before writing (with a show open).
 * @param state.finished - The show's tags were just written: the steps start
 *   over for the next show (until the show is edited again).
 * @returns The folder, show and tags steps.
 */
export function describeSteps({
  folderName,
  fileCount,
  show,
  problemCount,
  finished = false
}: {
  folderName: string
  fileCount: number
  show: { artist: string; date: string } | null
  problemCount: number
  finished?: boolean
}): Pick<Props, 'folder' | 'show' | 'tag'> {
  if (finished) {
    const start = describeSteps({ folderName: '', fileCount: 0, show: null, problemCount: 0 })
    return { ...start, folder: { ...start.folder, detail: 'Tagged! Choose the next show' } }
  }
  return {
    folder: {
      label: 'Folder',
      detail: folderName || 'Choose the show’s files',
      done: fileCount > 0
    },
    show: {
      label: 'Show',
      detail: show ? `${show.artist} · ${show.date}` : 'Find it on setlist.fm',
      done: show !== null
    },
    tag: {
      label: 'Tags',
      detail: !show
        ? 'Line up and write'
        : problemCount > 0
          ? `${plural(problemCount, 'thing')} to fix`
          : 'Ready to write',
      done: show !== null && problemCount === 0
    }
  }
}

/**
 * The app's header, in three parts: its name; the three steps (folder, show,
 * tags) as a quiet stepper, with the first one not yet done marked as
 * current; and the app's controls, set apart at the end.
 *
 * @param props - The component's props.
 * @param props.folder - Choosing the folder.
 * @param props.show - Finding the show.
 * @param props.tag - Writing the tags.
 * @param props.controls - The app's controls.
 * @returns The header.
 */
export function StepHeader({ folder, show, tag, controls }: Props): React.JSX.Element {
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
          <h1>SetScribe</h1>
          <p className={styles.tagline}>Tag live shows from setlist.fm</p>
        </div>
      </div>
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
                <Icon size={12} />
              </span>
              <span className={styles.text}>
                <span className={styles.label}>{s.label}</span>
                <span className={styles.detail}>{s.detail}</span>
              </span>
            </li>
          )
        })}
      </ol>
      {controls && (
        <div role="group" aria-label="App controls" className={styles.controls}>
          {controls}
        </div>
      )}
    </header>
  )
}
