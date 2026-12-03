// Types shared by the main process and the renderer.

/** Where shows are looked up: setlist.fm, or etreedb.org (which needs no API key). */
export type ShowSource = 'setlistfm' | 'etree'

/** A band as setlist.fm or etree knows it. */
export interface ArtistMatch {
  /** The band's id on its source: setlist.fm's MusicBrainz id, or etree's artist id. */
  mbid: string
  name: string
  /** Where the band was found (absent: setlist.fm). */
  source?: ShowSource
  /** setlist.fm's note telling same-named bands apart, e.g. "UK punk band". */
  disambiguation?: string
}

/** The bands found for a typed name. */
export interface ArtistSearch {
  /** Set when exactly one band's name matches what was typed. */
  exact?: ArtistMatch
  /** Other bands that might be meant: exact name matches, then setlist.fm's best matches. */
  candidates: ArtistMatch[]
  /** Set when setlist.fm has more matches; pass it back to get them. */
  nextPage?: number
}

/** What the date box can hold: nothing, a year, a year and month, or a full date. */
export type DateQuery =
  | { kind: 'any' }
  | { kind: 'year'; year: number }
  | { kind: 'month'; year: number; month: number }
  | { kind: 'day'; date: string }

/** Which shows to list for a band. */
export type ShowQuery = { year: number; month?: number } | { date: string }

/** The first and last years a band has shows. */
export interface YearRange {
  first: number
  last: number
}

/** One song (or other file) of the album, as it will be tagged. */
export interface Track {
  title: string
  /** 1-based position in the album. */
  track: number
  disc: number
  /**
   * Set for a file that isn't a song on the setlist (tuning, crowd, banter).
   * It's still numbered and tagged like any track, so it plays in order.
   */
  notSong?: boolean
  /**
   * Values this track has instead of the album's (e.g. a guest artist, or a
   * file whose album tag differs from the rest). Missing keys use the album's.
   */
  fields?: Partial<Record<SharedKey, string>>
}

/** Fields that usually hold the same value in every file of a show. */
export type SharedKey = 'ALBUM' | 'ARTIST' | 'ALBUMARTIST' | 'DATE' | 'GENRE'

/** The show details the album title is built from. */
export interface ShowInfo {
  artist: string
  /** yyyy-mm-dd; just yyyy if only the year could be read; setlist.fm's raw value as a last resort. */
  date: string
  venue: string
  city: string
  state?: string
  country?: string
}

/** One show in a list, enough to choose it: its details plus id, tour and song count. */
export interface ShowSummary extends ShowInfo {
  /** setlist.fm's setlist id, or "etree-<performance id>". */
  id: string
  /** Where the show was found (absent: setlist.fm). */
  source?: ShowSource
  tour?: string
  songCount: number
}

/** An opened show: its details, its tracks and the album title they suggest. */
export interface LookupResult {
  show: ShowInfo
  tracks: Track[]
  /** Best-effort "yyyy-mm-dd Venue - City, State". */
  suggestedTitle: string
  /** Why the suggested title doesn't fit the format. Empty means it fits and can be used as-is. */
  titleIssues: string[]
  /** The album artist, when it isn't the artist (from the files' tags). */
  albumArtist?: string
  /** The genre, when known (from the files' tags). */
  genre?: string
  /**
   * The folder's name, when the "show" was built from its files' own tags
   * rather than found online (see lookupFromFiles).
   */
  fromFolder?: string
  /** The text file the setlist was read from, when it came from one (see lookupFromText). */
  fromText?: string
  /** etree's performance id, when the show came from etreedb.org. */
  fromEtree?: number
  /** etree's source id (shnid), when the tracks came from that recording's info file. */
  fromShnid?: number
}

/**
 * The album as the user has confirmed/edited it. Both export paths use this,
 * not the raw lookup, so edits to the title, artist, date or tracks apply.
 */
export interface Album {
  albumTitle: string
  artist: string
  /** Usually the same as `artist`. */
  albumArtist: string
  /** yyyy-mm-dd, or as much of it as is known (e.g. yyyy). */
  date: string
  /** Empty (or missing) when not set. */
  genre?: string
  /** In order; `track` is the 1-based position. */
  tracks: Track[]
}

/** An opened folder: the files it holds, as the page needs them. */
export interface AudioFolder {
  /** The folder's full path. */
  folder: string
  /** Audio files SetScribe can tag (FLAC, MP3, AAC, M4A/MP4), in natural sort order ("2.flac" before "10.flac"). */
  files: AudioFileInfo[]
  /** Text files in the folder that list a setlist (e.g. a taper's info file). */
  setlists?: SetlistFile[]
  /** Files SetScribe can't tag but can convert (SHN, APE…), with what the first one holds. */
  convertible?: {
    files: ConvertibleFile[]
    about?: AudioProbe
    /** Set where there's no real trash (WSL): the "trash" option deletes originals for good. */
    deletePermanently?: boolean
    /** Set when the folder can't be written to (a CD): the files are saved in another folder. */
    readOnly?: boolean
  }
  /**
   * Set when the folder is an audio CD: Windows' .cda tracks, or a CD's WAV or
   * AIFF tracks (Linux, macOS). Without `convertible`, it can't be read here.
   */
  audioCd?: boolean
}

/** Lossless formats that can be converted to FLAC or MP3; "cda" is an audio CD track on Windows. */
export type ConvertibleFormat = 'shn' | 'ape' | 'wavpack' | 'wav' | 'aiff' | 'cda'

