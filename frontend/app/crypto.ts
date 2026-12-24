// Pure Web Crypto (AES-256-GCM) helpers for zero-knowledge Partner Connect.
// Keys never leave the browser; only ciphertext and random 12-byte IVs are sent.

const IV_BYTES = 12
const KEY_BYTES = 32
const SALT_BYTES = 16
const PBKDF2_ITERATIONS = 600_000
const AUTH_PBKDF2_ITERATIONS = 300_000
const PASSPHRASE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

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
 * Generate a random 16-byte KDF salt encoded as base64url.
 */
export function generateSalt(): string {
  ensureSubtle()
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(SALT_BYTES))
  return bytesToBase64Url(bytes)
}

/**
 * Derive a 256-bit base64url auth verifier from email and password using
 * PBKDF2-HMAC-SHA256 (300,000 iterations) with a deterministic domain-separated
 * salt ("eile-auth-v1:" + normalized email). The raw password never leaves the device.
 */
export async function deriveAuthHash(email: string, password: string): Promise<string> {
  const subtle = ensureSubtle()
  const normalizedEmail = typeof email === 'string' ? email.trim().toLowerCase() : ''
  if (!normalizedEmail) {
    throw new Error('Enter a valid email address.')
  }
  if (typeof password !== 'string' || !password.length) {
    throw new Error('Enter a password.')
  }
  const salt = new TextEncoder().encode(`eile-auth-v1:${normalizedEmail}`)
  const keyMaterial = await subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveBits'],
  )
  const bits = await subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt,
      iterations: AUTH_PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    KEY_BYTES * 8,
  )
  return bytesToBase64Url(new Uint8Array(bits))
}

/**
 * Derive a 256-bit AES-GCM vault key from a user passphrase and base64url salt
 * using PBKDF2-HMAC-SHA256 (600,000 iterations), returned as base64url.
 */
export async function deriveVaultKey(passphrase: string, saltB64: string): Promise<string> {
  const subtle = ensureSubtle()
  if (typeof passphrase !== 'string' || !passphrase.length) {
    throw new Error('Enter a sync passphrase.')
  }
  const salt = base64UrlToBytes(saltB64)
  const keyMaterial = await subtle.importKey(
    'raw',
    new TextEncoder().encode(passphrase),
    'PBKDF2',
    false,
    ['deriveBits'],
  )
  const bits = await subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    KEY_BYTES * 8,
  )
  return bytesToBase64Url(new Uint8Array(bits))
}

/**
 * Generate a human-readable recovery passphrase:
 * 4 groups of 5 uppercase alphanumeric chars excluding confusing chars (0, O, 1, I).
 */
export function generateRecoveryPassphrase(): string {
  ensureSubtle()
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(20))
  const groups: string[] = []
  for (let g = 0; g < 4; g++) {
    let group = ''
    for (let i = 0; i < 5; i++) {
      group += PASSPHRASE_ALPHABET[bytes[g * 5 + i] & 31]
    }
    groups.push(group)
  }
  return groups.join('-')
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
