import { mkdir, readFile, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { DEFAULT_BAND } from '../shared/defaults'
import {
  ApiKeyStore,
  NO_KEY_MESSAGE,
  storeKeyOptions,
  systemCrypto,
  verifyApiKey,
  type KeyCrypto
} from './api-key'
import type { SetlistClient } from './setlistfm'
import { useTempDir } from './test-utils/temp-dir'

const tmp = useTempDir()

/** Reversible stand-in for the system's encryption. */
function fakeCrypto(available = true): KeyCrypto {
  return {
    isEncryptionAvailable: () => available,
    encryptString: (text) => Buffer.from(`enc:${text}`),
    decryptString: (data) => {
      const text = data.toString()
      if (!text.startsWith('enc:')) throw new Error('Can’t decrypt')
      return text.slice(4)
    }
  }
}

function store(env: NodeJS.ProcessEnv = {}, crypto = fakeCrypto()): ApiKeyStore {
  return new ApiKeyStore(join(tmp.path, 'settings', 'api-key.json'), crypto, env)
}

describe('ApiKeyStore', () => {
  it('has no key when nothing is set or saved', async () => {
    const keys = store()
    await keys.load()
    expect(keys.current()).toBeNull()
    expect(keys.status()).toEqual({ source: null, encrypted: false })
  })

  it('uses the environment variable, trimmed, over a saved key', async () => {
    const keys = store({ SETLISTFM_API_KEY: '  env-key ' })
    await keys.save('saved-key')
    expect(keys.current()).toBe('env-key')
    expect(keys.status()).toEqual({ source: 'environment', encrypted: true })
  })

  it('ignores a blank environment variable', async () => {
    const keys = store({ SETLISTFM_API_KEY: '   ' })
    await keys.save('saved-key')
    expect(keys.current()).toBe('saved-key')
    expect(keys.status().source).toBe('saved')
  })

  it('saves a key encrypted, readable only by the user, and loads it again', async () => {
    const keys = store()
    await expect(keys.save('abc-123')).resolves.toEqual({ source: 'saved', encrypted: true })
    const file = join(tmp.path, 'settings', 'api-key.json')
    const data = JSON.parse(await readFile(file, 'utf8'))
    expect(data).toEqual({ encrypted: true, key: Buffer.from('enc:abc-123').toString('base64') })
    expect(JSON.stringify(data)).not.toContain('abc-123')
    if (process.platform !== 'win32') expect((await stat(file)).mode & 0o777).toBe(0o600)

    const again = store()
    await again.load()
    expect(again.current()).toBe('abc-123')
    expect(again.status()).toEqual({ source: 'saved', encrypted: true })
  })

  it('saves the key as it is when the system can’t encrypt it', async () => {
    const keys = store({}, fakeCrypto(false))
    await expect(keys.save('abc-123')).resolves.toEqual({ source: 'saved', encrypted: false })
    const again = store({}, fakeCrypto(false))
    await again.load()
    expect(again.current()).toBe('abc-123')
    expect(again.status()).toEqual({ source: 'saved', encrypted: false })
  })

  it.each([
    ['not JSON', 'nope'],
    ['no key', JSON.stringify({ encrypted: false })],
    ['an empty key', JSON.stringify({ encrypted: false, key: '' })],
    ['a key that won’t decrypt', JSON.stringify({ encrypted: true, key: 'AAAA' })],
    ['a key that decrypts to nothing', JSON.stringify({ encrypted: true, key: 'ZW5jOg==' })]
  ])('treats a saved file with %s as no key', async (_name, contents) => {
    await mkdir(join(tmp.path, 'settings'))
    await writeFile(join(tmp.path, 'settings', 'api-key.json'), contents)
    const keys = store()
    await keys.load()
    expect(keys.current()).toBeNull()
  })

  it('says why when the key can’t be saved', async () => {
    // A file where the settings folder should be.
    await writeFile(join(tmp.path, 'settings'), '')
    await expect(store().save('k')).rejects.toThrow(/^Couldn’t save the API key: /)
    await expect(store().save('k')).rejects.toHaveProperty('cause.code')
  })

  it('removes the saved key and its file', async () => {
    const keys = store()
    await keys.save('abc-123')
    await expect(keys.remove()).resolves.toEqual({ source: null, encrypted: false })
    expect(keys.current()).toBeNull()
    const again = store()
    await again.load()
    expect(again.current()).toBeNull()
  })

  it('removing when nothing is saved is fine', async () => {
    await expect(store().remove()).resolves.toEqual({ source: null, encrypted: false })
  })

  it('says why when the saved key can’t be removed', async () => {
    // A folder where the file should be can't be unlinked.
    await mkdir(join(tmp.path, 'settings', 'api-key.json'), { recursive: true })
    await expect(store().remove()).rejects.toThrow(/^Couldn’t remove the saved API key: /)
    await expect(store().remove()).rejects.toHaveProperty('cause.code')
  })
})

describe('systemCrypto', () => {
  const safeStorage = {
    isEncryptionAvailable: vi.fn(() => true),
    encryptString: vi.fn((t: string) => Buffer.from(t)),
    decryptString: vi.fn((b: Buffer) => b.toString()),
    getSelectedStorageBackend: vi.fn(() => 'gnome_libsecret')
  }

  it('passes encryption through to safeStorage', () => {
    const crypto = systemCrypto(safeStorage, 'win32')
    expect(crypto.isEncryptionAvailable()).toBe(true)
    expect(crypto.encryptString('k').toString()).toBe('k')
    expect(crypto.decryptString(Buffer.from('k'))).toBe('k')
  })

  it('counts Linux’s basic_text fallback as no encryption', () => {
    expect(systemCrypto(safeStorage, 'linux').isEncryptionAvailable()).toBe(true)
    safeStorage.getSelectedStorageBackend.mockReturnValueOnce('basic_text')
    expect(systemCrypto(safeStorage, 'linux').isEncryptionAvailable()).toBe(false)
  })

  it('is unavailable when safeStorage says so', () => {
    safeStorage.isEncryptionAvailable.mockReturnValueOnce(false)
    expect(systemCrypto(safeStorage, 'darwin').isEncryptionAvailable()).toBe(false)
  })
})

describe('storeKeyOptions', () => {
  it('uses the store’s key', async () => {
    const keys = store({ SETLISTFM_API_KEY: 'env-key' })
    const ask = vi.fn()
    expect(storeKeyOptions(keys, ask).apiKey!()).toBe('env-key')
    expect(ask).not.toHaveBeenCalled()
  })

  it('asks for a key when there is none', () => {
    const ask = vi.fn()
    expect(() => storeKeyOptions(store(), ask).apiKey!()).toThrow(NO_KEY_MESSAGE)
    expect(ask).toHaveBeenCalledWith('missing')
  })

  it('asks for a new key when setlist.fm rejects a saved one', async () => {
    const keys = store()
    await keys.save('old')
    const ask = vi.fn()
    expect(storeKeyOptions(keys, ask).keyRejected!()).toBe('Enter a new key when asked.')
    expect(ask).toHaveBeenCalledWith('rejected')
  })

  it('points at the environment variable when its key is rejected', () => {
    const ask = vi.fn()
    const options = storeKeyOptions(store({ SETLISTFM_API_KEY: 'env-key' }), ask)
    expect(options.keyRejected!()).toBe('Check SETLISTFM_API_KEY is set to a valid key.')
    expect(ask).not.toHaveBeenCalled()
  })
})

describe('verifyApiKey', () => {
  it('asks setlist.fm for the default band with the client', async () => {
    const get = vi.fn().mockResolvedValue({})
    await verifyApiKey({ get } as unknown as SetlistClient)
    expect(get).toHaveBeenCalledWith(`/artist/${DEFAULT_BAND.mbid}`)
  })

  it('passes setlist.fm’s rejection on', async () => {
    const get = vi.fn().mockRejectedValue(new Error('setlist.fm rejected the API key.'))
    await expect(verifyApiKey({ get } as unknown as SetlistClient)).rejects.toThrow('rejected')
  })
})
