// Small text helpers for messages shown to the user.

/**
 * Picks the singular or plural form of a noun.
 *
 * @param count - How many.
 * @param word - The singular form, e.g. "show".
 * @param pluralForm - The plural form, if it isn't just `word` + "s".
 * @returns `word` when `count` is 1, otherwise the plural.
 */
export function noun(count: number, word: string, pluralForm = `${word}s`): string {
  return count === 1 ? word : pluralForm
}

/**
 * Writes a count with its noun.
 *
 * @param count - How many.
 * @param word - The singular form, e.g. "file".
 * @param pluralForm - The plural form, if it isn't just `word` + "s".
 * @returns e.g. "1 file" or "3 files".
 */
export function plural(count: number, word: string, pluralForm?: string): string {
  return `${count} ${noun(count, word, pluralForm)}`
}
