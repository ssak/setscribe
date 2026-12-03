// Reading a folder: its audio files with their tags and numbers, its setlist
// text files, the files that must be converted first, and whether it's a CD.

import { randomBytes } from 'node:crypto'
import { readdir, rm, writeFile } from 'node:fs/promises'
import { extname, join } from 'node:path'
import { parseNumbersFromName, parseTrackTags } from '../shared/audio-match'
import { cleanError } from '../shared/errors'
import type { AudioFileInfo, AudioFolder, AudioProbe, ConvertibleFile } from '../shared/types'
import { detectFormat, listAudioFiles, readAudioTags } from './audio'
import { listConvertibleFiles, probeAudio } from './audio/convert'
import { readSetlistFiles } from './setlist-files'

/**
 * Checks whether files can be created in a folder, by creating and removing
 * an empty hidden one. (Asking the system for write permission isn't reliable
 * for CDs on Windows or under WSL.)
 *
 * @param folder - The folder.
 * @returns False if the folder can't be written to, e.g. a CD.
 */
export async function isWritable(folder: string): Promise<boolean> {
  const probe = join(folder, `.setscribe-write-test-${randomBytes(4).toString('hex')}`)
  try {
    await writeFile(probe, '', { flag: 'wx' })
  } catch {
    return false
  }
  await rm(probe, { force: true })
  return true
}

/**
 * Checks whether a folder is an audio CD as Windows shows it: "Track01.cda"
 * placeholders, which hold no audio.
 *
 * @param folder - The folder.
 * @returns True if it holds .cda files.
 */
async function hasCdaFiles(folder: string): Promise<boolean> {
  const entries = await readdir(folder)
  return entries.some((name) => extname(name).toLowerCase() === '.cda')
}

/** What every audio CD track holds. */
const CD_AUDIO: AudioProbe = { sampleRate: 44100, channels: 2, bits: 16 }

/**
 * Checks whether a folder that can't be written to holds an audio CD's
 * tracks, as Linux (WAV) and macOS (AIFF) show them.
 *
 * @param files - Its convertible files.
 * @returns True if they're all WAV, AIFF or .cda tracks.
 */
function looksLikeAudioCd(files: ConvertibleFile[]): boolean {
  return files.every(
    (file) => file.format === 'wav' || file.format === 'aiff' || file.format === 'cda'
  )
}

/**
 * Says what a folder's first convertible file holds: CD audio for a .cda
 * track, otherwise what ffmpeg reports.
 *
 * @param folder - The folder.
 * @param file - The file.
 * @returns What it holds, or null if that isn't known.
 */
async function describeFirst(folder: string, file: ConvertibleFile): Promise<AudioProbe | null> {
  return file.format === 'cda' ? CD_AUDIO : probeAudio(join(folder, file.name))
}

/**
 * Reads a folder. For every audio file: its format (from content, else
 * extension), codec, existing tags, and track/disc number (from tags, decoding
 * disc×100+track, else from the file name); a file that can't be read is
 * listed with an error instead. Also reads its setlist text files, lists the
 * files to convert (with what the first holds), and tells whether the folder
 * is read-only or an audio CD.
 *
 * @param folder - Absolute path of the folder.
 * @param audioCds - True if audio CD tracks (.cda) can be read here.
 * @returns The folder and its files in natural order.
 * @throws If the folder can't be listed.
 */
export async function scanFolder(folder: string, audioCds = false): Promise<AudioFolder> {
  const names = await listAudioFiles(folder)
  const files = await Promise.all(
    names.map(async (name): Promise<AudioFileInfo> => {
      const fromName = parseNumbersFromName(name)
      /**
       * Describes the file using only what its name says.
       *
       * @returns The file name, plus track and disc numbers when the name has them.
       */
      const byName = (): AudioFileInfo =>
        fromName.track !== undefined
          ? {
              name,
              trackNumber: fromName.track,
              discNumber: fromName.disc,
              numberSource: 'filename'
            }
          : { name }
      try {
        const { format, note } = await detectFormat(join(folder, name))
        const { tags, codec } = await readAudioTags(join(folder, name), format)
        const fromContent = {
          format,
          codec,
          ...(note ? { note } : {}),
          title: tags.TITLE?.[0],
          tags
        }
        const fromTags = parseTrackTags(tags.TRACKNUMBER?.[0], tags.DISCNUMBER?.[0])
        if (fromTags.track === undefined) return { ...byName(), ...fromContent }
        return {
          name,
          trackNumber: fromTags.track,
          discNumber: fromTags.disc,
          numberSource: 'tag',
          ...fromContent
        }
      } catch (err) {
        return { ...byName(), error: cleanError(err) }
      }
    })
  )
  const convertible = await listConvertibleFiles(folder, audioCds)
  const readOnly = convertible.length > 0 && !(await isWritable(folder))
  // .cda files aren't listed as convertible where CDs can't be read, so look for them too.
  const audioCd =
    (readOnly && looksLikeAudioCd(convertible)) ||
    (files.length === 0 && (await hasCdaFiles(folder)))

  const scanned: AudioFolder = { folder, files, setlists: await readSetlistFiles(folder) }
  if (convertible.length > 0) {
    const about = await describeFirst(folder, convertible[0])
    scanned.convertible = {
      files: convertible,
      ...(about ? { about } : {}),
      ...(readOnly ? { readOnly: true } : {})
    }
  }
  if (audioCd) scanned.audioCd = true
  return scanned
}
