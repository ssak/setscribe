import { useEffect, useRef } from 'react'
import { HELP_TOPICS, type HelpTopic } from './help'
import { Modal } from './Modal'
import styles from './HelpDialog.module.css'

const API_PAGE = 'https://www.setlist.fm/settings/api'

/** Each section's content. */
const CONTENT: Record<HelpTopic, React.JSX.Element> = {
  start: (
    <>
      <p>
        SetScribe tags a live recording: open its folder, fill in the tags (from setlist.fm, a text
        file kept with the recording, or by hand), and write them.
      </p>
      <ol>
        <li>
          <strong>Open the show’s folder</strong> with <em>Choose folder…</em> (or{' '}
          <em>Recent folders…</em>) at the top. Its files and their tags show straight away, one row
          per file; click a file’s ▶ to listen. The player at the bottom plays the next file when
          one ends, and has <em>+30s</em> to skip crowd noise. Changed the files in another program?{' '}
          <em>Reload</em> reads them again, keeping your edits.
        </li>
        <li>
          <strong>Choose where the new tags come from:</strong>
          <ul>
            <li>
              <em>Search setlist.fm</em> opens the search, filled in from the folder (the files’
              artist and date tags, or a folder name like <code>gd85-09-03</code>). Nothing is
              searched until you click <em>Find shows</em>. An empty date browses the band’s years;{' '}
              <code>1977</code> or <code>1977-05</code> lists that year or month;{' '}
              <code>1977-05-08</code> finds that day’s show. One match opens by itself; otherwise
              click <em>Open</em>. If the band name is ambiguous, you choose from a list.
            </li>
            <li>
              <em>Open text file</em> reads the setlist from a taper’s text file (
              <code>d1t01 - Bertha</code>, <code>101 - Bertha</code>, <code>01. Bertha</code>…),
              with the one that best fits the files already selected. The date, venue and city come
              from the top of the file.
            </li>
            <li>
              <em>Tag manually</em> keeps the files’ own tags, ready to type over.
            </li>
          </ul>
          Then <em>Change source</em> switches. If a show doesn’t fit the album title format{' '}
          <code>yyyy-mm-dd Venue - City, State</code>, you’re asked for a title.
        </li>
        <li>
          <strong>Edit the shared values</strong> (album, artist, album artist, date, genre) once,
          and click <em>Apply to all rows</em>.
        </li>
        <li>
          <strong>Line up and write.</strong> Line the tracks up with your files (see below), then{' '}
          <em>Review &amp; write</em>. A text file for Mp3tag’s <em>Text file → Tag</em> import can
          be saved there instead.
        </li>
      </ol>
      <p>
        Press <kbd>F1</kbd> to open this help at any time, or click an ⓘ beside a control to open it
        at the matching section.
      </p>
    </>
  ),
  lineup: (
    <>
      <p>
        Your files are on the left in folder order, and the tags to write on the right.{' '}
        <strong>Each row’s tags are written to the file beside it</strong>; nothing is guessed, so
        you always see what goes where. A new value that differs from the file’s is highlighted,
        with the file’s current value struck through under it.
      </p>
      <ul>
        <li>
          <strong>Shared values</strong> (album, artist, album artist, date, genre) are edited once
          above the table and applied to every row. Any row can also have its own, e.g. a track with
          a guest artist; the shared field then shows <em>Mixed</em>.
        </li>
        <li>
          <strong>Edit titles</strong> by typing in them. <kbd>Enter</kbd> moves to the next title (
          <kbd>Shift</kbd>+<kbd>Enter</kbd> the one before), ready to type over.
        </li>
        <li>
          <strong>Move a track</strong> by dragging its handle, or focus the handle and press{' '}
          <kbd>↑</kbd> or <kbd>↓</kbd>. <kbd>Escape</kbd> cancels a drag.
        </li>
        <li>
          <strong>Insert above</strong> adds an empty row; <strong>Duplicate</strong> copies a track
          for a song split across two files; ✕ deletes a track.
        </li>
        <li>
          <strong>Columns</strong> chooses which fields show, and their order. It’s remembered.
        </li>
        <li>
          <strong>Line up by titles</strong> appears when the files already have titles that match
          the setlist. It lines everything up in one click, and <em>Undo line-up</em> puts it back
          until you edit the tracks again.
        </li>
        <li>
          <strong>Different counts:</strong> a banner warns when the folder has more files or fewer
          than there are tracks. Extra files are left untagged, extra tracks aren’t written, and{' '}
          <em>Write</em> asks you to confirm.
        </li>
      </ul>
      <p>Not sure what a file is? Click its ▶ and listen.</p>
    </>
  ),
  writing: (
    <>
      <p>
        The bar above the player says how many values will change in how many files.{' '}
        <strong>Review &amp; write</strong> shows what will be written, then writes it.
      </p>
      <ul>
        <li>
          <strong>Fields to write</strong> lists each field with how many files it changes. Every
          field starts ticked, except <em>Album</em>, <em>Date</em> and <em>Genre</em> in files that
          already have them. Untick a field, a file or a single value to leave it alone, or use{' '}
          <em>Tick all</em> and <em>Only changed</em>.
        </li>
        <li>
          <strong>Fields written:</strong> title, track and disc numbers and totals, album, artist,
          album artist, date and genre. A blank value removes that tag.
        </li>
        <li>
          <strong>Renaming files:</strong> tick <em>Rename files when writing</em> and edit the
          pattern, e.g. <code>&lt;track number&gt; &lt;artist&gt; &lt;track name&gt;</code>. Each{' '}
          <code>&lt;field&gt;</code> is replaced by the file’s new value (the brackets aren’t kept),
          so a file becomes <code>01 Grateful Dead Minglewood.flac</code>. A preview shows every new
          name. Files are renamed after their tags are written, and an existing file is never
          replaced.
        </li>
        <li>
          <strong>Mp3tag instead:</strong> <em>Or save a text file for Mp3tag instead</em> copies or
          saves rows for Mp3tag’s <em>Text file → Tag</em> import.
        </li>
        <li>
          <strong>Everything else is kept:</strong> other tags (comments, composer…) and cover art.
        </li>
        <li>
          <strong>Formats:</strong> FLAC, MP3, AAC, and AAC or ALAC in M4A. Each file’s format is
          detected from its contents, not just its name.
        </li>
        <li>
          <strong>Safe writes:</strong> each file is written to a temporary copy, checked, and only
          then swapped in. If anything fails, the original is left exactly as it was. The audio is
          never re-encoded. Playback stops while files are written.
        </li>
      </ul>
    </>
  ),
  key: (
    <>
      <p>
        SetScribe looks shows up with your own setlist.fm API key. It’s free for non-commercial use:{' '}
        <a href={API_PAGE} target="_blank" rel="noreferrer">
          apply for one on setlist.fm
        </a>
        .
      </p>
      <ul>
        <li>
          <strong>Entering or changing it:</strong> the app asks when it has no key. The key button
          at the top opens the same dialog to change the key or remove it.
        </li>
        <li>
          <strong>Checked, then saved:</strong> a new key is tried with setlist.fm first and saved
          only if it’s accepted. It’s kept in SetScribe’s settings folder, encrypted with your
          system’s protection where there is one.
        </li>
        <li>
          <strong>Environment variable:</strong> if <code>SETLISTFM_API_KEY</code> is set, it’s used
          instead of a saved key.
        </li>
        <li>
          <strong>Rejected key:</strong> if setlist.fm stops accepting the saved key, you’re asked
          for a new one.
        </li>
      </ul>
    </>
  ),
  trouble: (
    <dl className={styles.trouble}>
      <dt>“There’s no setlist.fm API key yet…”</dt>
      <dd>Click the key button at the top and enter your key.</dd>
      <dt>“setlist.fm rejected the API key”</dt>
      <dd>
        The key is wrong or revoked: enter a new one. If it comes from{' '}
        <code>SETLISTFM_API_KEY</code>, fix the variable.
      </dd>
      <dt>“Couldn’t reach setlist.fm…” or “…didn’t answer within 15 seconds”</dt>
      <dd>You’re offline, or a firewall or proxy is blocking setlist.fm.</dd>
      <dt>“setlist.fm is limiting how often it can be asked”</dt>
      <dd>Wait a minute and try again.</dd>
      <dt>“No shows found…”</dt>
      <dd>Check the date, or leave it empty to browse the band’s years.</dd>
      <dt>
        <em>Find shows</em> is greyed out
      </dt>
      <dd>Type a band first; the folder fills it in only when its tags or name give one.</dd>
      <dt>“There are no audio files…” in a folder</dt>
      <dd>
        SetScribe reads FLAC, MP3, AAC and M4A files directly in the chosen folder. Choose the
        folder that holds the tracks.
      </dd>
      <dt>Files get the wrong songs</dt>
      <dd>
        Track N is written to file N. Drag tracks until each sits beside its file; ▶ plays a file to
        check which song it is.
      </dd>
      <dt>A write fails with “…didn’t save correctly”</dt>
      <dd>
        The check after writing caught a value the format can’t store (e.g. track number 0). The
        original file is unchanged.
      </dd>
      <dt>
        A write fails with <code>EBUSY</code> or <code>EPERM</code>
      </dt>
      <dd>
        Another program (a player, Roon, Mp3tag) has the file open, or the folder is read-only.
        Close it and try again.
      </dd>
      <dt>An ALAC file won’t play</dt>
      <dd>The built-in player can’t play Apple Lossless; its tags can still be written.</dd>
    </dl>
  )
}

