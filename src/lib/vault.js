// Encrypted API-key vault for this teaching website only.
//
// How it works, in plain words: your passphrase is stretched with PBKDF2
// into an AES-GCM key. Your engines (including their API keys) are
// encrypted with that key, and ONLY the ciphertext plus the salt/IV/
// iteration count needed to decrypt it are saved in localStorage.
// The passphrase, the derived key, and the decrypted engines live in
// memory only for the current page session — reload or lock and they
// are gone until you type the passphrase again. Nothing here can recover
// a forgotten passphrase; resetting deletes the encrypted vault.

export const VAULT_KEY = 'ai_teaching_vault_v1'
export const LEGACY_KEYS_KEY = 'api_keys'
export const DEFAULT_ITERATIONS = 210000

export class VaultError extends Error {}

export function vaultAvailable(cryptoImpl = globalThis.crypto) {
  if (!cryptoImpl?.subtle || typeof cryptoImpl.getRandomValues !== 'function') return false
  // WebCrypto requires a secure context (https, localhost, or file:// in
  // most browsers). If the page says it is not secure, subtle may exist
  // in name only — treat it as unavailable and say so honestly.
  if (typeof globalThis.window !== 'undefined' && globalThis.window.isSecureContext === false) return false
  return true
}

const UNAVAILABLE =
  'Encrypted vault unavailable here: this browser is not giving the page WebCrypto (it needs a secure context — https, localhost, or opening the file directly in a modern browser). Demo mode still works, but keys cannot be saved safely on this page.'

function requireCrypto(cryptoImpl) {
  if (!vaultAvailable(cryptoImpl)) throw new VaultError(UNAVAILABLE)
  return cryptoImpl
}

export function bytesToBase64(bytes) {
  let binary = ''
  const chunk = 0x8000
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk))
  }
  return btoa(binary)
}

export function base64ToBytes(text) {
  const binary = atob(String(text || ''))
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i)
  return bytes
}

async function deriveKey(passphrase, salt, iterations, cryptoImpl) {
  const material = await cryptoImpl.subtle.importKey(
    'raw',
    new TextEncoder().encode(String(passphrase)),
    'PBKDF2',
    false,
    ['deriveKey'],
  )
  return cryptoImpl.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  )
}

export function normalizeEngine(engine, index = 0) {
  const e = engine && typeof engine === 'object' ? engine : {}
  const priority = Number(e.priority)
  return {
    id: String(e.id || `engine-${index + 1}`),
    name: String(e.name || `Engine ${index + 1}`).slice(0, 80),
    provider: String(e.provider || 'openrouter'),
    model: String(e.model || '').slice(0, 200),
    baseUrl: String(e.baseUrl || '').slice(0, 300),
    priority: Number.isFinite(priority) ? Math.round(priority) : index + 1,
    apiKey: String(e.apiKey || ''),
  }
}

export function normalizeEngines(engines) {
  return (Array.isArray(engines) ? engines : [])
    .map((e, i) => normalizeEngine(e, i))
    .filter((e) => e.apiKey)
}

// Rotation order: lowest priority number first; name breaks ties so the
// order is stable and predictable.
export function sortEngines(engines) {
  return [...normalizeEngines(engines)].sort(
    (a, b) => a.priority - b.priority || a.name.localeCompare(b.name),
  )
}

export function newEngineId(cryptoImpl = globalThis.crypto) {
  if (cryptoImpl?.randomUUID) return cryptoImpl.randomUUID()
  return `engine-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
}

// Convert the old plain {name: key} localStorage format into engines,
// using the old global provider/model settings as their defaults.
export function legacyKeysToEngines(legacy, prefs = {}, cryptoImpl = globalThis.crypto) {
  if (!legacy || typeof legacy !== 'object') return []
  return Object.entries(legacy)
    .filter(([, key]) => typeof key === 'string' && key.trim())
    .map(([name, apiKey], i) => ({
      id: newEngineId(cryptoImpl),
      name: String(name).slice(0, 80) || `Imported key ${i + 1}`,
      provider: prefs.provider || 'openrouter',
      model: prefs.model || '',
      baseUrl: prefs.provider === 'custom' ? prefs.customBaseUrl || '' : '',
      priority: i + 1,
      apiKey: apiKey.trim(),
    }))
}

async function encryptPayload(key, recordParams, data, cryptoImpl) {
  const iv = cryptoImpl.getRandomValues(new Uint8Array(12))
  const plaintext = new TextEncoder().encode(JSON.stringify(data))
  const ciphertext = await cryptoImpl.subtle.encrypt({ name: 'AES-GCM', iv }, key, plaintext)
  return {
    v: 1,
    kdf: 'PBKDF2',
    hash: 'SHA-256',
    iterations: recordParams.iterations,
    salt: recordParams.salt,
    iv: bytesToBase64(iv),
    ciphertext: bytesToBase64(new Uint8Array(ciphertext)),
  }
}

// Create a brand-new vault. Returns { record, key, data } — persist only
// `record`; keep `key` in memory for re-encrypting after edits.
export async function createVault(passphrase, initialData = { engines: [] }, options = {}) {
  const cryptoImpl = requireCrypto(options.cryptoImpl || globalThis.crypto)
  if (!passphrase || String(passphrase).length < 8) {
    throw new VaultError('Pick a vault passphrase of at least 8 characters.')
  }
  const iterations = options.iterations || DEFAULT_ITERATIONS
  const salt = cryptoImpl.getRandomValues(new Uint8Array(16))
  const key = await deriveKey(passphrase, salt, iterations, cryptoImpl)
  const data = { engines: normalizeEngines(initialData?.engines) }
  const record = await encryptPayload(
    key,
    { iterations, salt: bytesToBase64(salt) },
    data,
    cryptoImpl,
  )
  return { record, key, data }
}

// Unlock an existing vault record. Wrong passphrase throws VaultError and
// changes nothing — the stored ciphertext is untouched.
export async function unlockVault(record, passphrase, options = {}) {
  const cryptoImpl = requireCrypto(options.cryptoImpl || globalThis.crypto)
  if (!record?.salt || !record?.iv || !record?.ciphertext) {
    throw new VaultError('That saved vault looks damaged or incomplete. You can reset it and add your keys again.')
  }
  const key = await deriveKey(
    passphrase,
    base64ToBytes(record.salt),
    record.iterations || DEFAULT_ITERATIONS,
    cryptoImpl,
  )
  let plaintext
  try {
    plaintext = await cryptoImpl.subtle.decrypt(
      { name: 'AES-GCM', iv: base64ToBytes(record.iv) },
      key,
      base64ToBytes(record.ciphertext),
    )
  } catch {
    throw new VaultError('Wrong passphrase — the vault stayed locked and nothing was changed. Try again, or reset the vault if you forgot it.')
  }
  let data
  try {
    data = JSON.parse(new TextDecoder().decode(plaintext))
  } catch {
    throw new VaultError('The vault decrypted but its contents were unreadable. You can reset it and add your keys again.')
  }
  return { key, data: { engines: normalizeEngines(data?.engines) } }
}

// Re-encrypt updated data with the already-derived session key.
// A fresh random IV is used every save.
export async function encryptVaultData(key, record, data, options = {}) {
  const cryptoImpl = requireCrypto(options.cryptoImpl || globalThis.crypto)
  if (!key || !record?.salt) throw new VaultError('Vault is locked. Unlock it first.')
  return encryptPayload(
    key,
    { iterations: record.iterations || DEFAULT_ITERATIONS, salt: record.salt },
    { engines: normalizeEngines(data?.engines) },
    cryptoImpl,
  )
}
