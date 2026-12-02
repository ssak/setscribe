# How it works

## Architecture

Electron runs two kinds of process, and this app keeps privileged work in the main one:

```
┌──────────────── Renderer (React, sandboxed web page) ────────────────┐
│ App → header (FolderBar), TagEditor (SourceBar, SharedFields,         │
│       LineUpTable, ReviewDialog), FinderDialog (ShowFinder), PlayerBar │
│ Calls window.api.* only                                               │
└──────────────────────────────┬───────────────────────────────────────┘
        preload: contextBridge exposes window.api; every call goes
        through the typed IPC contract in shared/ipc.ts
┌──────────────────────────────┴───────────────────────────────────────┐
│ Main process (Node)                                                   │
│ ipc/: checks each call's arguments (zod), runs the handler, and       │
│       returns { ok, value } or { ok: false, message }                 │
│ setlistfm/: SetlistService (client with pacing, cache, lookups)       │
│ audio-folder.ts: AudioFolderSession (the picked folder, writes)       │
│ text-export.ts: the Mp3tag file                                       │
│ audio/: format detection and tag reading/writing                      │
└───────────────────────────────────────────────────────────────────────┘
```

- **The page can't touch the disk directly.** It runs in Electron's sandbox with `contextIsolation` on, and can only ask the main process to do the specific things `window.api` offers.
- **Every request is checked at the boundary.** Each IPC channel's arguments are validated against a schema ([`src/main/ipc/schemas.ts`](../src/main/ipc/schemas.ts)) before any handler runs, and failures come back as plain messages rather than Electron's wrapped errors.
- **The API key stays in the main process.**
- **Writes are restricted to the folder you picked** in the folder dialog, and only to audio files the main process found there.
- **Links open in your browser,** and only `http(s)` and `mailto` links are followed.

## 1. Finding the show ([`src/main/setlistfm/`](../src/main/setlistfm/), [`ShowFinder.tsx`](../src/renderer/src/finder/ShowFinder.tsx))

- **Band:** _Grateful Dead_ uses a built-in MusicBrainz ID. Other bands are found with setlist.fm's artist search (`/search/artists`, sorted by relevance).
  - **Picked automatically** only when exactly one band's name matches what you typed (ignoring case, punctuation and a leading "The") _and_ setlist.fm ranks it first. "phish" goes straight to Phish.
  - **Otherwise you choose** from a list, with exact name matches first and setlist.fm's description of each band ("English rock band", "Grateful Dead tribute band"). "grateful" matches a tribute band called _Grateful_, so you're asked.
  - **Page 2 is checked too** when page 1 has no exact name match ("the band" finds _The Band_ there). **More bands…** loads further pages.
- **Date:** typed as `yyyy`, `yyyy-mm` or `yyyy-mm-dd` (single-digit months and days are accepted); anything else is refused before searching.
- **Filled in from the folder** ([`src/shared/folder-hints.ts`](../src/shared/folder-hints.ts)), when a folder is chosen; nothing is searched until you click **Find shows**.
  - **Band:** the files' `ARTIST` (else `ALBUMARTIST`) tag that most files share; otherwise the folder name, either a written-out name before the date ("Grateful Dead - 1985-09-03") or a known taper abbreviation (`gd`, `jgb`, `jg`, `ph`, `abb`, `wsp`, `dmb`, `sci`, `lf`, `rd`, `phil`, `nrps`, `dso`).
  - **Date:** the files' `DATE` tag (`1985-09-03`, `1985/09/03`, `1985-09` or `1985`) or a date in the folder name (`gd85-09-03`, `1985.09.03`, `ph1997_11_22`), whichever is more specific (tags on a tie). Two-digit years up to this year's are 20xx, the rest 19xx.
  - Choosing a folder always starts over: any open show is closed, and the search is filled in only from the new folder (an earlier search is cleared). If the folder suggests nothing, the search starts empty and doesn't run.
  - **Full date:** `/search/setlists?artistMbid=…&date=dd-MM-yyyy`, listed like any other search.
  - **Year or year and month:** every page of `/search/setlists?artistMbid=…&year=yyyy`, filtered to the month, oldest first.
  - **No date:** the first and last years come from the newest and oldest pages of `/artist/{mbid}/setlists` (two requests). Each year is then counted in the background with one request, and years with no shows are hidden (for the Grateful Dead, 1996–2014). Expanding a year lists its shows, oldest first.
