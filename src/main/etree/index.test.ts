import { describe, expect, it, vi } from 'vitest'
import { EtreeClient, EtreeService } from '.'
import { cornell, phish } from '../test-utils/etree-fixture'

type Reply = { data?: unknown; errors?: { message: string }[] } | Response | Error

/**
 * Makes a service whose requests are answered from a queue, recording each query.
 *
 * @param replies - The answers, in order.
 * @returns The service and the queries it sent.
 */
function service(...replies: Reply[]): {
  etree: EtreeService
  sent: { query: string; variables: Record<string, unknown> }[]
} {
  const sent: { query: string; variables: Record<string, unknown> }[] = []
  const fetch = vi.fn(async (_url: string, init: RequestInit) => {
    sent.push(JSON.parse(init.body as string))
    const reply = replies.shift()
    if (reply instanceof Error) throw reply
    if (reply instanceof Response) return reply
    return new Response(JSON.stringify(reply), { status: 200 })
  })
  return { etree: new EtreeService(new EtreeClient({ fetch, timeoutMs: 50 })), sent }
}

const edges = <T>(nodes: T[], totalCount?: number): unknown => ({
  ...(totalCount === undefined ? {} : { totalCount }),
  edges: nodes.map((node) => ({ node }))
})

describe('EtreeClient', () => {
  it('posts the query and variables, and returns the data', async () => {
    const { etree, sent } = service({ data: { artists: edges([{ id: 4, name: 'Phish' }]) } })
    await etree.findArtists(' Phish ')
    expect(sent[0].variables).toEqual({ name: 'Phish' })
    expect(sent[0].query).toContain('contains: $name')
  })

  it.each([
    [
      new Response('', { status: 503, statusText: 'Unavailable' }),
      'etreedb.org is having problems right now. Try again later. (503 Unavailable)'
    ],
    [
      new Response('', { status: 400, statusText: 'Bad Request' }),
      'etreedb.org request failed (400 Bad Request).'
    ],
    [new Response('not json', { status: 200 }), 'etreedb.org sent a reply that couldn’t be read.'],
    [
      { errors: [{ message: 'Field "x" is not defined' }] },
      'etreedb.org couldn’t answer: Field "x" is not defined'
    ],
    [{}, 'etreedb.org sent an empty reply.'],
    [
      new Error('ECONNREFUSED'),
      'Couldn’t reach etreedb.org. Check your internet connection and try again. (ECONNREFUSED)'
    ],
    [
      Object.assign(new Error('timed out'), { name: 'TimeoutError' }),
      'etreedb.org didn’t answer within 0.05 seconds.'
    ]
  ] as const)('turns a failure into a plain message (%#)', async (reply, message) => {
    const { etree } = service(reply as Reply)
    await expect(etree.findArtists('Phish')).rejects.toThrow(message)
  })

  it('uses Electron’s fetch by default, with a 15 second timeout', () => {
    expect(new EtreeClient().timeoutMs).toBe(15_000)
    expect(new EtreeService()).toBeInstanceOf(EtreeService)
  })
})

describe('EtreeService.findArtists', () => {
  it('finds the band with exactly that name, listing it first', async () => {
    const { etree } = service({
      data: {
        artists: edges([
          { id: 396, name: 'Grateful Dead & NRPS' },
          { id: 2, name: 'Grateful Dead' }
        ])
      }
    })
    expect(await etree.findArtists('grateful dead')).toEqual({
      exact: { mbid: '2', name: 'Grateful Dead', source: 'etree' },
      candidates: [
        { mbid: '2', name: 'Grateful Dead', source: 'etree' },
        { mbid: '396', name: 'Grateful Dead & NRPS', source: 'etree' }
      ]
    })
  })

  it('lists bands to choose from when none (or several) have exactly that name', async () => {
    const { etree } = service({ data: { artists: edges([{ id: 2, name: 'Grateful Dead' }]) } })
    expect(await etree.findArtists('grateful')).toEqual({
      candidates: [{ mbid: '2', name: 'Grateful Dead', source: 'etree' }]
    })
  })
})

