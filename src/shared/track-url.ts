// URLs the page uses to play audio files from the picked folder. The main
// process serves them (see main/track-protocol.ts); the sandboxed page can't
// read files itself.

/** The private URL scheme for audio files in the picked folder. */
export const TRACK_SCHEME = 'setscribe-audio'

/**
 * Builds the URL that plays a file from the picked folder.
 *
 * @param fileName - The file's name in the folder (no path).
 * @param version - Bumped after tags are written, so the player fetches the file again.
 * @returns e.g. "setscribe-audio://folder/01%20Loser.flac?v=0".
 */
export function trackUrl(fileName: string, version = 0): string {
  return `${TRACK_SCHEME}://folder/${encodeURIComponent(fileName)}?v=${version}`
}

/**
 * Reads the file name back out of a track URL.
 *
 * @param url - A URL made by {@link trackUrl}.
 * @returns The file name, or null if the URL isn't a track URL or names something other than a plain file name.
 */
export function fileNameFromTrackUrl(url: string): string | null {
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    return null
  }
  if (parsed.protocol !== `${TRACK_SCHEME}:` || parsed.hostname !== 'folder') return null
  let name: string
  try {
    name = decodeURIComponent(parsed.pathname.slice(1))
  } catch {
    return null
  }
  if (!name || name === '.' || name === '..' || /[/\\\0]/.test(name)) return null
  return name
}
