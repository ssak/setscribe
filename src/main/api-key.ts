// The setlist.fm API key: from the SETLISTFM_API_KEY environment variable,
// or else one the user entered in the app, saved in the user-data folder and
// encrypted with the system's protection (Electron's safeStorage) where it has
// one. The key stays in the main process; the page only learns where it's from.

import { mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { DEFAULT_BAND } from '../shared/defaults'
import { cleanError } from '../shared/errors'
import type { ApiKeyStatus, KeyNeededReason } from '../shared/types'
import type { ClientOptions, SetlistClient } from './setlistfm'

/** The parts of Electron's safeStorage the store uses. */
export interface KeyCrypto {
  /** True when keys can be encrypted with the system's protection. */
  isEncryptionAvailable(): boolean
  /** Encrypts text with the system's protection. */
  encryptString(text: string): Buffer
  /** Decrypts what encryptString made. */
  decryptString(data: Buffer): string
}

/** The safeStorage functions {@link systemCrypto} wraps. */
export interface SafeStorageLike extends KeyCrypto {
  /** Linux only: which secret store is used ("basic_text" means none). */
  getSelectedStorageBackend?(): string
}

/**
 * Adapts Electron's safeStorage for the store. On Linux without a keyring,
 * safeStorage falls back to "basic_text", which only obfuscates with a fixed
 * password, so that counts as no encryption (the key is saved as it is, and
 * the page is told it isn't encrypted).
 *
 * @param safeStorage - Electron's safeStorage.
 * @param platform - The OS (process.platform).
 * @returns Encryption for the store.
 */
export function systemCrypto(safeStorage: SafeStorageLike, platform: string): KeyCrypto {
  return {
    isEncryptionAvailable: () =>
      safeStorage.isEncryptionAvailable() &&
      !(platform === 'linux' && safeStorage.getSelectedStorageBackend?.() === 'basic_text'),
    encryptString: (text) => safeStorage.encryptString(text),
    decryptString: (data) => safeStorage.decryptString(data)
  }
}

/** How a saved key is kept on disk. */
interface SavedKey {
  encrypted: boolean
  /** Base64 of the encrypted key, or the key itself when not encrypted. */
  key: string
}

/** Where the API key comes from, and the one the user saved in the app. */
export class ApiKeyStore {
  /** The key saved in the app (decrypted), or null if none. */
  private saved: string | null = null
  /** Whether the saved key is encrypted on disk. */
  private savedEncrypted = false

  /**
   * @param file - Where a saved key is kept (in the user-data folder).
   * @param crypto - How to encrypt it (see {@link systemCrypto}).
   * @param env - The environment to read SETLISTFM_API_KEY from.
   */
  constructor(
    private readonly file: string,
    private readonly crypto: KeyCrypto,
    private readonly env: NodeJS.ProcessEnv = process.env
  ) {}

  /**
   * Reads the saved key, if any. A missing, damaged or undecryptable file
   * counts as no saved key.
   *
   * @returns Resolves once read.
   */
  async load(): Promise<void> {
    this.saved = null
    this.savedEncrypted = false
    try {
      const data = JSON.parse(await readFile(this.file, 'utf8')) as Partial<SavedKey>
      if (typeof data.key !== 'string' || data.key === '') return
      const key = data.encrypted
        ? this.crypto.decryptString(Buffer.from(data.key, 'base64'))
        : data.key
      if (key) {
        this.saved = key
        this.savedEncrypted = data.encrypted === true
      }
    } catch {
      // Nothing saved, or it can't be read (e.g. encrypted for another account).
    }
  }

  /** @returns The environment variable's key, trimmed, or null if it isn't set. */
  private environmentKey(): string | null {
    return this.env['SETLISTFM_API_KEY']?.trim() || null
  }

  /** @returns The key to use: the environment variable's, else the saved one, else null. */
  current(): string | null {
    return this.environmentKey() ?? this.saved
  }

  /** @returns Where the key in use comes from, and whether a saved key is encrypted. */
  status(): ApiKeyStatus {
    const source = this.environmentKey() ? 'environment' : this.saved ? 'saved' : null
    return { source, encrypted: this.saved !== null && this.savedEncrypted }
  }

  /**
   * Saves a key (replacing any saved before): encrypted where the system
   * allows, written to a temporary file readable only by the user, then
   * renamed over the old one.
   *
   * @param key - The key to save.
   * @returns The new status.
   * @throws If the file can't be written.
   */
  async save(key: string): Promise<ApiKeyStatus> {
    const encrypted = this.crypto.isEncryptionAvailable()
    const data: SavedKey = encrypted
      ? { encrypted, key: this.crypto.encryptString(key).toString('base64') }
      : { encrypted, key }
    try {
      await mkdir(dirname(this.file), { recursive: true })
      const temp = `${this.file}.tmp`
      await writeFile(temp, JSON.stringify(data), { mode: 0o600 })
      await rename(temp, this.file)
    } catch (err) {
      throw new Error(`Couldn’t save the API key: ${cleanError(err)}`, { cause: err })
    }
    this.saved = key
    this.savedEncrypted = encrypted
    return this.status()
  }

  /**
   * Forgets the saved key and deletes its file.
   *
   * @returns The new status.
   * @throws If the file exists but can't be deleted.
   */
  async remove(): Promise<ApiKeyStatus> {
    try {
      await unlink(this.file)
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'ENOENT') {
        throw new Error(`Couldn’t remove the saved API key: ${cleanError(err)}`, {
          cause: err
        })
      }
    }
    this.saved = null
    this.savedEncrypted = false
    return this.status()
  }
}

/** Shown when a request needs a key and there's none. */
export const NO_KEY_MESSAGE =
  'There’s no setlist.fm API key yet. Enter one with the key button at the top, or set SETLISTFM_API_KEY.'

/**
 * The key options for the app's setlist.fm client: the key comes from the
 * store, and the page is asked for one when there's none, or when setlist.fm
 * rejects a saved key (a rejected environment key has to be fixed in the
 * environment, which wins over a saved one).
 *
 * @param keys - The key store.
 * @param askForKey - Asks the page for a key.
 * @returns The client's apiKey and keyRejected options.
 */
export function storeKeyOptions(
  keys: ApiKeyStore,
  askForKey: (reason: KeyNeededReason) => void
): Pick<ClientOptions, 'apiKey' | 'keyRejected'> {
  return {
    apiKey: () => {
      const key = keys.current()
      if (key) return key
      askForKey('missing')
      throw new Error(NO_KEY_MESSAGE)
    },
    keyRejected: () => {
      if (keys.status().source === 'saved') {
        askForKey('rejected')
        return 'Enter a new key when asked.'
      }
      return 'Check SETLISTFM_API_KEY is set to a valid key.'
    }
  }
}

/**
 * Checks a key with one small request to setlist.fm (the default band's
 * details), made with a client that uses that key.
 *
 * @param client - A client using the key to check.
 * @returns Resolves if setlist.fm accepted the key.
 * @throws setlist.fm's rejection, or why it couldn't be asked (offline, timed out…).
 */
export async function verifyApiKey(client: SetlistClient): Promise<void> {
  await client.get(`/artist/${DEFAULT_BAND.mbid}`)
}
