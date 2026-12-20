// Move your classroom to another device: export/import the learner
// notebook + theme as one JSON file. NEVER the vault, API keys, or
// passphrase — those are not read here at all, and import whitelists
// every field through normalizeProfile/normalizeTheme, so even a
// hand-edited file cannot smuggle a key or arbitrary CSS in.
import { normalizeProfile } from './profile.js'
import { normalizeTheme } from './theme.js'

export const BACKUP_TYPE = 'ai-teaching-project-backup'
export const BACKUP_VERSION = 1
export const MAX_BACKUP_BYTES = 512 * 1024

export function createBackup(profile, theme, now = new Date().toISOString()) {
  return {
    type: BACKUP_TYPE,
    version: BACKUP_VERSION,
    appVersion: '1.5.0',
    exportedAt: now,
    note: 'Learner notebook + theme only. No API keys, no vault, no chat transcripts.',
    profile: normalizeProfile(profile),
    theme: theme ? normalizeTheme(theme) : null,
  }
}

export function backupSummary(profile, theme) {
  const p = normalizeProfile(profile)
  return {
    topics: Object.keys(p.topics).length,
    sessions: p.sessions.length,
    strengths: p.strengths.length,
    stuckPoints: p.misconceptions.length,
    learningStyle: p.learningStyle,
    currentTopic: p.currentTopic || null,
    themeName: theme ? normalizeTheme(theme).name : null,
  }
}

// Throws plain-language Errors; never partially applies anything.
export function parseBackup(text) {
  const raw = String(text || '')
  if (!raw.trim()) throw new Error('That file is empty.')
  if (new TextEncoder().encode(raw).length > MAX_BACKUP_BYTES) {
    throw new Error('That file is too big to be a notebook backup (over 512 KB). Nothing was imported.')
  }
  let data
  try { data = JSON.parse(raw) } catch { throw new Error('That file is not valid JSON, so it is not a notebook backup. Nothing was imported.') }
  if (!data || typeof data !== 'object' || data.type !== BACKUP_TYPE) {
    throw new Error('That is not an AI Teaching Project notebook backup. Nothing was imported.')
  }
  if (data.version !== BACKUP_VERSION) {
    throw new Error(`This backup is format v${data.version ?? '?'}, and this site reads v${BACKUP_VERSION}. Nothing was imported.`)
  }
  if (!data.profile || typeof data.profile !== 'object') {
    throw new Error('That backup has no learner notebook in it. Nothing was imported.')
  }
  const profile = normalizeProfile(data.profile)
  const theme = data.theme ? normalizeTheme(data.theme) : null
  return { profile, theme, exportedAt: typeof data.exportedAt === 'string' ? data.exportedAt : null, summary: backupSummary(profile, theme) }
}
