// The help dialog: about SetScribe, contents, and one section per topic.

import { useEffect, useRef } from 'react'
import { HELP_TOPICS, versionText, type HelpTopic } from './help'
import { Modal } from './Modal'
import styles from './HelpDialog.module.css'

/** Where setlist.fm hands out API keys. */
const API_PAGE = 'https://www.setlist.fm/settings/api'
/** The GPL's text. */
const LICENSE_PAGE = 'https://www.gnu.org/licenses/gpl-3.0.html'

/** Each section's content. */
const CONTENT: Record<HelpTopic, React.JSX.Element> = {
  start: (
    <>
      <p>
        SetScribe tags a live recording: open its folder, fill in the new tags (from etree,
        setlist.fm, a setlist text file kept with the recording, or by typing), check what will
        change, and save them to the files.
      </p>
      <ol>
        <li>
          <strong>Open the show’s folder</strong> with <em>Choose folder…</em> at the top, or pick
          it from <em>Recent folders…</em>. Its files and their current tags show straight away, one
          row per file. Changed the files in another program? <em>Reload</em> reads them again,
          keeping your edits.
        </li>
        <li>
          <strong>Pick a tag source</strong> (see <em>Tag source</em>): find the show on etree or
          setlist.fm, open a setlist text file, or just type over the files’ own tags.
        </li>
        <li>
          <strong>Edit the tags</strong> (see <em>Editing tags</em>): set the values every file
          shares once, and line the tracks up with the files.
        </li>
        <li>
          <strong>Review &amp; write</strong> (see <em>Reviewing and writing tags</em>): check each
          change, optionally rename the files, and write. Or save a text file for Mp3tag instead.
        </li>
      </ol>
      <p>
        <strong>Listening:</strong> click a file’s ▶ to play it. The player at the bottom has{' '}
        <em>+30s</em> to skip crowd noise, <em>Next file</em> and <em>Stop</em>, and can play the
        next file when one ends (<em>Play next file automatically</em>).
      </p>
      <p>
        Press <kbd>F1</kbd> to open this help at any time, or click an ⓘ beside a heading to open it
        at the matching section.
      </p>
    </>
  ),
  source: (
    <>
      <p>
        <strong>Tag Source</strong>, above the table, fills in the new tags from somewhere other
        than the files themselves. Nothing is written until you review and write.
      </p>
      <ul>
        <li>
          <strong>Find the show</strong> opens the search, with the band and date filled in when the
          files’ tags or the folder’s name give them (e.g. <code>gd85-09-03</code>).{' '}
          <em>Search on</em> chooses <strong>etree</strong> (etreedb.org, no API key needed),{' '}
          <strong>setlist.fm</strong> (needs your API key) or <strong>both</strong>, whose shows are
          listed together, each marked with where it came from. The choice is remembered. Nothing is
          searched until you click <em>Find shows</em>. An empty date browses the band’s years;{' '}
          <code>1977</code> or <code>1977-05</code> lists that year or month;{' '}
          <code>1977-05-08</code> finds that day’s show. One match opens by itself; otherwise click{' '}
          <em>Open</em>. If several bands share the name, you choose one. The files’ genre is kept.
        </li>
        <li>
          <strong>The exact recording:</strong> a show is often taped by several people, and etree
          gives each recording its own number, the <em>shnid</em>. It’s often part of the folder’s
          or a text file’s name (the <code>2453</code> in <code>ph1990-06-05.2453.txt</code>). When
          SetScribe finds one, the search shows it, and <em>Look up shnid</em> opens that recording
          with its own track list, so the tracks line up with your files. Opening that show from a
          list also uses your recording. Once found, its show comes first in every list, marked{' '}
          <em>Your recording</em>, and the source line says e.g. <em>etree · shnid 2453</em>.
        </li>
        <li>
          <strong>Search options</strong> (remembered):{' '}
          <em>Look for the exact recording on etree first</em> (on by default) tries the shnid when
          you click <em>Find shows</em>. The recording found opens as the best match; the band’s
          other shows are still listed behind <em>Choose another show</em>. If it isn’t found, the
          search goes by band and date. <em>If nothing is found, search the other source</em> (on by
          default) tries setlist.fm after etree, or etree after setlist.fm, when the band or show
          isn’t found; setlist.fm is skipped without an API key.
        </li>
        <li>
          <strong>Open text file</strong> reads the setlist from a taper’s text file in the folder (
          <code>d1t01 - Bertha</code>, <code>101 - Bertha</code>, <code>01. Bertha</code>…). The
          card names the file that best fits the number of audio files, and clicking it reads that
          file straight away; with none, it opens a file chooser. The date, venue and city come from
          the top of the file. When the tracks’ numbers match the file names (<code>d1t03</code>),
          each goes beside its file; otherwise they pair in order.
        </li>
        <li>
          <strong>Type over the files’ own tags:</strong> no source needed; just edit the table.
        </li>
      </ul>
      <p>
        Once a source is used, it’s shown in one line; <em>Change source</em> switches to the
        search, or <em>Choose text file…</em> picks a different text file. The album title is built
        as <code>yyyy-mm-dd Venue - City, State</code>; if the show’s details don’t fit that, you’re
        asked for a title.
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
          <strong>Shared by every file</strong> (album, artist, album artist, date, genre): type a
          value once and click <em>Apply to all rows</em> (or press <kbd>Enter</kbd>). Values not
          yet applied are marked. When rows differ, the field shows <em>Mixed</em>.
        </li>
        <li>
          <strong>Edit any cell</strong> in its row, e.g. a guest artist on one track; that row then
          keeps its own value until shared values are applied again. In titles, <kbd>Enter</kbd>{' '}
          moves to the next title (<kbd>Shift</kbd>+<kbd>Enter</kbd> the one before), ready to type
          over.
        </li>
        <li>
          <strong>Move a track</strong> by dragging its handle, or focus the handle and press{' '}
          <kbd>↑</kbd> or <kbd>↓</kbd>. <kbd>Escape</kbd> cancels a drag.
        </li>
        <li>
          <strong>Insert above</strong> adds an empty row; <strong>Duplicate</strong> copies a track
          for a song split across two files; ✕ deletes a track; <em>Add track</em> adds one at the
          end.
        </li>
        <li>
          <strong>Columns</strong> chooses which fields show (Genre is off at first) and their
          order. It’s remembered; <em>Reset to defaults</em> puts it back.
        </li>
        <li>
          <strong>Line up by titles</strong> appears when the files already have titles that match
          the new tracks. It lines everything up in one click, and <em>Undo line-up</em> puts it
          back until you edit the tracks again.
        </li>
        <li>
          <strong>Different counts:</strong> a banner warns when the folder has more files or fewer
          than there are tracks. A file with no track beside it isn’t tagged, a track with no file
          isn’t written, and writing asks you to confirm (<em>Write anyway</em>).
        </li>
      </ul>
      <p>Not sure what a file is? Click its ▶ and listen.</p>
    </>
  ),
  writing: (
    <>
      <p>
        The bar pinned above the player says how many values will change in how many files.{' '}
        <strong>Review &amp; write</strong> shows exactly what will be written, then writes it.
      </p>
      <ul>
        <li>
          <strong>Fields to write</strong> lists each field with how many files it changes. Every
          field starts ticked, except <em>Album</em>, <em>Date</em> and <em>Genre</em> in files that
          already have them. Untick a field, a file or a single value to leave it alone, or use{' '}
          <em>Tick all</em> and <em>Only changed</em>.
        </li>
        <li>
          <strong>Changes by file</strong> shows each file’s new values with the current ones struck
          through; <em>Only files with changes</em> hides the rest.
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
          saves <code>date|album|title|track|disc</code> rows for Mp3tag’s <em>Text file → Tag</em>{' '}
          import.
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
          never re-encoded. Playback stops while files are written, and the folder is read again
          afterwards.
        </li>
      </ul>
      <p>
        <em>Back to editing</em> closes the review without writing.
      </p>
    </>
  ),
  convert: (
    <>
      <p>
        SetScribe can’t play or tag SHN (Shorten), APE (Monkey’s Audio), WavPack, WAV or AIFF files,
        but it can convert them. A folder that holds only such files shows the conversion straight
        away; a folder that also has other audio shows a note with <em>Convert…</em>.
      </p>
      <ul>
        <li>
          <strong>FLAC</strong> is lossless: the new file holds exactly the same audio, and
          SetScribe checks that it does before keeping it. The compression level only trades size
          for speed. Bit depth and sample rate are kept.
        </li>
        <li>
          <strong>MP3</strong> is smaller but lossy: choose VBR V0 or V2, or a constant bitrate.
          Keep the originals if you might want lossless copies later.
        </li>
        <li>
          <strong>Checksums:</strong> if the folder has <code>.md5</code> or <code>.st5</code> files
          listing the originals, each original is checked first. One that doesn’t match is left
          alone and reported, as the copy may be damaged.
        </li>
        <li>
          <strong>The originals</strong> can be moved into a subfolder (<code>shn</code> by
          default), with copies of the folder’s text and checksum files, left where they are, or
          moved to the trash (Recycle Bin). One that can’t go to the trash, as on some network
          shares, stays put. After an MP3 conversion, emptying the trash leaves only the lossy
          copies. Under WSL there’s no Recycle Bin for files on Windows drives, so this option reads{' '}
          <em>Delete them permanently</em> and does just that. Only files that converted are moved,
          and nothing is ever replaced. If the subfolder already holds an identical copy (from an
          earlier conversion), the original is deleted instead.
        </li>
        <li>
          <strong>From a CD:</strong> choose the CD (or a folder on it) with <em>Choose folder…</em>
          . A folder that can’t be written to is left alone: the new files are saved in a folder of
          their own (named after the CD, or its text file for a whole drive) inside the place you
          choose with <em>Choose where to save…</em>, which is remembered. The text and checksum
          files are copied there too. Info files (<code>.nfo</code>, <code>.log</code>,{' '}
          <code>.cue</code>) are copied as well.
        </li>
        <li>
          <strong>In the background:</strong> a CD is ripped (or converted) in the background, so
          you can open and tag other folders meanwhile. The rip shows in the inbox at the top right:
          click it there to see its progress or cancel it, and <em>Hide</em> (or <kbd>Escape</kbd>)
          to put the progress away. When a rip is done, it stays in the inbox, whose badge counts
          the finished rips, until you click <em>Open</em> to tag the new folder or <em>Dismiss</em>
          . If SetScribe isn’t in front, a system notification appears too; click it to open the
          folder. One rip runs at a time, and closing SetScribe while one runs asks first.
        </li>
        <li>
          <strong>Audio CDs</strong> are ripped the same way: choose the CD and click{' '}
          <em>Rip … tracks</em>. Linux shows the tracks as WAV and macOS as AIFF; on Windows they
          show as <code>.cda</code> files, which SetScribe reads from the disc itself. Each track is
          read twice and kept only if both reads match, so a scratched track may fail; a whole CD
          takes about half an hour. A CD can also be ripped to <strong>WAV</strong>: uncompressed,
          exactly as read, but SetScribe can’t tag WAV files, so convert them to FLAC to tag them.
          Under WSL, mount the drive first (<code>sudo mount -t drvfs F: /mnt/f</code>).
        </li>
        <li>
          <strong>Afterwards</strong> the folder is read again and the new files show, ready to tag.
          SHN files carry no tags, so the new ones start empty: if a text file in the folder lists
          the tracks, the artist, date and titles are filled in from it straight away, as{' '}
          <em>Open text file</em> would; otherwise the show search opens, filled in from the
          folder’s name (nothing is searched until you click <em>Find shows</em>). <em>Cancel</em>{' '}
          stops at once and throws away the file being converted.
        </li>
      </ul>
    </>
  ),
  key: (
    <>
      <p>
        Searching setlist.fm needs your own API key; etree (etreedb.org) needs none, so the key is
        optional. It’s free for non-commercial use:{' '}
        <a href={API_PAGE} target="_blank" rel="noreferrer">
          apply for one on setlist.fm
        </a>
        .
      </p>
      <ul>
        <li>
          <strong>Entering or changing it:</strong> the app asks when a setlist.fm search needs a
          key and there’s none (not when it starts). The key button at the top opens the same dialog
          to add, change or remove the key.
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
        SetScribe reads FLAC, MP3, AAC and M4A files directly in the chosen folder, not in folders
        inside it. Choose the folder that holds the tracks.
      </dd>
      <dt>Lots of changes as soon as a folder opens</dt>
      <dd>
        Files often store the track number as <code>3/12</code>, or have no track or disc totals.
        SetScribe writes the number and the total as separate tags, so those count as changes. Use{' '}
        <em>Only changed</em> in the review, or untick the fields you want to leave alone.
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
        Another program (a player, Roon, Mp3tag) has the file open, or the folder can’t be written
        to. Close the other program and try again.
      </dd>
      <dt>An ALAC file won’t play</dt>
      <dd>The built-in player can’t play Apple Lossless; its tags can still be written.</dd>
    </dl>
  )
}

