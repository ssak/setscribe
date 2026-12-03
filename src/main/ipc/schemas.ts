// What each IPC channel accepts. Everything arriving from the page is checked
// here, before any handler runs, with messages fit to show the user.

import { z } from 'zod'
import { parseDateQuery } from '../../shared/dates'
import type { Channel } from '../../shared/ipc'
import { TAG_KEYS } from '../../shared/tag-fields'

/** A setlist.fm artist id (a MusicBrainz id). */
const mbid = z
  .string()
  .regex(/^[0-9a-f-]{36}$/i, { error: 'That isn’t a valid setlist.fm artist id.' })

/**
 * A whole number in a range, with one message for anything else.
 *
 * @param min - The smallest allowed.
 * @param max - The largest allowed.
 * @param error - What to tell the user.
 * @returns The schema.
 */
function intInRange(min: number, max: number, error: string): z.ZodNumber {
  return z.number({ error }).int({ error }).min(min, { error }).max(max, { error })
}

const year = intInRange(1000, 9999, 'That isn’t a valid year.')

const month = intInRange(1, 12, 'That isn’t a valid month.')

/** A real date written exactly as yyyy-mm-dd. */
const isoDate = z
  .string()
  .refine((text) => parseDateQuery(text)?.kind === 'day' && /^\d{4}-\d{2}-\d{2}$/.test(text), {
    error: 'Use a real date in yyyy-mm-dd form.'
  })

const byDate = z.object({ date: isoDate }).strict()
const byYear = z.object({ year, month: month.optional() }).strict()

/** `{ date }` or `{ year, month? }`; picks the shape first so errors are specific. */
const showQuery = z.unknown().transform((value, ctx) => {
  const schema = value && typeof value === 'object' && 'date' in value ? byDate : byYear
  const parsed = schema.safeParse(value)
  if (parsed.success) return parsed.data
  for (const issue of parsed.error.issues) {
    ctx.addIssue({ code: 'custom', message: issue.message, path: issue.path })
  }
  return z.NEVER
})

/** etree's artist id: digits. */
const etreeArtist = z
  .string()
  .regex(/^\d{1,9}$/, { error: 'That isn’t a valid etreedb.org artist id.' })

/** A listed etree show's id: "etree-<performance id>". */
const etreeShow = z
  .string()
  .regex(/^etree-\d{1,9}$/, { error: 'That isn’t a valid etreedb.org show id.' })

/** An etreedb.org source (recording) id. */
const shnid = z.number().int().min(1).max(999_999_999)

/** setlist.fm's setlist id: letters and digits. */
const setlistId = z
  .string()
  .regex(/^[0-9a-z]+$/i, { error: 'That isn’t a valid setlist.fm setlist id.' })

/** One track of an album (see the Track type). */
const track = z.object({
  title: z.string(),
  track: z.number().int().min(1),
  disc: z.number().int().min(1),
  /** The track's own values, where they differ from the album's. */
  fields: z
    .object({
      ALBUM: z.string(),
      ARTIST: z.string(),
      ALBUMARTIST: z.string(),
      DATE: z.string(),
      GENRE: z.string()
    })
    .partial()
    .optional()
})

/** An album to export as Mp3tag rows. */
const album = z.object({
  albumTitle: z
    .string()
    .refine((title) => title.trim() !== '', { error: 'An album title is required.' }),
  artist: z.string(),
  albumArtist: z.string(),
  date: z.string(),
  tracks: z.array(track).min(1, { error: 'There are no songs to export.' })
})

/** One file's tags to write: at least one, and only fields the app writes. */
const fileTags = z
  .object({
    file: z.string().min(1),
    tags: z.record(z.string(), z.string())
  })
  .superRefine((fileRequest, ctx) => {
    const keys = Object.keys(fileRequest.tags)
    if (keys.length === 0) {
      ctx.addIssue({ code: 'custom', message: `No fields are selected for "${fileRequest.file}".` })
    }
    const unknownKey = keys.find((key) => !TAG_KEYS.has(key))
    if (unknownKey) {
      ctx.addIssue({ code: 'custom', message: `"${unknownKey}" isn’t a field this app writes.` })
    }
  })

/** See AudioWriteRequest. */
const writeRequest = z.object({
  folder: z.string().min(1),
  files: z.array(fileTags).min(1, { error: 'Nothing is selected to write.' })
})

/** See AudioRenameRequest. */
const renameRequest = z.object({
  folder: z.string().min(1),
  files: z
    .array(z.object({ from: z.string().min(1).max(255), to: z.string().min(1).max(255) }))
    .min(1, { error: 'There are no files to rename.' })
})

/** See ConvertRequest. */
const convertRequest = z.object({
  folder: z.string().min(1),
  files: z.array(z.string().min(1).max(255)).min(1, { error: 'There are no files to convert.' }),
  output: z.discriminatedUnion('format', [
    z.object({ format: z.literal('flac'), level: z.number().int().min(0).max(8) }),
    z.object({ format: z.literal('mp3'), quality: z.enum(['v0', 'v2', '320', '256', '192']) }),
    z.object({ format: z.literal('wav') })
  ]),
  originals: z.discriminatedUnion('mode', [
    z.object({ mode: z.literal('keep') }),
    z.object({ mode: z.literal('subfolder'), name: z.string().min(1).max(255) }),
    z.object({ mode: z.literal('trash') }),
    z.object({ mode: z.literal('copy'), name: z.string().min(1).max(255) })
  ])
})

/** A setlist.fm API key as typed or pasted: surrounding spaces are dropped. */
const apiKey = z
  .string()
  .trim()
  .min(1, { error: 'Enter your setlist.fm API key.' })
  .max(100, { error: 'That’s too long to be a setlist.fm API key.' })
  .regex(/^\S+$/, { error: 'A setlist.fm API key has no spaces in it.' })

/** Each channel's arguments, as a tuple. */
export const CHANNEL_ARGS: { [C in Channel]: z.ZodType } = {
  'setlist:find-artists': z.tuple([z.string().max(200), z.number().int().min(1).optional()]),
  'setlist:year-range': z.tuple([mbid]),
  'setlist:count-year': z.tuple([mbid, year]),
  'setlist:shows': z.tuple([mbid, showQuery]),
  'setlist:open': z.tuple([setlistId, z.string().max(200)]),
  'setlist:save-text': z.tuple([album]),
  'etree:find-artists': z.tuple([z.string().trim().min(1).max(200)]),
  'etree:year-range': z.tuple([etreeArtist]),
  'etree:count-year': z.tuple([etreeArtist, year]),
  'etree:shows': z.tuple([etreeArtist, showQuery]),
  'etree:open': z.tuple([etreeShow, z.string().max(200), shnid.optional()]),
  'etree:open-source': z.tuple([shnid, z.string().max(200)]),
  'audio:pick-folder': z.tuple([]),
  'audio:recent-folders': z.tuple([]),
  'audio:open-recent': z.tuple([z.string().min(1).max(4096)]),
  'audio:rescan': z.tuple([]),
  'audio:pick-setlist': z.tuple([z.string().min(1).max(255).nullable()]),
  'audio:write': z.tuple([writeRequest]),
  'audio:rename': z.tuple([renameRequest]),
  'audio:convert': z.tuple([convertRequest]),
  'audio:cancel-convert': z.tuple([]),
  'audio:output-folder': z.tuple([]),
  'audio:pick-output-folder': z.tuple([]),
  'key:status': z.tuple([]),
  'key:save': z.tuple([apiKey]),
  'key:remove': z.tuple([])
}