describe('EtreeService.yearRange', () => {
  it('steps past placeholder years of undated entries to the first and last dated shows', async () => {
    const undated = Array.from({ length: 50 }, () => ({ year: 1939, date: '??/??/39' }))
    const { etree, sent } = service(
      { data: { performances: edges(undated) } },
      {
        data: {
          performances: edges([
            { year: 1963, date: '??/??/63' },
            { year: 1965, date: '05/05/65' }
          ])
        }
      },
      { data: { performances: edges([{ year: 1995, date: '07/09/95' }]) } }
    )
    expect(await etree.yearRange('2')).toEqual({ first: 1965, last: 1995 })
    expect(sent[1].variables).toEqual({
      filter: { artist: { eq: '2' }, year: { sort: 'ASC', gt: 1939 } }
    })
    expect(sent[2].variables).toEqual({ filter: { artist: { eq: '2' }, year: { sort: 'DESC' } } })
  })

  it('steps back past placeholders at the end too', async () => {
    const { etree, sent } = service(
      { data: { performances: edges([{ year: 1990, date: '01/01/90' }]) } },
      { data: { performances: edges([{ year: 2030, date: '??/??/30' }]) } },
      { data: { performances: edges([{ year: 2026, date: '01/28/26' }]) } }
    )
    expect(await etree.yearRange('4')).toEqual({ first: 1990, last: 2026 })
    expect(sent[2].variables).toMatchObject({ filter: { year: { sort: 'DESC', lt: 2030 } } })
  })

  it('gives null for a band with no shows, or only undated ones', async () => {
    expect(await service({ data: { performances: edges([]) } }).etree.yearRange('9')).toBeNull()
    const undated = { data: { performances: edges([{ year: 0, date: '??/??/??' }]) } }
    expect(
      await service(undated, undated, undated, undated, undated).etree.yearRange('9')
    ).toBeNull()
  })
})

describe('EtreeService.countYear', () => {
  it('counts a year’s shows', async () => {
    const { etree, sent } = service({ data: { performances: { totalCount: 115 } } })
    expect(await etree.countYear('4', 1990)).toBe(115)
    expect(sent[0].variables).toEqual({ artist: '4', year: 1990 })
  })
})

describe('EtreeService.shows', () => {
  it('lists a date’s shows, asking for the date as etree keeps it', async () => {
    const { etree, sent } = service({ data: { performances: edges([cornell]) } })
    const shows = await etree.shows('2', { date: '1977-05-08' })
    expect(shows.map((s) => [s.id, s.date, s.songCount])).toEqual([['etree-1009', '1977-05-08', 7]])
    expect(sent[0].variables).toEqual({
      filter: { artist: { eq: '2' }, year: { eq: 1977 }, date: { eq: '05/08/77' } }
    })
  })

  it('lists a month’s or year’s shows, oldest first', async () => {
    const later = { ...phish, id: 2614, date: '06/08/90' }
    const { etree, sent } = service(
      { data: { performances: edges([later, phish]) } },
      { data: { performances: edges([phish]) } }
    )
    expect((await etree.shows('4', { year: 1990, month: 6 })).map((s) => s.id)).toEqual([
      'etree-2613',
      'etree-2614'
    ])
    expect(sent[0].variables).toEqual({
      filter: { artist: { eq: '4' }, year: { eq: 1990 }, date: { startswith: '06/' } }
    })
    await etree.shows('4', { year: 1990 })
    expect(sent[1].variables).toEqual({ filter: { artist: { eq: '4' }, year: { eq: 1990 } } })
  })
})

describe('EtreeService.open', () => {
  it('opens a listed show without asking again, with an album title', async () => {
    const { etree, sent } = service({ data: { performances: edges([phish]) } })
    await etree.shows('4', { date: '1990-06-05' })
    const result = await etree.open('etree-2613')
    expect(sent).toHaveLength(1)
    expect(result).toMatchObject({
      show: { artist: 'Phish', date: '1990-06-05', venue: "Cat's Cradle", city: 'Carrboro' },
      suggestedTitle: "1990-06-05 Cat's Cradle - Carrboro, NC",
      titleIssues: [],
      fromEtree: 2613
    })
    expect(result.tracks).toHaveLength(10)
  })

  it('fetches a show it hasn’t listed, using the band’s name if the show lacks one', async () => {
    const { etree, sent } = service({ data: { performance: { ...cornell, artist: null } } })
    expect((await etree.open('etree-1009', 'Grateful Dead')).show.artist).toBe('Grateful Dead')
    expect(sent[0].variables).toEqual({ id: 1009 })
    // Kept for next time.
    await etree.open('etree-1009')
    expect(sent).toHaveLength(1)
  })

  it('says when etree doesn’t have the show, or lists no songs for it', async () => {
    await expect(service({ data: { performance: null } }).etree.open('etree-5')).rejects.toThrow(
      'etreedb.org no longer has that show.'
    )
    await expect(
      service({ data: { performance: { id: 6, date: '01/01/90', year: 1990 } } }).etree.open(
        'etree-6'
      )
    ).rejects.toThrow('etreedb.org has this show but no songs listed for it.')
  })
})
