import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { SetlistService } from '.'
import { GD, artistPage, mockSetlistfm, type MockSetlistfm } from '../test-utils/setlist-fixture'

let api: MockSetlistfm
let service: SetlistService

beforeEach(() => {
  vi.stubEnv('SETLISTFM_API_KEY', 'test-key')
  api = mockSetlistfm()
  service = api.service()
})

describe('findArtists', () => {
  it('recognises Grateful Dead without asking setlist.fm', async () => {
    expect(await service.findArtists('  the GRATEFUL dead ')).toEqual({
      exact: { mbid: GD, name: 'Grateful Dead' },
      candidates: []
    })
    expect(api.fetch).not.toHaveBeenCalled()
  })

  it('takes an exact name match that setlist.fm ranks first', async () => {
    api.replies({ body: artistPage(['Phish', 'Phish Tribute']) })
    const found = await service.findArtists('phish')
    expect(found.exact?.name).toBe('Phish')
    expect(Object.fromEntries(api.calledUrl().searchParams)).toEqual({
      artistName: 'phish',
      sort: 'relevance',
      p: '1'
    })
  })

  it('asks when the exact name match isn’t setlist.fm’s top result', async () => {
    api.replies({
      body: artistPage(['Keller Williams', ['Grateful', 'Grateful Dead tribute band']])
    })
    expect(await service.findArtists('grateful')).toEqual({
      candidates: [
        {
          mbid: expect.any(String),
          name: 'Grateful',
          disambiguation: 'Grateful Dead tribute band'
        },
        { mbid: expect.any(String), name: 'Keller Williams' }
      ]
    })
  })

  it('asks when several bands share the name, listing them first', async () => {
    api.replies({
      body: artistPage([
        'Genesis Owusu',
        ['Genesis', 'English rock band'],
        ['Genesis', 'obscure American progressive rock band']
      ])
    })
    const found = await service.findArtists('Genesis')
    expect(found.exact).toBeUndefined()
    expect(found.candidates.map((a) => a.disambiguation ?? a.name)).toEqual([
      'English rock band',
      'obscure American progressive rock band',
      'Genesis Owusu'
    ])
  })

  it('ignores a leading "The", case and punctuation when matching names', async () => {
    api.replies({ body: artistPage(['The Band!']) })
    expect((await service.findArtists('band')).exact?.name).toBe('The Band!')
  })

  it('looks one page further when page 1 has no exact name match', async () => {
    api.replies(
      { body: artistPage(['Alice Cooper', 'Dave Matthews Band'], { total: 90 }) },
      { body: artistPage([['The Band', 'Canadian-American rock band']], { page: 2, total: 90 }) }
    )
    const found = await service.findArtists('the band')
    expect(found.candidates[0]).toMatchObject({ name: 'The Band' })
    expect(found.nextPage).toBe(3)
    expect(api.calledUrl(1).searchParams.get('p')).toBe('2')
  })

  it('returns later pages on request, without the shortcut', async () => {
    api.replies({ body: artistPage(['Phish Food'], { page: 3, total: 61 }) })
    expect(await service.findArtists('phish', 3)).toEqual({
      candidates: [{ mbid: expect.any(String), name: 'Phish Food' }]
    })
  })

  it('says when no band matches', async () => {
    api.replies({ status: 404 })
    await expect(service.findArtists('zzqqxx')).rejects.toThrow(
      'No band found on setlist.fm matching "zzqqxx".'
    )
  })

  it.each([['an empty name', ['  '], 'Enter a band name.']])(
    'rejects %s',
    async (_label, args, message) => {
      await expect(service.findArtists(...(args as [string, number]))).rejects.toThrow(message)
    }
  )
})
