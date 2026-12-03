// Checks on the files the page names in a request for the chosen folder.

/**
 * Checks that every file named is one of those available, and named once.
 *
 * @param names - The files named in the request.
 * @param available - The files it may name.
 * @param notAvailable - The message for a file that isn't available.
 * @throws If a file isn't available, or is named twice.
 */
export function checkRequestedFiles(
  names: readonly string[],
  available: { has: (name: string) => boolean },
  notAvailable: (name: string) => string
): void {
  const unknown = names.find((name) => !available.has(name))
  if (unknown !== undefined) throw new Error(notAvailable(unknown))
  if (new Set(names).size !== names.length) throw new Error('A file is listed twice.')
}
