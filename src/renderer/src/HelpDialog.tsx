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
        SetScribe tags a live recording using the show’s setlist from setlist.fm. The steps at the
        top show how far you’ve got.
      </p>
      <ol>
        <li>
          <strong>Choose the show’s folder</strong> in the sidebar (<em>Choose folder…</em>, or{' '}
          <em>Recent folders…</em>). Its audio files are listed at once; click a file’s ▶ to listen.
          The player at the bottom plays the next file when one ends, and has <em>+30s</em> to skip
          crowd noise. Changed the files in another program? <em>Reload</em> reads them again
          without closing the show.
        </li>
        <li>
          <strong>Find the show.</strong> The folder fills in the band and date (from the files’
          artist and date tags, or a folder name like <code>gd85-09-03</code>), and a note says
          where each came from. Nothing is searched yet: check them and click <em>Find shows</em>.
          You can also search without a folder; <em>Find shows</em> waits until a band is typed. The
          date can be:
          <ul>
            <li>empty: browse the band’s years, then expand one to see its shows;</li>
            <li>
              <code>1977</code> or <code>1977-05</code>: every show that year or month;
            </li>
            <li>
              <code>1977-05-08</code>: that day’s show (or its early and late shows).
            </li>
          </ul>
          A single match opens by itself; otherwise click <em>Open</em>. If the band name is
          ambiguous, you choose from a list. The open show is headed by a ticket with its date,
          venue and track count. <em>Change show</em> goes back to the search without closing the
          show, and <em>← Back to …</em> returns to it. A new search, or choosing another folder,
          closes the open show.
        </li>
        <li>
          <strong>Check the album title.</strong> If the show doesn’t fit{' '}
          <code>yyyy-mm-dd Venue - City, State</code>, you’re asked for one.
        </li>
        <li>
          <strong>Line up and write.</strong> Line the setlist up with your files (see below), then
          write the tags. Or choose <em>Text file for Mp3tag</em> under <em>Export as</em> to copy
          or save rows for Mp3tag’s <em>Text file → Tag</em> import instead.
        </li>
      </ol>
      <p>
        <strong>Have the taper’s text file?</strong> Many recordings come with a text file listing
        the setlist (<code>d1t01 - Bertha</code>, <code>101 - Bertha</code>, <code>01. Bertha</code>
        …). <em>Use text file</em>, beside <em>Find shows</em>, asks for the file, with the one in
        the folder that best fits the audio files already selected, and fills in the show from it:
        each track goes beside the file its number names (else in order), and the date, venue and
        city come from the top of the file.
      </p>
      <p>
        <strong>No show on setlist.fm?</strong> Choose <em>Edit tags</em>, beside{' '}
        <em>Find shows</em>, to edit and write the tags the files already have, without a setlist.
        You get a track per file, titled from its title tag (or its name), with tuning and crowd
        files marked <em>Not a song</em>, and the album, artist, album artist and date the files
        share (the artist and date otherwise come from the folder name). <em>Find the show</em> goes
        back to the search. It needs an open folder with audio files in it.
      </p>
      <p>
        Press <kbd>F1</kbd> to open this help at any time, or click an ⓘ beside a control to open it
        at the matching section.
      </p>
    </>
  ),
  lineup: (
    <>
      <p>
        Your files are on the left in folder order, and the setlist’s tracks on the right.{' '}
        <strong>The track in each row is written to the file in that row</strong>; nothing is
        guessed, so you always see what goes where.
      </p>
      <ul>
        <li>
          <strong>Album details</strong> (album title, artist, album artist and date) are above the
          table; edit them as needed. They’re written to every file.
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
          <strong>Not a song</strong> marks tuning, crowd or banter files. They keep their place and
          are tagged with the album, titled from the file (or “Tuning”).
        </li>
        <li>
          <strong>Line up by titles</strong> appears when the files already have titles that match
          the setlist. It lines everything up in one click, and <em>Undo line-up</em> puts it back
          until you edit the tracks again.
        </li>
        <li>
          <strong>Different counts:</strong> a banner warns when the folder has more files or fewer
          than the setlist has tracks. Extra files are left untagged, extra tracks aren’t written,
          and <em>Write</em> asks you to confirm.
        </li>
      </ul>
      <p>Not sure what a file is? Click its ▶ and listen.</p>
    </>
  ),
  writing: (
    <>
      <p>
        The write bar above the player says how many fields will be written to how many files, and
        how many values will change. Click <strong>Write</strong> to tag the files. Once every file
        is written, the steps at the top start over, ready for the next show.
      </p>
      <ul>
        <li>
          <strong>Review changes</strong> (open to start with; click it to fold it away) shows each
          file’s new value with its current value under it; changed values are highlighted. Every
          field starts ticked, except <em>Album</em> and <em>Date</em> in files that already have
          them. Tick only the fields you want written, or use <em>Select all</em> and{' '}
          <em>Select changed only</em>.
        </li>
        <li>
          <strong>Fields written:</strong> title, track and disc numbers and totals, album, artist,
          album artist and date. A blank value removes that tag.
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
          <strong>Everything else is kept:</strong> other tags (genre, comments…) and cover art.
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
