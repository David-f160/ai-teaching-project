import React, { createContext, useContext, useEffect, useRef, useState } from 'react'
import { loadProfile, saveProfile, normalizeProfile, defaultProfile, PROFILE_KEY, chooseStrategy } from './lib/profile'
import {
  VAULT_KEY, LEGACY_KEYS_KEY, vaultAvailable, createVault, unlockVault,
  encryptVaultData, legacyKeysToEngines, normalizeEngines,
} from './lib/vault'
import {
  DEFAULT_THEME, applyTheme, loadTheme, saveTheme,
  loadPreviousTheme, savePreviousTheme, normalizeTheme,
} from './lib/theme'

// App store: preferences + learner profile in localStorage, plus the
// encrypted API-key vault. Only vault ciphertext is persisted; the
// passphrase, derived key, and decrypted engines live in memory only.

const PREFS_KEY = 'ai_teaching_preferences'

const defaultPreferences = {
  learningStyle: null,
  // Legacy global engine settings, kept only as defaults when importing
  // old plain keys into the vault. Engines now carry their own settings.
  provider: 'openrouter',
  model: '',
  customBaseUrl: '',
}

function loadPreferences() {
  try {
    const saved = localStorage.getItem(PREFS_KEY)
    return saved ? { ...defaultPreferences, ...JSON.parse(saved) } : defaultPreferences
  } catch {
    return defaultPreferences
  }
}

function readVaultRecord() {
  try {
    const saved = localStorage.getItem(VAULT_KEY)
    return saved ? JSON.parse(saved) : null
  } catch {
    return null
  }
}

function legacyKeyCount() {
  try {
    const saved = localStorage.getItem(LEGACY_KEYS_KEY)
    if (!saved) return 0
    const parsed = JSON.parse(saved)
    return Object.values(parsed || {}).filter((v) => typeof v === 'string' && v.trim()).length
  } catch {
    return 0
  }
}

const StoreContext = createContext(null)

