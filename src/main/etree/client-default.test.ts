// The etree client's default fetch (Electron's net.fetch), apart from the
// other tests, which pass their own.
import { describe, expect, it, vi } from 'vitest'

const netFetch = vi.hoisted(() => vi.fn())
vi.mock('electron', () => ({ net: { fetch: netFetch } }))

const { EtreeClient, ETREE_URL } = await import('./client')

describe('EtreeClient defaults', () => {
  it('sends queries with Electron’s net.fetch', async () => {
    netFetch.mockResolvedValueOnce(new Response(JSON.stringify({ data: { ok: true } })))
    expect(await new EtreeClient().query('{ ok }')).toEqual({ ok: true })
    expect(netFetch).toHaveBeenCalledWith(ETREE_URL, expect.objectContaining({ method: 'POST' }))
  })
})
