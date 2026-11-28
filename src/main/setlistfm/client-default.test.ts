import { describe, expect, it, vi } from 'vitest'

const netFetch = vi.hoisted(() => vi.fn())
vi.mock('electron', () => ({ net: { fetch: netFetch } }))

const { SetlistClient, keyFromEnvironment } = await import('./client')

describe('SetlistClient defaults', () => {
  it('sends requests through Electron’s net.fetch with the key from the environment', async () => {
    vi.stubEnv('SETLISTFM_API_KEY', 'env-key')
    netFetch.mockResolvedValueOnce(new Response('{"ok":1}', { status: 200 }))
    const client = new SetlistClient({ gapMs: 0 })
    expect(await client.get('/search/artists', { artistName: 'x' })).toEqual({ ok: 1 })
    const [url, init] = netFetch.mock.calls[0]
    expect(url).toBe('https://api.setlist.fm/rest/1.0/search/artists?artistName=x')
    expect(init.headers['x-api-key']).toBe('env-key')
  })

  it('reads the key from SETLISTFM_API_KEY, and explains when it’s missing', () => {
    vi.stubEnv('SETLISTFM_API_KEY', 'abc')
    expect(keyFromEnvironment()).toBe('abc')
    vi.stubEnv('SETLISTFM_API_KEY', '')
    expect(() => keyFromEnvironment()).toThrow(/Set the SETLISTFM_API_KEY/)
  })
})
