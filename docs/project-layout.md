# Project layout

```
src/
  main/                      Electron main process (Node)
    index.ts                 window creation (sandboxed), services, DevTools in dev
    ipc/
      index.ts               wires each IPC channel to a service
      handle.ts              runs a handler: check arguments, return { ok, value | message }
      schemas.ts             what each channel accepts (zod)
    setlistfm/
      index.ts               SetlistService: the lookups the app makes
      client.ts              SetlistClient: API key, timeout, retries, plain-language errors
      pacing.ts              Pacer: ~2 requests/second, user requests first
      cache.ts               SetlistCache: everything fetched, for the session
      artists.ts             band search
      shows.ts               year range, year counts, show lists, opening a show
      convert.ts             setlist.fm data → tracks, show details, summaries
      api-types.ts           setlist.fm response shapes
    etree/
      index.ts               EtreeService: band search, year range and counts, show lists, opening a show
                             or one recording (by shnid)
      client.ts              EtreeClient: GraphQL POST to graphql.etreedb.org, timeout, plain-language errors
      convert.ts             etree data → dates, set-list tracks, show details, summaries
    http.ts                  web requests for etree and setlist.fm: timeout, plain-language errors
    audio-folder.ts          AudioFolderSession: the picked folder's dialogs; writes, renames and conversions in it
    folder-scan.ts           reading a folder: audio files and their tags, text files, files to convert, CDs
    folder-convert.ts        converting a folder's files: checksums, CD tracks, the originals afterwards
    requested-files.ts       checks that a request names only files in the folder, each once
    recent-folders.ts        remembers recently opened folders (user-data JSON)
    output-folder.ts         remembers where files converted from a CD are saved (user-data JSON)
    notify.ts                system notification and taskbar flash when a rip finishes
    setlist-files.ts         reads a folder's text files and keeps those with a setlist
    checksums.ts             .md5 and .st5 checksum files, checked before converting
    api-key.ts               the API key: environment, else saved (encrypted) in user data
    text-export.ts           save the Mp3tag text file
    track-protocol.ts        serves the picked folder's audio files to the player (setscribe-audio://)
    audio/
      index.ts               public API: listAudioFiles, detectFormat, readAudioTags, writeAudioTags
      types.ts               TagHandler interface every format implements
      detect.ts              folder listing and content-based format detection
      flac.ts                FLAC Vorbis comments
      convert.ts             SHN, APE, WavPack, WAV, AIFF → FLAC or MP3 (a CD also → WAV) with the bundled ffmpeg
      cd-reader.ts           audio CD tracks (.cda) on Windows/WSL: sectors read via PowerShell, read twice, WAV
      id3.ts                 MP3 and AAC (ID3v2)
      mp4.ts                 M4A/MP4 (AAC, ALAC) and the udta/chunk-offset fix
      taglib.ts              shared node-taglib-sharp plumbing (write to copy, verify)
      safe-write.ts          temp-file-then-rename replacement
      bytes.ts               big-endian integer helpers
    test-utils/              fixtures (FLAC, MP3, AAC, MP4, ID3, SHN, WAV, setlist.fm) and temp folders
  preload/                   window.api bridge: typed calls through the IPC contract
  renderer/src/              React UI (each component's styles in its .module.css)
    App.tsx                  layout: header with the folder, the tags (or a start panel), player
    album.ts                 the editable album: shared and per-track values, problems
    sources.ts               tags from a folder's own files or a setlist text file
    editor/                  the open folder's tags
      TagEditor.tsx          source, shared values, table, write bar
      SourceBar.tsx          Tag Source: setlist.fm or a text file; LineUpBar (line up by titles)
      SharedFields.tsx       values every file shares, applied to all rows
      LineUpTable.tsx        files beside the tags to write; useTrackDrag reorders tracks
      ColumnsMenu.tsx        which fields show, and their order (columns.ts)
      FileSummary.tsx        a file with its ▶ (FileDetails: format, tags, notes)
      PairingNotes.tsx       the track-count warning (CountMismatchPrompt asks before writing)
      ProblemsNote.tsx       what to fix before writing
      pairing.ts             pure pairing and write summary
      lineup.ts              line up by titles (useLineUp applies and undoes it)
      track-list.ts          inserting, duplicating and moving tracks
      ReviewDialog.tsx       Review & write: TriStateCheckbox ticks (useFieldSelection),
                             RenameOptions (renaming.ts), TextExport, WriteBar
      TextExport.tsx         Mp3tag rows: preview, copy, save
      useTagWriter.ts        what will be written, and the write
    folder/                  FolderBar (choose, recent, reload) and useAudioFolder
      useFolderFlow.ts       opening a folder, a finished rip or a text file; fills in the search
    player/                  PlayerBar and useTrackPlayer
    convert/                 ConvertPanel (output, quality, where the originals go), useConverter
      convert-options.ts  the conversion choices: labels, defaults, how they become a request
      useBackgroundConversion.ts  rips run in the background: the running one and a notice per finished one
      RipInbox.tsx           the header's inbox: the running rip, a badge counting finished ones, their list with Open
      RipProgress.tsx        the running rip's progress in a dialog, with Cancel and Hide
    finder/                  the show search (etree, setlist.fm or both)
      catalog.ts             routes each band and show to etree or setlist.fm
      FinderDialog.tsx       the search in a dialog that keeps its state while closed
      ShowFinder.tsx         search form and options, exact recording, band picker, browsing
      useShowSearch.ts       runs the search: sources, fallback, exact recording, opening a show
                             (state in finder-state.ts)
      YearBrowser.tsx        years with show counts, expandable
      ShowList.tsx           shows in date order with Open buttons
      TitlePrompt.tsx        album-title dialog
      useOpenShow.ts         the open show (or the files' own tags), its edits, the title prompt
    ThemeSwitch.tsx          light/dark toggle (theme.ts remembers the choice)
    useApiKeyPrompt.ts       asks for the setlist.fm key when a search needs it
    ApiKeyPrompt.tsx         asks for the API key, checks it with setlist.fm and saves it
    HelpDialog.tsx           the help (? button, F1); HelpTip opens it at a section (help.ts, with useHelpDialog)
    Modal.tsx                dialog used by the title prompt, the count warning and the review
    icons.tsx                SVG icons
    stored.ts                values remembered in localStorage
    index.css                shared styles: theme, layout, form controls, utility classes
  shared/                    pure logic and types used by both sides
    types.ts                 shared types
    ipc.ts                   the IPC contract: channels, arguments, results
    track-url.ts             the player's setscribe-audio:// URLs
    dates.ts                 the date box, setlist.fm dates, dates from folder names and text files
    album-title.ts           "yyyy-mm-dd Venue - City, State" rules
    mp3tag.ts                Mp3tag rows
    file-names.ts            renaming files from a pattern; names safe on every system
    audio-match.ts           track numbers from tags and names; title similarity and alignment
    folder-hints.ts          band, date and shnid to search for, from a folder's name, tags and text files
    setlist-text.ts          reading a setlist text file: tracks, date, venue, place
    tag-fields.ts            the fields written, comparison helpers
    text.ts                  plural helpers
    errors.ts                a message fit to show from anything thrown
    defaults.ts              the built-in band (Grateful Dead, known without a lookup)
packaging/                   producing the installable app and the Docker image
  icon.svg                   the app icon: the header's level meter on the dark background
  icon.png                   1024 px render of it, from which electron-builder makes each platform's icon
  docker/
    Dockerfile               test → build → dist / runtime images (see Docker in the README)
    Dockerfile.dockerignore  what's kept out of the build context
    entrypoint.sh            starts the app inside the container
site/                        the project page on GitHub Pages (index.html; deployed by .github/workflows/pages.yml)
docs/                        how it works, setlist text files, shared components, this layout, troubleshooting
scripts/                     docker-build.sh, docker-run.sh, install-docker-wsl.sh,
                             windows-dist.sh (builds the Windows installer from WSL),
                             set-api-key.sh / .ps1 / .cmd (ask for the key and set it),
                             make-icon.mjs (npm run icon: renders icon.svg to icon.png with Electron),
                             build-info.mjs (the version and commit shown in help, set at build time),
                             download-stats.mjs (daily download totals per release, run by
                             .github/workflows/download-stats.yml onto the download-stats branch)
```
