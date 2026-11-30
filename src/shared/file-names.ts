// Renaming audio files from a pattern such as "<track number> <artist> <track name>".
// Each <field> is replaced by that file's new tag value; the angle brackets
// never reach the file name. Characters that file systems refuse are dropped or
// replaced, so a name is safe on Windows, macOS and Linux alike.

import type { TagKey } from './tag-fields'

/** The fields a pattern can use, by the name written between < and >. */
export const NAME_FIELDS: readonly { name: string; key: TagKey }[] = [
  { name: 'track number', key: 'TRACKNUMBER' },
  { name: 'track name', key: 'TITLE' },
  { name: 'artist', key: 'ARTIST' },
  { name: 'disc', key: 'DISCNUMBER' },
  { name: 'album', key: 'ALBUM' },
  { name: 'date', key: 'DATE' }
]

export const DEFAULT_NAME_PATTERN = '<track number> <artist> <track name>'

/** Literal text, or the field whose value goes in its place. */
export type PatternPart = string | { key: TagKey }

/** A checked pattern: its parts, or why it can't be used. */
export type ParsedPattern = { ok: true; parts: PatternPart[] } | { ok: false; message: string }

/** Longest name kept before the extension (file systems allow 255 bytes in all). */
const MAX_BASE = 180

/** Names Windows reserves for devices, with or without an extension. */
const RESERVED = /^(con|prn|aux|nul|com\d|lpt\d)$/i

/**
 * Splits a pattern into text and fields. Field names ignore case and extra spaces.
 *
 * @param pattern - e.g. "<track number> <artist> <track name>".
 * @returns The parts, or a message saying what's wrong.
 */
export function parsePattern(pattern: string): ParsedPattern {
  const parts: PatternPart[] = []
  const known = NAME_FIELDS.map((f) => `<${f.name}>`).join(', ')
  let at = 0
  for (const m of pattern.matchAll(/<([^<>]*)>/g)) {
    if (m.index > at) parts.push(pattern.slice(at, m.index))
    const name = m[1].trim().replace(/\s+/g, ' ').toLowerCase()
    const field = NAME_FIELDS.find((f) => f.name === name)
    if (!field) return { ok: false, message: `“${m[0]}” isn’t a field. Use ${known}.` }
    parts.push({ key: field.key })
    at = m.index + m[0].length
  }
  if (at < pattern.length) parts.push(pattern.slice(at))
  if (parts.some((p) => typeof p === 'string' && /[<>]/.test(p))) {
    return { ok: false, message: 'Write each field between < and >, e.g. <artist>.' }
  }
  if (!parts.some((p) => typeof p !== 'string')) {
    return { ok: false, message: `Include at least one field: ${known}.` }
  }
  return { ok: true, parts }
}

/**
 * Makes text safe to use in a file name: ":" and slashes become " -" and "-",
 * double quotes become single, other characters that file systems refuse are
 * dropped, spaces are collapsed, and trailing dots and spaces are trimmed.
 *
 * @param text - Any text.
 * @returns The text, safe for a file name (may be empty).
 */
export function safeName(text: string): string {
  return (
    text
      .replace(/\s/g, ' ')
      // eslint-disable-next-line no-control-regex
      .replace(/[\u0000-\u001f\u007f]/g, '')
      .replace(/\s*:\s*/g, ' - ')
      .replace(/[/\\]/g, '-')
      .replace(/"/g, "'")
      .replace(/[<>|?*]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .replace(/[. ]+$/, '')
  )
}

/**
 * Works out a file's new name from a pattern and its new tags. The track
 * number is padded to two digits ("01") so files sort in order; the file
 * keeps its extension.
 *
 * @param parts - A parsed pattern.
 * @param tags - The file's new tag values.
 * @param current - The file's current name (for its extension).
 * @returns The new name, or undefined if the pattern gives an empty name.
 */
export function fileNameFor(
  parts: PatternPart[],
  tags: Partial<Record<TagKey, string>>,
  current: string
): string | undefined {
  const value = (key: TagKey): string => {
    const v = (tags[key] ?? '').trim()
    return key === 'TRACKNUMBER' && /^\d$/.test(v) ? `0${v}` : v
  }
  const text = parts.map((p) => (typeof p === 'string' ? p : value(p.key))).join('')
  let base = safeName(text).slice(0, MAX_BASE).trim()
  if (!base) return undefined
  if (RESERVED.test(base)) base = `${base}_`
  const dot = current.lastIndexOf('.')
  return dot > 0 ? `${base}${current.slice(dot)}` : base
}

/**
 * Checks that a name is a plain, safe file name: no folder parts, nothing a
 * file system refuses, not hidden, and not too long.
 *
 * @param name - A proposed file name.
 * @returns True if it can be used as is.
 */
export function isSafeFileName(name: string): boolean {
  const dot = name.lastIndexOf('.')
  const base = dot > 0 ? name.slice(0, dot) : name
  return (
    name.length > 0 &&
    name.length <= 255 &&
    !name.startsWith('.') &&
    // eslint-disable-next-line no-control-regex
    !/[\u0000-\u001f\u007f<>:"/\\|?*]/.test(name) &&
    !/[. ]$/.test(name) &&
    name.trim() === name &&
    !RESERVED.test(base)
  )
}