- **Opening a show:** a search that finds a single show opens it straight away; otherwise you click **Open**. The list then folds away behind **Choose another show**. Each new search closes the open show (and any unsaved edits to it). Opening uses the copy already fetched for the list, otherwise `/setlist/{id}`.
- **Pacing:** setlist.fm allows about 2 requests a second, so requests are spaced at least 550 ms apart. Requests you're waiting for go ahead of background year counts, and a _429 Too Many Requests_ is retried once after a pause.
- **Caching:** everything fetched is kept for the session, so browsing back and forth costs no extra requests.
- **Track numbers:** songs are numbered continuously across sets (1…N).
- **Disc numbers:** each new set starts a new disc, and encores stay on the previous set's disc.
- **Networking:** requests go through Electron's `net.fetch` (Chromium networking). That means IPv4/IPv6 fallback, system proxies and a 15-second timeout. It sends `Accept-Language: en`, because setlist.fm rejects locales such as `en-US` with _406_.
- **Errors:** 404 means "no results". Other errors become plain-language messages (bad key, rate-limited, offline, timed out, setlist.fm down).

### etreedb.org ([`src/main/etree/`](../src/main/etree/))

**Search on** in the search chooses etree, setlist.fm or both (remembered; without a setlist.fm key it starts on etree, and "both" searches etree alone). etree needs no key: queries are GraphQL `POST`s to `https://graphql.etreedb.org/`, with the same timeout and plain-language errors as setlist.fm.