interface Props {
  /** The section to show first; the top when not given. */
  topic?: HelpTopic
  onClose: () => void
}

/**
 * The help: contents links, then a section per topic (getting started, lining
 * up, writing, the API key, troubleshooting). Opens scrolled to `topic`.
 *
 * @param props - The component's props.
 * @param props.topic - The section to show first.
 * @param props.onClose - Called on Close or Escape.
 * @returns The dialog.
 */
export function HelpDialog({ topic, onClose }: Props): React.JSX.Element {
  const sections = useRef(new Map<HelpTopic, HTMLElement>())

  /**
   * Scrolls a section to the top of the dialog.
   *
   * @param id - The section.
   */
  function show(id: HelpTopic): void {
    // jsdom has no scrollIntoView.
    sections.current.get(id)?.scrollIntoView?.({ block: 'start' })
  }

  useEffect(() => {
    if (topic) show(topic)
  }, [topic])

  return (
    <Modal title="Help" onCancel={onClose} className={styles.help}>
      <nav aria-label="Help topics" className={styles.toc}>
        {HELP_TOPICS.map((t) => (
          <button key={t.id} type="button" className={styles.tocLink} onClick={() => show(t.id)}>
            {t.title}
          </button>
        ))}
      </nav>
      {HELP_TOPICS.map((t) => (
        <section
          key={t.id}
          aria-labelledby={`help-${t.id}`}
          ref={(el) => {
            if (el) sections.current.set(t.id, el)
          }}
          className={`${styles.section} ${t.id === topic ? styles.current : ''}`}
        >
          <h3 id={`help-${t.id}`}>{t.title}</h3>
          {CONTENT[t.id]}
        </section>
      ))}
      <div className={`actions end ${styles.footer}`}>
        <button type="button" className="primary" autoFocus onClick={onClose}>
          Close
        </button>
      </div>
    </Modal>
  )
}
