// The IPC contract between the page (via the preload bridge) and the main
// process: every channel's arguments and result, in one place, so both sides
// are checked against it.

import type {
  Album,
  ApiKeyStatus,
  ArtistSearch,
  AudioFolder,
  AudioRenameRequest,
  AudioRenameResult,
  AudioWriteRequest,
  AudioWriteResult,
  ConvertRequest,
  ConvertOutcome,
  LookupResult,
  SetlistFile,
  ShowQuery,
  ShowSummary,
  YearRange
} from './types'

/** Request/response channels: name → (arguments) => result. */
export interface IpcChannels {
  'setlist:find-artists': (name: string, page?: number) => ArtistSearch
  'setlist:year-range': (mbid: string) => YearRange | null
  'setlist:count-year': (mbid: string, year: number) => number
  'setlist:shows': (mbid: string, query: ShowQuery) => ShowSummary[]
  'setlist:open': (id: string, artist: string) => LookupResult
  'setlist:save-text': (album: Album) => string | null
  'etree:find-artists': (name: string) => ArtistSearch
  'etree:year-range': (id: string) => YearRange | null
  'etree:count-year': (id: string, year: number) => number
  'etree:shows': (id: string, query: ShowQuery) => ShowSummary[]
  'etree:open': (id: string, artist: string, shnid?: number) => LookupResult
  'etree:open-source': (shnid: number, artist: string) => LookupResult
  'audio:pick-folder': () => AudioFolder | null
  'audio:recent-folders': () => string[]
  'audio:open-recent': (folder: string) => AudioFolder
  'audio:rescan': () => AudioFolder | null
  'audio:pick-setlist': (suggested: string | null) => SetlistFile | null
  'audio:write': (request: AudioWriteRequest) => AudioWriteResult[]
  'audio:rename': (request: AudioRenameRequest) => AudioRenameResult[]
  'audio:convert': (request: ConvertRequest) => ConvertOutcome
  'audio:cancel-convert': () => void
  'audio:output-folder': () => string | null
  'audio:pick-output-folder': () => string | null
  'key:status': () => ApiKeyStatus
  'key:save': (key: string) => ApiKeyStatus
  'key:remove': () => ApiKeyStatus
}

/** A request/response channel's name. */
export type Channel = keyof IpcChannels
/** The arguments a channel takes. */
export type ChannelArgs<C extends Channel> = Parameters<IpcChannels[C]>
/** What a channel returns. */
export type ChannelResult<C extends Channel> = ReturnType<IpcChannels[C]>

/**
 * What every handler sends back. Failures carry a message fit to show the
 * user, instead of Electron's wrapped "Error invoking remote method…" text.
 */
export type IpcResult<T> = { ok: true; value: T } | { ok: false; message: string }

/** Event channel the main process uses to report progress while writing tags. */
export const WRITE_PROGRESS = 'audio:progress'

/** How far writing tags has got. */
export interface WriteProgress {
  /** Files written so far. */
  done: number
  total: number
}

/** Event channel the main process uses to report progress while converting files. */
export const CONVERT_PROGRESS = 'audio:convert-progress'

/** How far a conversion has got. */
export interface ConvertProgress {
  /** Files finished. */
  done: number
  total: number
  /** The file being converted now (absent once all are done). */
  file?: string
}

/**
 * Event channel the main process uses to ask the page to open a folder that
 * files were saved in (the system notification for a finished rip was clicked).
 * The payload is the folder's path.
 */
export const CONVERTED_OPEN = 'audio:open-converted'

/** Event channel the main process uses to ask the page for an API key (see KeyNeededReason). */
export const KEY_NEEDED = 'key:needed'