- **Band:** `artists(filter: { name: { contains } })`, case-insensitive; picked automatically when exactly one band has that exact name, otherwise you choose (exact names first).
- **Dates:** etree keeps them as `mm/dd/yy` beside a `year`; a full date asks for that pair, a month for `year` plus a date starting `mm/`.
- **Years:** the first and last years with dated shows. Undated entries sit under a placeholder year (dozens of `??/??/39` for the Grateful Dead), so a year whose entries are all undated is stepped past. Each year's count is `totalCount` of one query.
- **Set lists:** a performance's `set1`–`set3` are text, one song per line (with HTML entities such as `&gt;`) or separated by commas; `>` segues split songs, `E:` labels and note marks are dropped, and each set is a disc.
- **Both:** the band is found on each source and the shows listed together by date, each marked _etree_ or _setlist.fm_; a source that fails is left out if the other answers.
- **Other source:** with _If nothing is found, search the other source_ on (remembered, on by default) and one source chosen, a search that finds no band or no shows, or fails, runs again on the other source (setlist.fm only with a key), with a note saying why.
- **The exact recording (shnid):** each recording of a performance is a _source_ whose id is its shnid. [`folder-hints.ts`](../src/shared/folder-hints.ts) takes it from the folder's name, else a text file's: a part of 3–7 digits standing alone between dots after the date (`ph1990-06-05.2453.txt`). `source(id)` gives the performance and `textdoc`, the taper's info file, read with `parseSetlistText`; if it lists no tracks, the performance's set lists are used. The shnid is shown in the search but can't be typed over. Opening a listed etree show with the folder's shnid opens that source instead when it belongs to the show.
- **Exact recording first:** with that option on (remembered, on by default), _Find shows_ tries the shnid. A recording found ranks above any band-and-date match: it opens, and the band's shows are still listed (none opened) behind _Choose another show_. If it isn't found, the search goes by band and date. Nothing is looked up until you click.
- **Ranking:** once the recording is known, its show comes first in every list (date lists and each year's shows), marked _Your recording · shnid N_, and opening it opens that recording.

## 2. Album title ([`src/shared/album-title.ts`](../src/shared/album-title.ts))

- **Format:** `yyyy-mm-dd Venue - City, State`, e.g. `1977-05-08 Barton Hall, Cornell University - Ithaca, NY`.
- **When you're asked instead:** if there's no state (common outside the US), no city, an "Unknown Venue", a venue name already containing " - ", or a date that isn't valid, the app asks you for the title. The suggestion it prefills falls back to the country where the state is missing.

## 3. Editing ([`TagEditor.tsx`](../src/renderer/src/editor/TagEditor.tsx), [`LineUpTable.tsx`](../src/renderer/src/editor/LineUpTable.tsx), [`SharedFields.tsx`](../src/renderer/src/editor/SharedFields.tsx))

Whatever the source, the tags become one editable album, and both the write and the Mp3tag text file use the edited version.

- **Shared values:** album, artist, album artist, date and genre are kept once for the album, and any track can have its own value instead (editing a shared field in a row). The strip shows the value every row has, or _Mixed_; **Apply to all rows** sets the album's value and drops the rows' own. When a folder opens, a file whose album, artist or other shared tag differs from the rest keeps its own (dates are compared as the date box reads them, so `1977/05/08` matches `1977-05-08`).
- **Track list:** edit titles and disc numbers (Enter in a title moves to the next one with its text selected, Shift+Enter to the one before), add and delete tracks, and reorder them by dragging a row's handle (mouse, touch or pen) or with ↑/↓ on the focused handle. A line shows where the track will land; Escape cancels a drag.
- **Row actions:** _Insert above_ adds an empty row at that point; _Duplicate_ copies a track just below itself (for a song split across two files). The new row's title box takes the cursor.
- **Columns** ([`columns.ts`](../src/renderer/src/editor/columns.ts)): the title always shows; Track, Track total, Disc, Disc total, Album, Artist, Album artist and Date show by default, and Genre can be added. The choice and order are remembered.
- **Numbering:** track numbers always follow list order. Tracks titled tuning, crowd and the like are counted as other tracks, not songs.
- **Stable ids:** each track has an id that never changes, so React keeps rows (and focus) steady while you edit and reorder.
- **Writing waits for a complete album:** it's blocked while a track has no album title, there are no tracks, or a track has no title. Editing stays open.

## 4. Choosing the folder ([`src/main/recent-folders.ts`](../src/main/recent-folders.ts))

- The last 10 folders opened are remembered in `recent-folders.json` in the app's user-data folder (e.g. `~/.config/setscribe` on Linux, `%APPDATA%\setscribe` on Windows). Folders that no longer exist are left out of the menu. On first start, a list saved under one of the app's earlier names (`setsage`, `setwise` or `setlistapp`, newest first) is copied over.
- **Recent folders…** reopens one without the dialog. The main process only opens folders that are in that list, so the page can't ask for an arbitrary path.
- **Reload** rescans the open folder (the same rescan that runs after writing tags). The open show, its line-up and the search are kept; files are paired by position as before.
- The folder dialog starts in the parent of the last folder opened, since shows usually sit side by side.
- On Windows and macOS the folder is also added to the system's recent items. The Linux (GTK) dialog's own _Recent_ list doesn't include folders chosen this way, hence the app's own menu.

## 5. Pairing audio files with tracks ([`src/renderer/src/editor/pairing.ts`](../src/renderer/src/editor/pairing.ts))

Pairing is by position: your files are listed on the left of the track list in folder order (natural file-name order), and **track N is written to file N**. Nothing is guessed, so you always see exactly what goes where.

- **Lining up by hand:** drag a track (or press ↑/↓ on its handle) to move it beside the right file. Insert rows for files that aren't songs; duplicate a song that's split across two files.
- **Listening:** ▶ on a file's row plays it, and that row is highlighted. The player has **+30 s** (to skip crowd noise), **Next file**, and _Play next file automatically_ (on by default; unreadable files are skipped).
- **Line up by titles** ([`lineup.ts`](../src/renderer/src/editor/lineup.ts)): offered only when the files' existing titles match at least half the songs (and at least two). The titles are aligned with the setlist like a diff, never out of order. Between matches, files titled tuning, crowd and the like get rows of their own; other files pair with the songs in between when the counts agree, and otherwise get rows titled from the file (e.g. both parts of a split song). Songs no file was found for move to the end. New rows take the disc of the song after them. **Undo line-up** puts the tracks back, until the tracks are edited again. Many tapes have no useful titles; then the button simply doesn't appear.
- **Extra files** (more files than tracks) are listed below the tracks and aren't tagged. **Extra tracks** show "No file in this position".
- **Unreadable files** keep their place in the order but aren't written.
- **Title matching** ([`src/shared/audio-match.ts`](../src/shared/audio-match.ts)), which _Line up by titles_ uses to pair a file's current title with a setlist song. Old titles that differ aren't flagged: in a tagging app they're expected to.
  - _Similarity_ ignores case, punctuation, accents and filler words.
  - It accepts subsets: "You Ain't Woman Enough" matches "…(to Take My Man)".
  - It tolerates one typo per word of five or more letters: "Unclde" matches "Uncle".
  - Titles scoring below 0.6 count as different songs.

- **Track numbers shown:** each file's own number comes from the `TRACKNUMBER`/`DISCNUMBER` tags, or failing that the file name (`d1t03`, `1-03`, `03 Title`, `t03`). Combined numbers such as `TRACKNUMBER=302` (disc 3, track 2) are decoded. These are shown for reference only; the written numbers follow the track list.
- **Count check:** a banner warns when the folder's file count differs from the setlist's track count, and **Write** then asks you to confirm (**Go back** / **Write anyway**), explaining which files or tracks will be left out.

## 6. Comparing and writing tags

The bar pinned above the player says how many values will change in how many files. **Review & write** ([`ReviewDialog.tsx`](../src/renderer/src/editor/ReviewDialog.tsx)) lists each field with how many files it changes, and each file's changes (the new value, then the current one struck through), each with its own tick; then renaming, the Mp3tag text file, and the write button with its progress and each file's result.

- **Fields written:** TITLE, TRACKNUMBER, TRACKTOTAL, DISCNUMBER, DISCTOTAL, ALBUM, ARTIST, ALBUMARTIST, DATE (`yyyy-mm-dd`, or as much as is known) and GENRE.
- **Choosing fields:** every field starts ticked, except **Album**, **Date** and **Genre** in files that already have them, so values you chose aren't overwritten unless you tick them. Files that turn up after **Reload** get the same defaults; files already shown keep your choices. Each field, file and value has a tick, with **Tick all** and **Only changed**.
- **Removing a tag:** a blank value means "remove this tag".
- **Renaming files** ([`src/shared/file-names.ts`](../src/shared/file-names.ts)): tick **Rename files when writing** and edit the **Name pattern**, which starts as `<track number> <artist> <track name>`. Each `<field>` is replaced by the file's new value, and the angle brackets aren't kept, so a file becomes e.g. `01 Grateful Dead Minglewood.flac`. The fields are `<track number>` (padded to two digits), `<track name>`, `<artist>`, `<disc>`, `<album>` and `<date>`, and the extension is kept. Characters that Windows, macOS or Linux don't allow in file names are dropped or replaced (`:` becomes ` -`, `/` becomes `-`). A preview lists every new name, and writing is blocked while two files would get the same name or a new name belongs to another file in the folder. Files are renamed after their tags are written; a file whose tags failed keeps its name. The main process never replaces an existing file, and moves files to temporary names first, so names can be swapped among the files being renamed. The option and the pattern are remembered.
- **Other tags are kept:** tags the app doesn't manage (comments, composer, Roon tags…) and cover art are left untouched.

**Format detection** ([`src/main/audio/detect.ts`](../src/main/audio/detect.ts)) reads each file's first bytes: `fLaC`, MPEG or ADTS sync words (also after an ID3 tag), or an MP4 `ftyp`. It falls back to the extension. If the two disagree, the content wins and the file is flagged, e.g. _"Named .mp3 but contains FLAC audio."_

**Tag formats** (one module each in [`src/main/audio/`](../src/main/audio/)):

| Module    | Files                        | Tags                                | Notes                                                                                                                                                                                                                                                                                                               |
| --------- | ---------------------------- | ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `flac.ts` | `.flac`                      | Vorbis comments                     | Our own reader/writer. It replaces only the comment block, reuses padding so the file size barely changes, and keeps every other block (pictures, seek tables, cue sheets) and any ID3 prefix.                                                                                                                      |
| `id3.ts`  | `.mp3`, raw ADTS `.aac`      | ID3v2.3 (v2.4 kept if already used) | Written with node-taglib-sharp. Dates use `TYER` + `TDAT` in the spec's **DDMM** order (the library would write MMDD); v2.4 files get `TDRC`. Artist, album artist and composer are read and written whole, so **AC/DC** isn't split on ID3v2.3's "/" separator. No ID3v1 tag is added if the file didn't have one. |
| `mp4.ts`  | `.m4a`, `.mp4` (AAC or ALAC) | iTunes-style atoms                  | Written with node-taglib-sharp; the date goes in `©day`. If a file has no `udta` box (the library crashes on those), an empty `udta/meta/ilst` is added first and every `stco`/`co64` chunk offset is moved so the audio is still found.                                                                            |

## Converting ([`convert.ts`](../src/main/audio/convert.ts), [`ConvertPanel.tsx`](../src/renderer/src/convert/ConvertPanel.tsx))

SHN, APE, WavPack, WAV and AIFF files are converted to FLAC or MP3 with the bundled ffmpeg, one at a time. Each result is written under a hidden temporary name and only then given its own, so a failed or cancelled conversion leaves nothing behind and no file is ever replaced; a FLAC or WAV result must decode to exactly the original's audio.

**From a CD.** When a folder holds convertible files, the main process checks that it can be written to by creating and removing an empty hidden file (asking for write permission isn't reliable for CDs on Windows or under WSL). If it can't, the panel asks where to save instead of where the originals go:

- **The output folder** is chosen with the system dialog and kept in `output-folder.json` in the user-data folder. The page only ever sends a folder _name_; the main process joins it to the remembered path, so it can't write anywhere else.
- **The folder name** starts as the CD folder's name. For a whole drive (`D:\`, `/mnt/d`, GVFS's `cdda:host=sr0`) it's the first text file's name without its extension, else `CD`.
- The new files and copies of the text, info and checksum files (`.txt`, often named after the shnid, `.nfo`, `.log`, `.cue`, `.ffp`, `.sfv`, `.md5`, `.st5`) go to `<output>/<name>/` (created if needed; files already there are never replaced). The originals are left alone.
- **In the background:** such a conversion (a rip takes about half an hour) runs in the background. The page hands the request to a hook at the top of the app ([`useBackgroundConversion.ts`](../src/renderer/src/convert/useBackgroundConversion.ts)), so the folder bar stays usable and other folders can be opened and tagged meanwhile; the chosen folder in the main process doesn't change. Once it starts, the panel (or the Convert dialog) goes away, the start panel (“Open a show’s folder…”) shows in its place until the rip ends, and the inbox ([`RipInbox.tsx`](../src/renderer/src/convert/RipInbox.tsx)) opens to show it as its first item, with a progress bar, while the inbox button's ring pulses. Clicking that item opens a dialog ([`RipProgress.tsx`](../src/renderer/src/convert/RipProgress.tsx)) with the progress, the track being read and **Cancel the rip**; **Hide** or Escape puts it away again, and it closes by itself when the rip ends. Only one conversion runs at a time (the main process refuses a second), so while it runs every Rip and Convert button is disabled.
- **When it's done** it stays in the inbox, whose badge counts the finished rips waiting (99+ past 99). Clicking it lists them, newest first: how many tracks were saved, any that failed, and **Open _name_** / **Dismiss**. Escape or a click elsewhere closes the list. So several CDs can be ripped in a row and each opened when it suits. Nothing opens by itself. If any file converted, the folder joins the recent list (the main process only opens folders in it), and **Open** opens it and runs the usual step after converting (tags from a text file, or the search filled in from the name).
- **When SetScribe isn't in front** ([`notify.ts`](../src/main/notify.ts)), the taskbar button flashes and a system notification says the folder is ready to tag, one per finished rip; clicking it brings the window forward and opens the folder. Windows shows them only for an app with an id, so the app sets `com.setscribe.app` (its installer id).
- **Closing the window** while files are being converted asks first. Quitting cancels the conversion and closes once it has stopped, so the half-done file is discarded.
- **Audio CDs:** a folder that can't be written to and holds only WAV, AIFF or `.cda` tracks is treated as an audio CD, and the panel speaks of ripping it (_Rip the CD to FLAC, MP3 or WAV_, _Rip 11 tracks_). WAV is offered only there: the request must save into another folder (`copy`), since the app can't tag WAV and a WAV can't be converted to WAV beside itself. Linux (GVFS) shows the tracks as WAV files and macOS as AIFF, so they convert like any other.
- **Windows `.cda` tracks** ([`cd-reader.ts`](../src/main/audio/cd-reader.ts)) hold no audio, only where the track lies: each is a 44-byte RIFF `CDDA` file with the track number, first sector and length. SetScribe reads those sectors itself through Windows' CD driver: a short PowerShell script (Windows PowerShell 5.1, built in) compiles a few lines of C# that open `\\.\F:` and call `DeviceIoControl` with `IOCTL_CDROM_RAW_READ`, 20 sectors of 2,352 bytes at a time, retrying each up to five times, and write the raw audio to standard output. Nothing is bundled.
  - Each track is read twice and hashed; it's kept only if both reads match, otherwise a third read must match one of them. The audio is saved as a WAV file in a temporary folder and converted like any other, and a FLAC result must decode to the audio read from the disc.
  - It's about 5–6× real time on a typical drive, so with two reads a full CD takes around half an hour. There's no drive offset correction or AccurateRip check.
  - Under WSL the same script runs through `powershell.exe`, with the drive letter taken from the path (`/mnt/f` is `F:`). WSL doesn't mount CD drives by itself: mount it first with `sudo mount -t drvfs F: /mnt/f`.
  - Elsewhere (copied `.cda` files on Linux or macOS) the folder is recognised and the app says it can rip them only on Windows.

## Playing a track

Each file has a ▶ button in the table, and the playing file's row is highlighted. The player bar docked at the bottom of the window has play/pause, a position slider with times, **+30s**, **Next file**, **Stop** and _Play next file automatically_. One file plays at a time.

- **How files reach the player:** the page is sandboxed and can't read files, so the main process serves them through a private URL scheme, `setscribe-audio://folder/<file name>` ([`track-protocol.ts`](../src/main/track-protocol.ts)). It serves only audio files directly in the folder you picked, rejects anything else, including other paths or files, with 404, and supports byte ranges so seeking works. The page's Content Security Policy allows that scheme for media only.
- **Formats:** FLAC, MP3, AAC and AAC in M4A play. Apple Lossless (ALAC) can't be played by Electron's built-in Chromium; the player says so if you try.
- **Writing while playing:** playback stops before tags are written (Windows can't replace a file that's open), and after writing the player fetches files afresh.

## Safety

Every write goes through [`safe-write.ts`](../src/main/audio/safe-write.ts):

1. **Build a temporary copy** next to the original. FLAC is rewritten as a stream; the other formats are copied and then edited.
2. **Check it:**
   - FLAC: the size must equal the new header plus the original audio.
   - MP3, AAC and M4A: every written field must read back exactly as intended.
3. **Swap it in,** with the original's permissions, by renaming it over the original.

Any failure removes the temp file and leaves the original byte-for-byte unchanged. The audio data itself is never decoded or re-encoded.

## Text export

The text export is UTF-8 with a BOM and CRLF line endings, so Mp3tag on Windows reads non-ASCII titles correctly. A `|` inside a field becomes `/`, and line breaks become spaces, so each row always has five columns. A row whose date or album was edited on its own uses that value.

See also [Setlist text files](setlist-text-files.md) and the [project layout](project-layout.md).
