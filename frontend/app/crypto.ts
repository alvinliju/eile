// Pure Web Crypto (AES-256-GCM) helpers for zero-knowledge Partner Connect.
// Keys never leave the browser; only ciphertext and random 12-byte IVs are sent.

const IV_BYTES = 12
const KEY_BYTES = 32

export interface EncryptedPayload {
  ciphertext: string
  iv: string
}

function ensureSubtle(): SubtleCrypto {
  if (typeof globalThis.crypto === 'undefined' || !globalThis.crypto.subtle) {
    throw new Error('Browser encryption (Web Crypto) requires a secure HTTPS or localhost connection.')
  }
  return globalThis.crypto.subtle
}

export function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = ''
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i])
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export function base64UrlToBytes(b64: string): Uint8Array<ArrayBuffer> {
  if (typeof b64 !== 'string' || !b64.length) {
    throw new Error('Invalid encoded data.')
  }
  const normalized = b64.replace(/-/g, '+').replace(/_/g, '/')
  const padLen = (4 - (normalized.length % 4)) % 4
  const padded = normalized + '='.repeat(padLen)
  let binary: string
  try {
    binary = atob(padded)
  } catch {
    throw new Error('Invalid encoded data.')
  }
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i)
  }
  return bytes
}

async function importAesKey(keyB64: string, usages: KeyUsage[]): Promise<CryptoKey> {
  const subtle = ensureSubtle()
  const raw = base64UrlToBytes(keyB64)
  if (raw.length !== KEY_BYTES) {
    throw new Error('Invalid share key.')
  }
  return subtle.importKey('raw', raw, { name: 'AES-GCM' }, false, usages)
}

/**
 * Generate a random 256-bit AES-GCM key exported as a 43-char base64url string.
 */
export async function generateShareKey(): Promise<string> {
  const subtle = ensureSubtle()
  const key = await subtle.generateKey(
    { name: 'AES-GCM', length: 256 },
    true,
    ['encrypt', 'decrypt'],
  )
  const raw = await subtle.exportKey('raw', key)
  return bytesToBase64Url(new Uint8Array(raw))
}

/**
 * Encrypt a JSON-serializable object with AES-256-GCM and a fresh 12-byte IV.
 * Returns { ciphertext: base64url, iv: base64url }.
 */
export async function encryptJson(obj: unknown, keyB64: string): Promise<EncryptedPayload> {
  const subtle = ensureSubtle()
  const key = await importAesKey(keyB64, ['encrypt'])
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(IV_BYTES))
  const plaintext = new TextEncoder().encode(JSON.stringify(obj))
  const encrypted = await subtle.encrypt({ name: 'AES-GCM', iv }, key, plaintext)
  return {
    ciphertext: bytesToBase64Url(new Uint8Array(encrypted)),
    iv: bytesToBase64Url(iv),
  }
}

/**
 * Decrypt an AES-256-GCM { ciphertext, iv } payload with a base64url key and parse JSON.
 * Throws a friendly error on bad key, tampering, or malformed data.
 */
export async function decryptJson<T = unknown>({ ciphertext, iv }: EncryptedPayload, keyB64: string): Promise<T> {
  const subtle = ensureSubtle()
  try {
    const key = await importAesKey(keyB64, ['decrypt'])
    const ivBytes = base64UrlToBytes(iv)
    if (ivBytes.length !== IV_BYTES) {
      throw new Error('Invalid IV.')
    }
    const cipherBytes = base64UrlToBytes(ciphertext)
    const decrypted = await subtle.decrypt({ name: 'AES-GCM', iv: ivBytes }, key, cipherBytes)
    const text = new TextDecoder().decode(decrypted)
    return JSON.parse(text) as T
  } catch {
    throw new Error('Could not decrypt this share. The link may be incomplete, damaged, or invalid.')
  }
}
