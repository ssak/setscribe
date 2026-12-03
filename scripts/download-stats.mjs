// Records how many times each release's files have been downloaded, so daily
// downloads per release can be worked out (GitHub keeps only running totals).
// Run by .github/workflows/download-stats.yml, which keeps the results on the
// download-stats branch: downloads.csv (one running total per file per day)
// and README.md (the daily table).
//
//   node scripts/download-stats.mjs <dir> [--date YYYY-MM-DD]
//
// Needs GITHUB_REPOSITORY (owner/name); GITHUB_TOKEN is optional. Prints the
// daily table as Markdown.
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

/** The CSV's header line. */
const HEADER = 'date,tag,asset,downloads'

/** How many days the daily table shows. */
const DAYS_SHOWN = 30

/**
 * @typedef {{ date: string, tag: string, asset: string, downloads: number }} Row
 *   One file's running download total on one day.
 */

/**
 * Quotes a CSV field if it holds a comma, quote or line break.
 *
 * @param {string} value The field.
 * @returns {string} The field as written to the file.
 */
function csvField(value) {
  return /[",\n]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value
}

/**
 * Splits one CSV line into fields, honouring quoted fields.
 *
 * @param {string} line The line, without its line break.
 * @returns {string[]} The fields.
 */
function splitCsvLine(line) {
  const fields = []
  let field = ''
  let quoted = false
  for (let i = 0; i < line.length; i++) {
    const c = line[i]
    if (quoted) {
      if (c === '"' && line[i + 1] === '"') {
        field += '"'
        i++
      } else if (c === '"') quoted = false
      else field += c
    } else if (c === '"') quoted = true
    else if (c === ',') {
      fields.push(field)
      field = ''
    } else field += c
  }
  fields.push(field)
  return fields
}

/**
 * Reads the rows of a downloads CSV.
 *
 * @param {string} text The file's text (may be empty).
 * @returns {Row[]} The rows, in file order.
 */
export function parseCsv(text) {
  return text
    .split(/\r?\n/)
    .filter((line) => line && line !== HEADER)
    .map((line) => {
      const [date, tag, asset, downloads] = splitCsvLine(line)
      return { date, tag, asset, downloads: Number(downloads) }
    })
}

/**
 * Writes rows as a downloads CSV.
 *
 * @param {Row[]} rows The rows.
 * @returns {string} The file's text.
 */
export function formatCsv(rows) {
  const lines = rows.map((r) =>
    [r.date, r.tag, r.asset, String(r.downloads)].map(csvField).join(',')
  )
  return [HEADER, ...lines].join('\n') + '\n'
}

/**
 * Turns the GitHub releases list into one day's rows. Drafts are skipped.
 *
 * @param {Array<{ tag_name: string, draft?: boolean, assets: Array<{ name: string, download_count: number }> }>} releases
 *   Releases as the GitHub API returns them (newest first).
 * @param {string} date The day the totals stand for (YYYY-MM-DD).
 * @returns {Row[]} One row per file.
 */
export function snapshotRows(releases, date) {
  return releases
    .filter((r) => !r.draft)
    .flatMap((r) =>
      r.assets.map((a) => ({ date, tag: r.tag_name, asset: a.name, downloads: a.download_count }))
    )
}

/**
 * Replaces the rows for a day with a new snapshot, keeping days in order.
 *
 * @param {Row[]} rows The rows so far.
 * @param {Row[]} snapshot The day's rows (all with the same date).
 * @param {string} date That date.
 * @returns {Row[]} The updated rows.
 */
export function upsertSnapshot(rows, snapshot, date) {
  const kept = rows.filter((r) => r.date !== date)
  const before = kept.filter((r) => r.date < date)
  const after = kept.filter((r) => r.date > date)
  return [...before, ...snapshot, ...after]
}

/**
 * Works out each release's downloads per day from the running totals. A
 * release's first day counts every download up to then.
 *
 * @param {Row[]} rows The rows.
 * @returns {{ dates: string[], tags: string[], daily: Map<string, Map<string, number>>, totals: Map<string, number>, firstDate: string | undefined }}
 *   Dates newest first; tags in the newest snapshot's order (newest release
 *   first), then any no longer listed; `daily` maps date → tag → downloads
 *   that day (a tag is missing on days it wasn't listed); `totals` is each
 *   tag's latest running total.
 */
export function dailyDownloads(rows) {
  /** @type {Map<string, Map<string, number>>} date → tag → running total */
  const byDate = new Map()
  for (const r of rows) {
    const tags = byDate.get(r.date) ?? new Map()
    tags.set(r.tag, (tags.get(r.tag) ?? 0) + r.downloads)
    byDate.set(r.date, tags)
  }
  const ascending = [...byDate.keys()].sort()
  const daily = new Map()
  const totals = new Map()
  let previous = new Map()
  for (const date of ascending) {
    const current = byDate.get(date)
    const day = new Map()
    for (const [tag, total] of current) {
      day.set(tag, total - (previous.get(tag) ?? 0))
      totals.set(tag, total)
    }
    daily.set(date, day)
    previous = current
  }
  const firstDate = ascending[0]
  const dates = ascending.toReversed()
  const tags = [...new Set([...(byDate.get(dates[0])?.keys() ?? []), ...totals.keys()])]
  return { dates, tags, daily, totals, firstDate }
}

/**
 * Renders the daily table as Markdown.
 *
 * @param {Row[]} rows The rows.
 * @param {number} [days] How many of the latest days to show.
 * @returns {string} The Markdown.
 */
export function renderReport(rows, days = DAYS_SHOWN) {
  const { dates, tags, daily, totals, firstDate } = dailyDownloads(rows)
  const lines = ['# Downloads per release', '']
  if (dates.length === 0) return [...lines, 'Nothing recorded yet.', ''].join('\n')

  lines.push(
    'Downloads of each release’s files per day (UTC), newest first. Each release’s first day includes every download before it.',
    '',
    `| Day | All | ${tags.join(' | ')} |`,
    `|---|---:|${tags.map(() => '---:|').join('')}`
  )
  for (const date of dates.slice(0, days)) {
    const day = daily.get(date)
    const all = [...day.values()].reduce((a, b) => a + b, 0)
    const cells = tags.map((t) => (day.has(t) ? String(day.get(t)) : ''))
    lines.push(`| ${date} | ${all} | ${cells.join(' | ')} |`)
  }
  const grand = [...totals.values()].reduce((a, b) => a + b, 0)
  lines.push(
    `| **To date** | **${grand}** | ${tags.map((t) => `**${totals.get(t)}**`).join(' | ')} |`,
    '',
    `Tracked since ${firstDate}. The full history is in [downloads.csv](downloads.csv) (running totals per file per day).`,
    ''
  )
  return lines.join('\n')
}

/**
 * Fetches every release of a repository from the GitHub API.
 *
 * @param {string} repo `owner/name`.
 * @param {string | undefined} token A token, for a higher rate limit and drafts.
 * @returns {Promise<Array<{ tag_name: string, draft?: boolean, assets: Array<{ name: string, download_count: number }> }>>}
 *   The releases, newest first.
 */
export async function fetchReleases(repo, token) {
  const headers = { Accept: 'application/vnd.github+json', 'User-Agent': 'download-stats' }
  if (token) headers.Authorization = `Bearer ${token}`
  const releases = []
  for (let page = 1; ; page++) {
    const url = `https://api.github.com/repos/${repo}/releases?per_page=100&page=${page}`
    const res = await fetch(url, { headers })
    if (!res.ok) throw new Error(`GitHub answered ${res.status} for ${url}`)
    const batch = await res.json()
    releases.push(...batch)
    if (batch.length < 100) return releases
  }
}

/**
 * Records today's (or `--date`'s) totals in `<dir>/downloads.csv`, rewrites
 * `<dir>/README.md` and prints the table.
 *
 * @param {string[]} args The command-line arguments after the script.
 * @returns {Promise<void>}
 */
async function main(args) {
  const dir = args[0]
  const dateAt = args.indexOf('--date')
  const date = dateAt >= 0 ? args[dateAt + 1] : new Date().toISOString().slice(0, 10)
  const repo = process.env.GITHUB_REPOSITORY
  if (!dir || !/^\d{4}-\d{2}-\d{2}$/.test(date ?? '') || !repo) {
    throw new Error(
      'Usage: GITHUB_REPOSITORY=owner/name node scripts/download-stats.mjs <dir> [--date YYYY-MM-DD]'
    )
  }
  const csvPath = join(dir, 'downloads.csv')
  const rows = existsSync(csvPath) ? parseCsv(readFileSync(csvPath, 'utf8')) : []
  const releases = await fetchReleases(repo, process.env.GITHUB_TOKEN)
  const updated = upsertSnapshot(rows, snapshotRows(releases, date), date)
  const report = renderReport(updated)
  writeFileSync(csvPath, formatCsv(updated))
  writeFileSync(join(dir, 'README.md'), report)
  process.stdout.write(report)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).catch((err) => {
    console.error(err.message)
    process.exit(1)
  })
}