export function StoreProvider({ children }) {
  const [userPreferences, setUserPreferences] = useState(loadPreferences)
  const [profile, setProfileState] = useState(() => {
    const p = loadProfile()
    if (!p.learningStyle) {
      const prefs = loadPreferences()
      if (prefs.learningStyle) p.learningStyle = prefs.learningStyle
    }
    return p
  })

  // Vault session state. `engines` is decrypted data: memory only.
  const [vaultStatus, setVaultStatus] = useState(() => {
    if (!vaultAvailable()) return 'unavailable'
    return readVaultRecord() ? 'locked' : 'none'
  })
  const [engines, setEngines] = useState([])
  const [legacyCount, setLegacyCount] = useState(legacyKeyCount)
  const vaultKeyRef = useRef(null)
  const vaultRecordRef = useRef(readVaultRecord())

  useEffect(() => {
    try { localStorage.setItem(PREFS_KEY, JSON.stringify(userPreferences)) } catch { /* ignore */ }
  }, [userPreferences])

  useEffect(() => { saveProfile(profile) }, [profile])

  // Theme state: design tokens only, saved in localStorage so the look
  // survives reload. No keys/passphrases involved.
  const [theme, setThemeState] = useState(loadTheme)
  const [previousTheme, setPreviousTheme] = useState(loadPreviousTheme)

  useEffect(() => {
    applyTheme(theme)
    saveTheme(theme)
  }, [theme])

  const setTheme = (next) => {
    const clean = normalizeTheme(next)
    setPreviousTheme(theme)
    savePreviousTheme(theme)
    setThemeState(clean)
    return clean
  }

  const undoTheme = () => {
    if (!previousTheme) return
    const current = theme
    setThemeState(previousTheme)
    setPreviousTheme(current)
    savePreviousTheme(current)
  }

  const resetTheme = () => setTheme(DEFAULT_THEME)

  const updatePreferences = (patch) =>
    setUserPreferences((prev) => ({ ...prev, ...patch }))

  const setProfile = (next) =>
    setProfileState((prev) => {
      const value = typeof next === 'function' ? next(prev) : { ...prev, ...next }
      return normalizeProfile(value)
    })

  const resetProfile = () => {
    try { localStorage.removeItem(PROFILE_KEY) } catch { /* ignore */ }
    setProfileState(defaultProfile())
    updatePreferences({ learningStyle: null })
  }

  const setLearningStyle = (learningStyle) => {
    updatePreferences({ learningStyle })
    setProfile((prev) => {
      const next = { ...prev, learningStyle }
      // Quiz result seeds the first teaching strategy for this learner.
      if (!next.currentStrategy) next.currentStrategy = chooseStrategy(next)
      next.lastAdaptation = `learning style set — will start teaching with ${next.currentStrategy.replaceAll('-', ' ')}`
      return next
    })
  }

  // --- Vault actions -------------------------------------------------

  const persistEngines = async (nextEngines) => {
    const clean = normalizeEngines(nextEngines)
    const record = await encryptVaultData(vaultKeyRef.current, vaultRecordRef.current, { engines: clean })
    localStorage.setItem(VAULT_KEY, JSON.stringify(record))
    vaultRecordRef.current = record
    setEngines(clean)
    return clean
  }

  const createVaultAction = async (passphrase) => {
    const { record, key, data } = await createVault(passphrase, { engines: [] })
    localStorage.setItem(VAULT_KEY, JSON.stringify(record))
    vaultRecordRef.current = record
    vaultKeyRef.current = key
    setEngines(data.engines)
    setVaultStatus('unlocked')
    setLegacyCount(legacyKeyCount())
  }

  const unlockVaultAction = async (passphrase) => {
    const record = readVaultRecord()
    const { key, data } = await unlockVault(record, passphrase)
    vaultRecordRef.current = record
    vaultKeyRef.current = key
    setEngines(data.engines)
    setVaultStatus('unlocked')
    setLegacyCount(legacyKeyCount())
  }

  const lockVault = () => {
    vaultKeyRef.current = null
    setEngines([])
    setVaultStatus(readVaultRecord() ? 'locked' : 'none')
  }

  // Deletes ONLY the encrypted vault. Profile/preferences are untouched.
  const resetVault = () => {
    try { localStorage.removeItem(VAULT_KEY) } catch { /* ignore */ }
    vaultKeyRef.current = null
    vaultRecordRef.current = null
    setEngines([])
    setVaultStatus(vaultAvailable() ? 'none' : 'unavailable')
  }

  // Import old plain keys into the unlocked vault, then delete the plain
  // copy so no plaintext key remains in localStorage.
  const importLegacyKeys = async () => {
    let legacy = {}
    try { legacy = JSON.parse(localStorage.getItem(LEGACY_KEYS_KEY) || '{}') } catch { legacy = {} }
    const imported = legacyKeysToEngines(legacy, userPreferences)
    const offset = engines.length
    const shifted = imported.map((e, i) => ({ ...e, priority: offset + i + 1 }))
    await persistEngines([...engines, ...shifted])
    try { localStorage.removeItem(LEGACY_KEYS_KEY) } catch { /* ignore */ }
    setLegacyCount(0)
    return shifted.length
  }

  const discardLegacyKeys = () => {
    try { localStorage.removeItem(LEGACY_KEYS_KEY) } catch { /* ignore */ }
    setLegacyCount(0)
  }

  const saveEngines = async (nextEngines) => {
    if (vaultStatus !== 'unlocked') throw new Error('Vault is locked. Unlock it first.')
    return persistEngines(nextEngines)
  }

  return (
    <StoreContext.Provider
      value={{
        userPreferences, updatePreferences, setLearningStyle, profile, setProfile, resetProfile,
        vaultStatus, engines, legacyCount,
        createVault: createVaultAction, unlockVault: unlockVaultAction,
        lockVault, resetVault, importLegacyKeys, discardLegacyKeys, saveEngines,
        theme, previousTheme, setTheme, undoTheme, resetTheme,
      }}
    >
      {children}
    </StoreContext.Provider>
  )
}

export function useStore() {
  const ctx = useContext(StoreContext)
  if (!ctx) throw new Error('useStore must be used inside <StoreProvider>')
  return ctx
}