interface Props {
  /** The section to show first; the top when not given. */
  topic?: HelpTopic
  /** Called on Close or Escape. */
  onClose: () => void
}

/**
 * The help: the app's name, version, license and copyright, contents links,
 * then a section per topic (getting started, the
 * tag source, editing, writing, converting, the API key, troubleshooting). Opens
 * scrolled to `topic`.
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
      <header aria-label="About SetScribe" className={styles.about}>
        <p className={styles.name}>SetScribe</p>
        <p>{versionText(__APP_VERSION__, __APP_COMMIT__)}</p>
        <p>
          License:{' '}
          <a href={LICENSE_PAGE} target="_blank" rel="noreferrer">
            GNU General Public License v3 or later
          </a>
        </p>
        <p>Copyright © 2026 Steve Sak. SetScribe is free software and comes with no warranty.</p>
      </header>
      <nav aria-label="Help topics" className={styles.toc}>
        {HELP_TOPICS.map(({ id, title }) => (
          <button key={id} type="button" className={styles.tocLink} onClick={() => show(id)}>
            {title}
          </button>
        ))}
      </nav>
      {HELP_TOPICS.map(({ id, title }) => (
        <section
          key={id}
          aria-labelledby={`help-${id}`}
          ref={(element) => {
            if (element) sections.current.set(id, element)
          }}
          className={`${styles.section} ${id === topic ? styles.current : ''}`}
        >
          <h3 id={`help-${id}`}>{title}</h3>
          {CONTENT[id]}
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
