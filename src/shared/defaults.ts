// Defaults shared by the main process and the page.

/** The band searched for when none is typed; it's recognised without asking setlist.fm. */
export const DEFAULT_BAND = {
  name: 'Grateful Dead',
  /** Its MusicBrainz id, which setlist.fm uses to identify artists. */
  mbid: '6faa7ca7-0d99-4a5e-bfa6-1fd5037520c6'
} as const