/** A file in the folder that can be converted. */
export interface ConvertibleFile {
  name: string
  format: ConvertibleFormat
}

/** What an audio file holds, as ffmpeg reports it. */
export interface AudioProbe {
  sampleRate: number
  channels: number
  /** Bits per sample, when the format has a fixed size (16, 24…). */
  bits?: number
}

/** MP3 quality: VBR presets or a constant bitrate. */
export type Mp3Quality = 'v0' | 'v2' | '320' | '256' | '192'

/** FLAC, MP3, or (only when ripping a CD into another folder) uncompressed WAV. */
export type ConvertOutput =
  { format: 'flac'; level: number } | { format: 'mp3'; quality: Mp3Quality } | { format: 'wav' }

/**
 * Where the original files go once converted: left in place, a subfolder, or
 * the trash. With "copy" (for a folder that can't be written to, such as a
 * CD) they're left alone and the new files go to a folder of that name in the
 * remembered output folder.
 */
export type ConvertOriginals =
  | { mode: 'keep' }
  | { mode: 'subfolder'; name: string }
  | { mode: 'trash' }
  | { mode: 'copy'; name: string }

/** Which files to convert, to what, and what happens to the originals. */
export interface ConvertRequest {
  folder: string
  /** Convertible files in the folder, by name. */
  files: string[]
  output: ConvertOutput
  originals: ConvertOriginals
}

/** How converting one file went. */
export interface ConvertResult {
  /** The original file's name. */
  file: string
  ok: boolean
  /** The new file's name. */
  output?: string
  error?: string
  /** What a checksum file in the folder said about the original (none: not listed). */
  checksum?: 'ok' | 'none'
  /** Set when the original was moved into the subfolder. */
  moved?: boolean
  /** Set when the original was moved to the trash (Recycle Bin), or deleted where there's none. */
  trashed?: boolean
  /** Why the original couldn't be moved to the trash (or deleted), so was left in place. */
  notTrashed?: string
}

/** What a conversion did: each file's result, and where the new files went when not beside the originals. */
export interface ConvertOutcome {
  results: ConvertResult[]
  /** The folder the new files were saved in ("copy", e.g. from a CD), when any converted. */
  savedIn?: string
}

/** One track listed in the text, in the order it's listed. */
export interface TextTrack {
  title: string
  /** The disc and track the line names (from "d1t02", "s2t03" or "102"), if it does. */
  disc?: number
  track?: number
}

/** What a text file says about the show. */
export interface TextSetlist {
  tracks: TextTrack[]
  artist?: string
  /** yyyy-mm-dd. */
  date?: string
  venue?: string
  city?: string
  /** Usually a two-letter state; a country or a spelled-out state for some shows. */
  state?: string
}

/** A text file in the folder and the setlist read from it. */
export interface SetlistFile {
  /** The file's name. */
  name: string
  setlist: TextSetlist
}

/** Exactly which tags to write into which files. An empty value removes that tag. */
export interface AudioWriteRequest {
  folder: string
  files: { file: string; tags: Record<string, string> }[]
}

/** How writing one file's tags went. */
export interface AudioWriteResult {
  file: string
  ok: boolean
  error?: string
}

/** Files in the chosen folder to rename: each one's current and new name. */
export interface AudioRenameRequest {
  folder: string
  files: { from: string; to: string }[]
}

/** How renaming one file went. */
export interface AudioRenameResult {
  from: string
  to: string
  ok: boolean
  error?: string
}

// ---------------------------------------------------------------------------
// Audio files
// ---------------------------------------------------------------------------

/** Where a file's track number was read from. */
export type NumberSource = 'tag' | 'filename'

/** How tags are stored: Vorbis comments (FLAC), ID3v2 (MP3, AAC) or MP4 atoms (AAC/ALAC in M4A). */
export type AudioFormat = 'flac' | 'mp3' | 'aac' | 'mp4'

/** One audio file in the folder and what was read from it. */
export interface AudioFileInfo {
  name: string
  /** Detected from the content, or the extension when the content doesn't say. */
  format?: AudioFormat
  /** e.g. "FLAC", "MP3", "AAC", "ALAC (M4A)". */
  codec?: string
  /** e.g. when the extension doesn't match the content. */
  note?: string
  /** Existing TITLE tag. */
  title?: string
  /** Track number from the TRACKNUMBER tag, or failing that the file name. */
  trackNumber?: number
  /** Disc number, read from the same place as the track number (tags, else the file name). */
  discNumber?: number
  /** Where the track number was read from. */
  numberSource?: NumberSource
  /** Every existing tag, by Vorbis-style key (TITLE, ARTIST…), for display and comparison. */
  tags?: ExistingTags
  /** Set when the file couldn't be read. */
  error?: string
}

/** A file's existing tags by Vorbis-style key (TITLE, ARTIST…): upper-cased key → values (a key may repeat). */
export type ExistingTags = Record<string, string[]>

/** Where the setlist.fm API key in use comes from. */
export interface ApiKeyStatus {
  /** The SETLISTFM_API_KEY environment variable, a key saved in the app, or none. */
  source: 'environment' | 'saved' | null
  /** Whether a saved key is encrypted with the system's protection (false when none is saved). */
  encrypted: boolean
}

/** Why the page should ask for an API key: there's none, or setlist.fm rejected the saved one. */
export type KeyNeededReason = 'missing' | 'rejected'
