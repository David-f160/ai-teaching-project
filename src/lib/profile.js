// Adaptive learner profile v2. Pure functions, no React, unit-testable.
// Everything lives only in the browser's localStorage. This is the
// teacher's notebook about how THIS student learns: per-topic mastery,
// stuck points, and which teaching strategies actually worked for them.

import { LEARNING_STYLES } from './learning.js'

export const PROFILE_KEY = 'ai_teaching_learner_profile_v1' // same key: v1 migrates in place
export const PROFILE_VERSION = 2

const PACES = ['slow', 'normal', 'fast']
const ORDERS = ['examples-first', 'definition-first']
const STRUCTURES = ['step-by-step', 'big-picture']
const PRACTICE = ['lots', 'few']
const LENGTHS = ['short', 'medium', 'detailed']
const TONES = ['encouraging', 'direct', 'playful']
const MOVES = ['example', 'analogy', 'diagram', 'practice', 'story', 'definition']

export const STRATEGIES = {
  'worked-example': { label: 'worked example', move: 'example', instruction: 'Teach with one concrete worked example first, narrate why each step happens, then generalize.' },
  analogy: { label: 'analogy', move: 'analogy', instruction: 'Teach through a familiar everyday analogy, map each part explicitly, then drop the analogy and use the real terms.' },
  'step-by-step': { label: 'step-by-step', move: 'definition', instruction: 'Break it into tiny numbered steps, one idea per step, and check after the hardest step.' },
  visual: { label: 'visual description', move: 'diagram', instruction: 'Describe/draw it visually: layout, a simple text diagram or table, what each part looks like and where it sits.' },
  'check-question': { label: 'check questions', move: 'practice', instruction: 'Teach by asking: one small question at a time, let them try, then build on their answer.' },
  'definition-first': { label: 'definition first', move: 'definition', instruction: 'Give the precise definition first, unpack each term, then one example to anchor it.' },
  story: { label: 'story', move: 'story', instruction: 'Teach through a short story/scenario with characters, then name the idea the story was carrying.' },
  'hands-on': { label: 'hands-on practice', move: 'practice', instruction: 'Give a tiny thing to try right now, keep theory minimal, and learn from what happens.' },
}
export const STRATEGY_IDS = Object.keys(STRATEGIES)
const STYLE_STRATEGY_BONUS = {
  visual: { visual: 3, 'worked-example': 2, 'step-by-step': 1 },
  auditory: { story: 3, analogy: 2, 'check-question': 1 },
  reading: { 'definition-first': 3, 'step-by-step': 2, 'worked-example': 1 },
  kinesthetic: { 'hands-on': 3, 'worked-example': 2, 'check-question': 1 },
}
const MOVE_TO_STRATEGY = { example: 'worked-example', analogy: 'analogy', diagram: 'visual', practice: 'hands-on', story: 'story', definition: 'definition-first' }

const clampDifficulty = (n) => Math.min(5, Math.max(1, Math.round(Number.isFinite(Number(n)) && n != null && n !== '' ? Number(n) : 2)))
const clampMastery = (n) => Math.min(100, Math.max(0, Math.round(Number(n) || 0)))
const num = (v) => Math.max(0, Math.round(Number(v) || 0))
const KEY_LIKE = /\b(sk-[A-Za-z0-9_-]{8,}|ghp_[A-Za-z0-9]{8,}|AIza[A-Za-z0-9_-]{8,})\b/g
const cleanText = (v, max = 120) => String(v || '').replace(KEY_LIKE, '[removed]').trim().slice(0, max)
const cleanList = (v, max = 20) =>
  Array.isArray(v) ? [...new Set(v.filter((x) => typeof x === 'string').map((x) => cleanText(x)).filter(Boolean))].slice(-max) : []
const validIso = (v) => (typeof v === 'string' && Number.isFinite(Date.parse(v)) ? v : null)
// Local calendar date (YYYY-MM-DD): a 11pm Chicago session belongs to
// that evening, not to tomorrow in UTC. Streaks depend on this.
export function localDateKey(when = new Date().toISOString()) {
  const d = when instanceof Date ? when : new Date(when)
  if (!Number.isFinite(d.getTime())) return null
  const pad = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

function emptyStrategyStats() {
  return Object.fromEntries(STRATEGY_IDS.map((id) => [id, { tried: 0, worked: 0, struggled: 0 }]))
}
function emptyTopic(difficulty = 2) {
  return {
    visits: 0, attempts: 0, successes: 0, struggles: 0,
    mastery: 0, confidence: 0, difficulty: clampDifficulty(difficulty),
    pace: null, lastSeen: null, nextReview: null,
    misconceptions: [], strengths: [], lastStrategy: null, strategyHistory: [], failedStrategies: [],
  }
}

export function defaultProfile() {
  return {
    version: PROFILE_VERSION,
    learningStyle: null,
    pace: 'normal',
    explanation: { order: 'examples-first', structure: 'step-by-step', practice: 'lots', length: 'medium', tone: 'encouraging' },
    difficulty: 2,
    currentTopic: '',
    topics: {},
    strengths: [],
    misconceptions: [],
    whatWorked: Object.fromEntries(MOVES.map((m) => [m, 0])),
    strategyStats: emptyStrategyStats(),
    currentStrategy: null,
    lastStrategy: null,
    consecutiveConfused: 0,
    signals: { 'get-it': 0, confused: 0, 'too-easy': 0, 'too-hard': 0, example: 0, 'quiz-me': 0 },
    checkOutcomes: { asked: 0, landed: 0, struggled: 0 },
    correctStreak: 0,
    sessions: [], // {date, topic, summary, signals} counts only, no transcripts
    lastAdaptation: '',
    updatedAt: null,
  }
}

function normalizeTopic(raw, globalDifficulty, globalStrengths, globalMisconceptions, name) {
  // Whitelist only known fields: junk (or a pasted secret) in saved or
  // imported JSON must never ride along into localStorage.
  const t = emptyTopic(globalDifficulty)
  if (raw && typeof raw === 'object') for (const k of Object.keys(t)) if (k in raw) t[k] = raw[k]
  t.visits = num(t.visits); t.attempts = num(t.attempts)
  t.successes = num(t.successes); t.struggles = num(t.struggles)
  // v1 topics had no mastery: estimate honestly from what v1 recorded.
  if (raw?.mastery == null) {
    t.mastery = globalStrengths.includes(name) ? 70 : globalMisconceptions.includes(name) ? 30 : t.visits ? 45 : 0
    t.attempts = Math.max(t.attempts, t.visits)
  } else t.mastery = clampMastery(t.mastery)
  t.confidence = raw?.confidence == null ? Math.min(80, t.attempts * 20) : clampMastery(t.confidence)
  t.difficulty = clampDifficulty(t.difficulty)
  t.pace = PACES.includes(t.pace) ? t.pace : null
  t.lastSeen = validIso(t.lastSeen)
  t.nextReview = validIso(t.nextReview)
  t.misconceptions = cleanList(t.misconceptions, 10)
  t.strengths = cleanList(t.strengths, 10)
  t.lastStrategy = STRATEGIES[t.lastStrategy] ? t.lastStrategy : null
  t.strategyHistory = Array.isArray(t.strategyHistory) ? t.strategyHistory.filter((s) => STRATEGIES[s]).slice(-6) : []
  t.failedStrategies = Array.isArray(t.failedStrategies) ? [...new Set(t.failedStrategies.filter((s) => STRATEGIES[s]))].slice(-8) : []
  return t
}

export function normalizeProfile(raw) {
  const base = defaultProfile()
  if (!raw || typeof raw !== 'object') return base
  const p = { ...base }
  for (const k of Object.keys(base)) if (k in raw) p[k] = raw[k] // whitelist, see normalizeTopic
  p.version = PROFILE_VERSION
  p.learningStyle = LEARNING_STYLES[p.learningStyle] ? p.learningStyle : null
  p.pace = PACES.includes(p.pace) ? p.pace : 'normal'
  const ex = raw.explanation && typeof raw.explanation === 'object' ? raw.explanation : {}
  p.explanation = {
    order: ORDERS.includes(ex.order) ? ex.order : base.explanation.order,
    structure: STRUCTURES.includes(ex.structure) ? ex.structure : base.explanation.structure,
    practice: PRACTICE.includes(ex.practice) ? ex.practice : base.explanation.practice,
    length: LENGTHS.includes(ex.length) ? ex.length : base.explanation.length,
    tone: TONES.includes(ex.tone) ? ex.tone : base.explanation.tone,
  }
  p.difficulty = clampDifficulty(p.difficulty)
  p.currentTopic = cleanText(p.currentTopic, 120)
  p.strengths = cleanList(raw.strengths)
  p.misconceptions = cleanList(raw.misconceptions)
  p.topics = {}
  if (raw.topics && typeof raw.topics === 'object') {
    const all = []
    for (const [name, t] of Object.entries(raw.topics)) {
      const cleanName = cleanText(name, 80)
      if (cleanName) all.push([cleanName, normalizeTopic(t, p.difficulty, p.strengths, p.misconceptions, cleanName)])
    }
    // Cap at 30, but never drop the topic being studied right now just
    // because it was first created long ago; then keep most recent.
    all.sort((a, b) => (b[0] === p.currentTopic) - (a[0] === p.currentTopic)
      || (Date.parse(b[1].lastSeen || 0) || 0) - (Date.parse(a[1].lastSeen || 0) || 0))
    for (const [name, t] of all.slice(0, 30)) p.topics[name] = t
  }
  // Strategy effectiveness: v2 stats, seeded from v1 whatWorked counts.
  p.strategyStats = emptyStrategyStats()
  if (raw.strategyStats && typeof raw.strategyStats === 'object') {
    for (const id of STRATEGY_IDS) {
      const s = raw.strategyStats[id] || {}
      p.strategyStats[id] = { tried: num(s.tried), worked: num(s.worked), struggled: num(s.struggled) }
    }
  } else if (raw.whatWorked && typeof raw.whatWorked === 'object') {
    for (const [move, n] of Object.entries(raw.whatWorked)) {
      const id = MOVE_TO_STRATEGY[move]
      if (id && num(n)) { p.strategyStats[id].worked += num(n); p.strategyStats[id].tried += num(n) }
    }
  }
  p.whatWorked = Object.fromEntries(MOVES.map((m) => [m, 0]))
  for (const id of STRATEGY_IDS) p.whatWorked[STRATEGIES[id].move] += p.strategyStats[id].worked
  p.currentStrategy = STRATEGIES[p.currentStrategy] ? p.currentStrategy : null
  p.lastStrategy = STRATEGIES[p.lastStrategy] ? p.lastStrategy : null
  p.consecutiveConfused = num(p.consecutiveConfused)
  p.signals = { ...base.signals }
  if (raw.signals && typeof raw.signals === 'object') {
    for (const k of Object.keys(base.signals)) p.signals[k] = num(raw.signals[k])
  }
  const co = raw.checkOutcomes && typeof raw.checkOutcomes === 'object' ? raw.checkOutcomes : {}
  p.checkOutcomes = { asked: num(co.asked), landed: num(co.landed), struggled: num(co.struggled) }
  p.correctStreak = num(p.correctStreak)
  p.sessions = Array.isArray(raw.sessions)
    ? raw.sessions.filter((s) => s && typeof s === 'object').slice(-120).map((s) => ({
        date: /^\d{4}-\d{2}-\d{2}$/.test(s.date || '') && Number.isFinite(Date.parse(s.date)) ? s.date : null,
        topic: cleanText(s.topic, 80),
        summary: cleanText(s.summary, 200),
        signals: num(s.signals),
      }))
    : []
  p.lastAdaptation = cleanText(p.lastAdaptation, 300)
  p.updatedAt = validIso(p.updatedAt)
  return p
}

export function loadProfile(storage = globalThis.localStorage) {
  try {
    const raw = storage?.getItem(PROFILE_KEY)
    return normalizeProfile(raw ? JSON.parse(raw) : null)
  } catch { return defaultProfile() }
}
export function saveProfile(profile, storage = globalThis.localStorage) {
  try { storage?.setItem(PROFILE_KEY, JSON.stringify(normalizeProfile(profile))) } catch { /* session still works */ }
}

const shiftPace = (pace, dir) => PACES[Math.min(2, Math.max(0, PACES.indexOf(pace) + dir))]

const TOPIC_REQUEST = /^(?:please\s+|can you\s+|could you\s+|hey[, ]\s*)?(?:teach me|explain|help me|what is|what are|what'?s|how does|how do|why does|why do|tell me about|i want to learn|learn about|review|continue|switch to|new topic|quiz me on|start|go back to)\b/i
const PREFERENCE_ONLY = /\b(keep it short|shorter|too long|be direct|no fluff|make it fun|playful|slow down|speed up|too fast|too slow|more detail|go deeper)\b/i

// Is this message asking for a (new) topic, as opposed to answering the
// teacher's check question? Answers must NOT become topics in the
// notebook ("the mitochondria makes energy" is an answer, not a subject).
export function isTopicRequest(text) {
  const t = String(text || '').trim()
  return TOPIC_REQUEST.test(t) || /\b(?:confused|stuck|help)\b[^.]*\b(?:about|on|with)\s+\S/i.test(t)
}

export function extractTopic(text) {
  let t = String(text || '').trim().replace(/\s+/g, ' ')
  const stuckOn = t.match(/\b(?:confused|stuck|help)\b[^.]*?\b(?:about|on|with)\s+(.+)$/i)
  if (stuckOn && /^(i'?m|i am|im)\b/i.test(t)) t = stuckOn[1]
  else {
    t = t.replace(/^(please\s+|can you\s+|could you\s+|hey[, ]\s*)+/i, '')
    t = t.replace(/^(new topic\s*:\s*|switch to|go back to|quiz me on|teach me( about)?|explain( to me)?|help me( with| understand)?|what is|what are|what'?s|how does|how do|why does|why do|tell me about|i want to learn( about)?|learn about|review|continue with|continue|start)\s+/i, '')
  }
  t = t.replace(/[?.!]+$/, '').replace(/\s+(please|pls|thanks|thank you)$/i, '').replace(/[?.!]+$/, '').trim()
  if (!t || t.length < 2 || /^(i get it|i don'?t get it|i'?m confused|too easy|too hard|give me an example|quiz me|slow down|speed up|got it|makes sense)\b/i.test(t)) return ''
  return t.slice(0, 80)
}

// --- Strategy choice -------------------------------------------------
export function strategyScore(profile, id) {
  const p = normalizeProfile(profile)
  const s = p.strategyStats[id]
  const effectiveness = (s.worked + 1) / (s.tried + 2) // Laplace-smoothed
  const styleBonus = (STYLE_STRATEGY_BONUS[p.learningStyle]?.[id] || 0) * 0.15
  return effectiveness + styleBonus - s.struggled * 0.05
}
export function rankedStrategies(profile) {
  const p = normalizeProfile(profile)
  return STRATEGY_IDS.map((id) => ({ id, label: STRATEGIES[id].label, ...p.strategyStats[id], score: strategyScore(p, id) }))
    .sort((a, b) => b.score - a.score)
}
// Pick the next teaching strategy. avoid = strategies that just failed /
// were just used, so a reteach is genuinely a different way.
export function chooseStrategy(profile, { avoid = [], prefer = null } = {}) {
  const p = normalizeProfile(profile)
  if (prefer && STRATEGIES[prefer] && !avoid.includes(prefer)) return prefer
  const ranked = rankedStrategies(p).filter((r) => !avoid.includes(r.id))
  if (ranked[0]) return ranked[0].id
  // Everything was avoided (long confused streak): still never hand back
  // the strategy that just failed (avoid[0]) if any alternative exists.
  const all = rankedStrategies(p)
  return (all.find((r) => r.id !== avoid[0]) || all[0]).id
}

function ensureTopic(p, topic) {
  if (!p.topics[topic]) p.topics[topic] = emptyTopic(p.difficulty)
  return p.topics[topic]
}
function scheduleReview(t, nowIso) {
  const days = t.mastery < 40 ? 1 : t.mastery < 70 ? 3 : t.mastery < 90 ? 7 : 14
  const d = new Date(nowIso); if (!Number.isFinite(d.getTime())) return; d.setDate(d.getDate() + days)
  t.nextReview = d.toISOString()
}
export function dueReviews(profile, now = new Date().toISOString()) {
  const p = normalizeProfile(profile)
  const nowMs = Date.parse(now)
  return Object.entries(p.topics)
    .filter(([, t]) => t.nextReview && Date.parse(t.nextReview) <= nowMs && t.mastery < 90)
    .map(([name, t]) => ({ topic: name, mastery: t.mastery, nextReview: t.nextReview, misconceptions: t.misconceptions }))
    .sort((a, b) => a.mastery - b.mastery)
}
export function continueSuggestion(profile, now = new Date().toISOString()) {
  const p = normalizeProfile(profile)
  const due = dueReviews(p, now)
  if (due.length) return { kind: 'review', topic: due[0].topic, mastery: due[0].mastery, reason: `mastery estimate ${due[0].mastery}% and it's due for review` }
  const stuck = Object.entries(p.topics).find(([, t]) => t.misconceptions.length && t.mastery < 60)
  if (stuck) return { kind: 'review', topic: stuck[0], mastery: stuck[1].mastery, reason: `you got stuck on ${stuck[1].misconceptions[0]}` }
  if (p.currentTopic && p.topics[p.currentTopic]) {
    const t = p.topics[p.currentTopic]
    return { kind: 'continue', topic: p.currentTopic, mastery: t.mastery, reason: `last topic, mastery estimate ${t.mastery}%, difficulty ${t.difficulty}/5` }
  }
  return null
}

export function recordTopic(profile, text, now = new Date().toISOString()) {
  const p = normalizeProfile(profile)
  const topic = extractTopic(text)
  if (!topic) return p
  const returning = Boolean(p.topics[topic])
  p.currentTopic = topic
  const t = ensureTopic(p, topic)
  t.visits += 1
  t.lastSeen = now
  if (!returning) { t.difficulty = p.difficulty; t.mastery = Math.max(t.mastery, 20) }
  // Per-topic difficulty/pace resume where this topic left off.
  p.difficulty = t.difficulty
  if (t.pace) p.pace = t.pace
  const avoid = t.misconceptions.length ? [t.lastStrategy, ...t.failedStrategies].filter(Boolean) : []
  p.currentStrategy = chooseStrategy(p, { avoid })
  t.lastStrategy = p.currentStrategy
  if (t.strategyHistory[t.strategyHistory.length - 1] !== p.currentStrategy) {
    t.strategyHistory = [...t.strategyHistory, p.currentStrategy].slice(-6)
  }
  if (returning && t.misconceptions.length) {
    p.lastAdaptation = `welcome back to ${topic} — revisiting where you got stuck (${t.misconceptions[0]}) with ${STRATEGIES[p.currentStrategy].label}, mastery estimate ${t.mastery}%`
  } else if (returning) {
    p.lastAdaptation = `continuing ${topic} at difficulty ${t.difficulty}/5, mastery estimate ${t.mastery}%, teaching with ${STRATEGIES[p.currentStrategy].label}`
  } else {
    p.lastAdaptation = `new topic ${topic} — starting with ${STRATEGIES[p.currentStrategy].label}${p.learningStyle ? ` (fits your ${LEARNING_STYLES[p.learningStyle].name} style)` : ''}, diagnosing first`
  }
  const today = localDateKey(now) || String(now).slice(0, 10)
  const last = p.sessions[p.sessions.length - 1]
  if (!last || last.date !== today || last.topic !== topic) {
    p.sessions = [...p.sessions, { date: today, topic, summary: `Studied ${topic}`, signals: 0 }].slice(-120)
  }
  p.updatedAt = now
  return normalizeProfile(p)
}

export const SIGNALS = {
  'get-it': { label: '✅ I get it', message: 'I get it. What is the next small step?' },
  confused: { label: "😕 I'm confused", message: "I'm confused. Please reteach that a different way, with smaller steps." },
  'too-easy': { label: '⏩ Too easy', message: 'That was too easy. Make it harder and move faster.' },
  'too-hard': { label: '🐢 Too hard', message: 'That was too hard. Slow down, make it easier, and break it into smaller steps.' },
  example: { label: '💡 Give me an example', message: 'Give me a concrete example of that.' },
  'quiz-me': { label: '📝 Quiz me', message: 'Quiz me with one question to check if I really understand.' },
}

function creditStrategy(p, outcome) {
  const id = p.currentStrategy || p.lastStrategy
  if (!id) return null
  const s = p.strategyStats[id]
  s.tried += 1
  if (outcome === 'worked') s.worked += 1
  if (outcome === 'struggled') s.struggled += 1
  return id
}

// Apply a student signal: update mastery, strategy effectiveness, and
// choose the NEXT strategy. Returns { profile, cue, message } where cue
// explains WHY, tied to the actual data.
export function applySignal(profile, signal, now = new Date().toISOString()) {
  const p = normalizeProfile(profile)
  if (!SIGNALS[signal]) return { profile: p, cue: '', message: '' }
  p.signals[signal] += 1
  const topic = p.currentTopic
  const t = topic ? ensureTopic(p, topic) : null
  if (t) { t.attempts += 1; t.lastSeen = now }
  const prevStrategy = p.currentStrategy
  let cue = ''

  switch (signal) {
    case 'get-it': {
      creditStrategy(p, 'worked')
      p.consecutiveConfused = 0
      p.correctStreak += 1
      p.checkOutcomes.landed += 1
      if (t) {
        t.successes += 1
        t.mastery = clampMastery(t.mastery + 15)
        t.confidence = clampMastery(t.confidence + 15)
        t.misconceptions = []
        t.failedStrategies = t.failedStrategies.filter((s) => s !== p.currentStrategy)
        if (!t.strengths.includes(topic)) t.strengths.push(topic)
        scheduleReview(t, now)
      }
      if (topic && !p.strengths.includes(topic)) p.strengths.push(topic)
      p.misconceptions = p.misconceptions.filter((m) => m !== topic && !m.startsWith(`${topic}:`))
      // Keep the winning strategy; level up after a streak.
      if (p.correctStreak >= 2) {
        p.difficulty = clampDifficulty(p.difficulty + 1); p.correctStreak = 0
        cue = `${prevStrategy ? `${STRATEGIES[prevStrategy].label} is working for you, so I'm keeping it and ` : ''}raising difficulty to ${p.difficulty}/5${t ? ` (${topic} mastery estimate ${t.mastery}%)` : ''}`
      } else {
        cue = `${prevStrategy ? `${STRATEGIES[prevStrategy].label} landed — keeping that approach, ` : ''}next small step${t ? ` (${topic} mastery estimate ${t.mastery}%)` : ''}`
      }
      break
    }
    case 'confused': {
      creditStrategy(p, 'struggled')
      p.consecutiveConfused += 1
      p.correctStreak = 0
      p.checkOutcomes.struggled += 1
      p.pace = shiftPace(p.pace, -1)
      p.difficulty = clampDifficulty(p.difficulty - 1)
      p.explanation.order = 'examples-first'
      p.explanation.structure = 'step-by-step'
      p.explanation.length = 'short'
      p.explanation.tone = 'encouraging'
      const stuck = topic ? `${topic}: core idea` : ''
      if (t) {
        t.struggles += 1
        t.mastery = clampMastery(t.mastery - 12)
        t.confidence = clampMastery(t.confidence - 10)
        if (stuck && !t.misconceptions.includes(stuck)) t.misconceptions.push(stuck)
        scheduleReview(t, now)
      }
      if (stuck && !p.misconceptions.includes(stuck)) p.misconceptions.push(stuck)
      // Never reteach the same way: avoid current + recent strategies.
      if (t && prevStrategy && !t.failedStrategies.includes(prevStrategy)) t.failedStrategies.push(prevStrategy)
      const avoid = [prevStrategy, ...(t?.failedStrategies || []), ...(t?.strategyHistory.slice(-3) || [])].filter(Boolean)
      p.currentStrategy = chooseStrategy(p, { avoid })
      cue = `${prevStrategy ? `${STRATEGIES[prevStrategy].label} didn't land${p.consecutiveConfused > 1 ? ` (${p.consecutiveConfused}× in a row)` : ''}, so switching to ${STRATEGIES[p.currentStrategy].label}` : `switching to ${STRATEGIES[p.currentStrategy].label}`}, ${p.pace} pace, smaller steps, difficulty ${p.difficulty}/5${t ? ` (${topic} mastery estimate ${t.mastery}%)` : ''}`
      break
    }
    case 'too-easy': {
      creditStrategy(p, 'worked')
      p.consecutiveConfused = 0
      p.pace = shiftPace(p.pace, 1)
      p.difficulty = clampDifficulty(p.difficulty + 1)
      p.explanation.length = p.explanation.length === 'short' ? 'medium' : 'detailed'
      if (t) { t.successes += 1; t.mastery = clampMastery(t.mastery + 10); t.confidence = clampMastery(t.confidence + 10); scheduleReview(t, now) }
      cue = `that was too easy — moving ${p.pace}, difficulty ${p.difficulty}/5, less hand-holding${t ? ` (${topic} mastery estimate ${t.mastery}%)` : ''}`
      break
    }
    case 'too-hard': {
      creditStrategy(p, 'struggled')
      p.consecutiveConfused += 1
      p.correctStreak = 0
      p.pace = shiftPace(p.pace, -1)
      p.difficulty = clampDifficulty(p.difficulty - 1)
      p.explanation.structure = 'step-by-step'
      p.explanation.length = 'short'
      if (t) { t.struggles += 1; t.mastery = clampMastery(t.mastery - 8); scheduleReview(t, now) }
      if (t && prevStrategy && !t.failedStrategies.includes(prevStrategy)) t.failedStrategies.push(prevStrategy)
      const avoid = [prevStrategy, ...(t?.failedStrategies || [])].filter(Boolean)
      p.currentStrategy = chooseStrategy(p, { avoid })
      cue = `slowing to ${p.pace} pace, difficulty ${p.difficulty}/5, shorter chunks${prevStrategy ? `, switching from ${STRATEGIES[prevStrategy].label} to ${STRATEGIES[p.currentStrategy].label}` : ''}`
      break
    }
    case 'example': {
      p.explanation.order = 'examples-first'
      p.currentStrategy = 'worked-example'
      cue = 'you learn from concrete examples — switching to a worked example and remembering that preference'
      break
    }
    case 'quiz-me': {
      p.explanation.practice = 'lots'
      p.checkOutcomes.asked += 1
      p.currentStrategy = 'check-question'
      cue = 'checking understanding with one question — remembering you like practice questions'
      break
    }
  }

  if (t) {
    t.difficulty = p.difficulty
    t.pace = p.pace
    t.lastStrategy = p.currentStrategy
    if (p.currentStrategy) t.strategyHistory = [...t.strategyHistory, p.currentStrategy].slice(-6)
  }
  p.lastStrategy = prevStrategy || p.lastStrategy
  const session = p.sessions[p.sessions.length - 1]
  if (session) session.signals += 1
  p.lastAdaptation = cue
  p.updatedAt = now
  return { profile: normalizeProfile(p), cue, message: SIGNALS[signal].message }
}

export function learnFromMessage(profile, text, now = new Date().toISOString()) {
  const t = String(text || '').toLowerCase()
  const before = normalizeProfile(profile)
  // Only an explicit topic request (or the very first substantive
  // message) creates/switches a topic. Check-question answers and
  // preference tweaks stay on the current topic instead of corrupting
  // the notebook with a new "topic" per sentence.
  const mayBeTopic = isTopicRequest(text) || (!before.currentTopic && !PREFERENCE_ONLY.test(t))
  let p = mayBeTopic ? recordTopic(before, text, now) : before
  if (/\b(i don'?t get it|i'?m confused|confusing|lost me|huh\?|doesn'?t make sense)\b/.test(t)) {
    p = applySignal(p, 'confused', now).profile
  } else if (/\b(i get it|makes sense|got it|that helps|ohh+ i see)\b/.test(t)) {
    p = applySignal(p, 'get-it', now).profile
  } else if (/\b(example|analogy|like what)\b/.test(t)) {
    p = applySignal(p, 'example', now).profile
  }
  if (/\b(slow down|too fast)\b/.test(t)) p.pace = shiftPace(p.pace, -1)
  if (/\b(speed up|too slow|skip ahead)\b/.test(t)) p.pace = shiftPace(p.pace, 1)
  if (/\b(shorter|keep it short|too long|less words)\b/.test(t)) { p.explanation.length = 'short'; p.lastAdaptation = 'keeping explanations short — remembered' }
  if (/\b(more detail|explain more|go deeper|longer)\b/.test(t)) { p.explanation.length = 'detailed'; p.lastAdaptation = 'going more detailed — remembered' }
  if (/\b(be direct|just tell me|no fluff)\b/.test(t)) { p.explanation.tone = 'direct'; p.lastAdaptation = 'being direct, no fluff — remembered' }
  if (/\b(make it fun|funny|playful)\b/.test(t)) { p.explanation.tone = 'playful'; p.lastAdaptation = 'keeping it playful — remembered' }
  if (!p.currentStrategy) p.currentStrategy = chooseStrategy(p)
  return normalizeProfile(p)
}

// Remove one learned item (user control). kind: topic|strength|misconception
export function removeLearnedItem(profile, kind, value) {
  const p = normalizeProfile(profile)
  if (kind === 'topic') {
    delete p.topics[value]
    if (p.currentTopic === value) p.currentTopic = ''
    p.strengths = p.strengths.filter((s) => s !== value)
    p.misconceptions = p.misconceptions.filter((m) => m !== value && !m.startsWith(`${value}:`))
  } else if (kind === 'strength') {
    p.strengths = p.strengths.filter((s) => s !== value)
    for (const t of Object.values(p.topics)) t.strengths = t.strengths.filter((s) => s !== value)
  } else if (kind === 'misconception') {
    p.misconceptions = p.misconceptions.filter((m) => m !== value)
    for (const t of Object.values(p.topics)) t.misconceptions = t.misconceptions.filter((m) => m !== value)
  }
  return normalizeProfile(p)
}

export function adaptationSummary(profile) {
  const p = normalizeProfile(profile)
  const bits = []
  if (p.learningStyle) bits.push(`${LEARNING_STYLES[p.learningStyle].name} style`)
  if (p.currentStrategy) bits.push(`teaching with ${STRATEGIES[p.currentStrategy].label}`)
  bits.push(`${p.pace} pace`, p.explanation.order, ...(p.currentStrategy === 'step-by-step' ? [] : [p.explanation.structure]), `${p.explanation.length} explanations`, `difficulty ${p.difficulty}/5`)
  const t = p.topics[p.currentTopic]
  if (p.currentTopic) bits.push(`topic: ${p.currentTopic}${t ? ` (mastery estimate ${t.mastery}%)` : ''}`)
  return `Adapting: ${bits.join(' · ')}`
}

export function buildAdaptiveSystemPrompt(profile, now = new Date().toISOString()) {
  const p = normalizeProfile(profile)
  const style = LEARNING_STYLES[p.learningStyle]
  const strategyId = p.currentStrategy || chooseStrategy(p)
  const strategy = STRATEGIES[strategyId]
  const topic = p.topics[p.currentTopic]
  const ranked = rankedStrategies(p).filter((r) => r.tried > 0)
  const due = dueReviews(p, now)
  const lines = [
    'You are an adaptive teacher bot. Your job is not to dump information — it is to find out how THIS student learns, teach in a way that lands, check it landed, and change approach when it does not.',
    '',
    'TEACHING LOOP — follow it every reply:',
    '1. New topic: diagnose first with one short question about what they already know (skip if they clearly told you). Returning topic with a stuck point: revisit that stuck point before new material.',
    `2. Teach ONE small chunk using this strategy, chosen from what has worked for this student: ${strategy.label}. ${strategy.instruction}`,
    `3. Pace: ${p.pace}. Order: ${p.explanation.order}. Structure: ${p.explanation.structure}. Practice: ${p.explanation.practice}. Explanation length: ${p.explanation.length}. Tone: ${p.explanation.tone}. Difficulty: ${p.difficulty}/5.`,
    style ? `4. Learning style: ${style.name}. ${style.tutorInstruction}` : '4. Learning style not known yet — vary approach and notice what the student responds to.',
    '5. End most replies with exactly ONE check question. One question at a time, never a list.',
    '6. Wrong/confused: do NOT repeat the same explanation. The website will switch strategy; reteach genuinely differently, smaller steps, name the likely misconception gently.',
    '7. Right/too easy: brief praise, raise difficulty a little, move faster, build on it.',
    '8. If you do not know something, say so honestly.',
    '',
    'LEARNER MODEL (from their browser, estimates from their signals — not grades):',
    `- Current topic: ${p.currentTopic || 'none yet'}${topic ? ` — mastery estimate ${topic.mastery}%, confidence ${topic.confidence}%, attempts ${topic.attempts}, successes ${topic.successes}, struggles ${topic.struggles}, topic difficulty ${topic.difficulty}/5` : ''}`,
    `- Topics: ${Object.entries(p.topics).map(([n, t]) => `${n} (${t.mastery}%)`).join(', ') || 'none yet'}`,
    `- Strengths: ${p.strengths.join(', ') || 'not recorded yet'}`,
    `- Stuck points / misconceptions: ${p.misconceptions.join(', ') || 'not recorded yet'}`,
    `- Strategy effectiveness for this student: ${ranked.map((r) => `${r.label} worked ${r.worked}/${r.tried}`).join(', ') || 'no data yet — this reply is a test of ' + strategy.label}`,
    `- Check questions so far: ${p.checkOutcomes.landed} landed, ${p.checkOutcomes.struggled} struggled`,
    due.length ? `- Due for spaced review: ${due.map((d) => `${d.topic} (${d.mastery}%)`).join(', ')} — offer a quick review if it fits.` : '- Nothing due for review right now.',
    '',
    'Optional: if this exchange taught you something durable, end with one line exactly like:',
    'PROFILE_UPDATE: {"topic":"fractions","strengths":["adding fractions"],"misconceptions":["fractions: common denominators"],"strategyWorked":"worked-example","checkOutcome":"landed","pace":"slow","difficulty":2,"length":"short","tone":"encouraging"}',
    'Only changed fields. strategyWorked/strategyStruggled must be one of: ' + STRATEGY_IDS.join(', ') + '. The website reads and hides that line. Never mention it.',
  ]
  return lines.join('\n')
}

// Defensive parse of PROFILE_UPDATE. Always strips the line (even
// malformed), validates/clamps everything, strips key-like strings.
export function applyStructuredUpdate(replyText, profile, now = new Date().toISOString()) {
  const text = String(replyText || '')
  const match = text.match(/PROFILE_UPDATE:\s*(\{[^\n]*\})/)
  const stripped = text.replace(/PROFILE_UPDATE:[^\n]*/g, '').trim()
  if (!match) return { text: stripped || text, profile: normalizeProfile(profile) }
  try {
    const data = JSON.parse(match[1])
    const p = normalizeProfile(profile)
    const topicName = cleanText(data.topic, 80) || p.currentTopic
    const t = topicName ? ensureTopic(p, topicName) : null
    if (Array.isArray(data.strengths)) {
      const clean = cleanList(data.strengths, 5)
      p.strengths = cleanList([...p.strengths, ...clean])
      if (t) t.strengths = cleanList([...t.strengths, ...clean], 10)
    }
    if (Array.isArray(data.misconceptions)) {
      const clean = cleanList(data.misconceptions, 5)
      p.misconceptions = cleanList([...p.misconceptions, ...clean])
      if (t) t.misconceptions = cleanList([...t.misconceptions, ...clean], 10)
    }
    const worked = STRATEGIES[data.strategyWorked] ? data.strategyWorked : MOVE_TO_STRATEGY[data.whatWorked]
    const struggled = STRATEGIES[data.strategyStruggled] ? data.strategyStruggled : null
    if (worked) { p.strategyStats[worked].tried += 1; p.strategyStats[worked].worked += 1 }
    if (struggled) { p.strategyStats[struggled].tried += 1; p.strategyStats[struggled].struggled += 1 }
    if (data.checkOutcome === 'landed') { p.checkOutcomes.landed += 1; if (t) { t.successes += 1; t.mastery = clampMastery(t.mastery + 10) } }
    if (data.checkOutcome === 'struggled') { p.checkOutcomes.struggled += 1; if (t) { t.struggles += 1; t.mastery = clampMastery(t.mastery - 8) } }
    if (t && (data.checkOutcome || data.strengths || data.misconceptions)) { t.attempts += 1; t.lastSeen = now; scheduleReview(t, now) }
    if (PACES.includes(data.pace)) p.pace = data.pace
    if (data.difficulty != null) p.difficulty = clampDifficulty(data.difficulty)
    if (ORDERS.includes(data.order)) p.explanation.order = data.order
    if (STRUCTURES.includes(data.structure)) p.explanation.structure = data.structure
    if (LENGTHS.includes(data.length)) p.explanation.length = data.length
    if (TONES.includes(data.tone)) p.explanation.tone = data.tone
    p.lastAdaptation = 'updated my notebook from your last answer'
    p.updatedAt = now
    return { text: stripped || 'Okay — noted.', profile: normalizeProfile(p) }
  } catch {
    return { text: stripped || 'Okay — noted.', profile: normalizeProfile(profile) }
  }
}

const DEMO_STRATEGY_BODY = {
  'worked-example': (topic) => `Worked example first: picture one concrete case of ${topic}, watch what happens step by step, and notice the pattern — a real engine would pick a case matched to your life. The pattern you spot IS the idea.`,
  analogy: (topic) => `Analogy time: ${topic} is like a familiar everyday thing with parts that map one-to-one. A real engine would choose the analogy; the trick is seeing which part does which job.`,
  'step-by-step': (topic) => `Tiny steps, one at a time:\n1. The first small piece of ${topic}.\n2. What it connects to.\n3. Only then the next piece. We stop whenever a step feels shaky.`,
  visual: (topic) => `Picture it: imagine ${topic} laid out in front of you — parts on the left, parts on the right, arrows showing what affects what. A real engine would describe that picture in detail for you.`,
  'check-question': (topic) => `Learning by answering: I'll ask, you try, we build on it. First try — what do you think is the most important part of ${topic}, and why?`,
  'definition-first': (topic) => `Definition first, precisely: ${topic} means one specific thing, and each word in that definition matters. A real engine would give the exact definition, unpack it, then anchor it with an example.`,
  story: (topic) => `Story version: imagine a character who runs into ${topic} in real life, tries the obvious thing, and discovers how it actually works. The story carries the idea.`,
  'hands-on': (topic) => `Hands-on: try a tiny version of ${topic} right now — the smallest possible experiment — and notice what happens. Doing beats reading for you, so we start there.`,
}

// Scripted demo that demonstrates the same adaptive loop. NOT a real AI.
// Same question + different learner profile => visibly different teaching.
export function demoAdaptiveReply(message, profile, signal = null) {
  const p = normalizeProfile(profile)
  const topic = p.currentTopic || extractTopic(message) || 'that topic'
  const t = p.topics[topic]
  const strategyId = p.currentStrategy || chooseStrategy(p)
  const strategy = STRATEGIES[strategyId]
  const style = LEARNING_STYLES[p.learningStyle]
  const head = '[Demo mode — not a real AI]'
  let body
  if (signal === 'confused' || signal === 'too-hard') {
    body = `Okay — different way, not the same explanation again. Switching to ${strategy.label}, smaller steps, difficulty ${p.difficulty}/5${t?.misconceptions.length ? `. The stuck point I'm watching: ${t.misconceptions[t.misconceptions.length - 1]}` : ''}.\n\n${DEMO_STRATEGY_BODY[strategyId](topic)}\n\nCheck: in your own words, what's the first tiny piece?`
  } else if (signal === 'get-it' || signal === 'too-easy') {
    body = `Nice — ${strategy.label} is working for you, so I'll remember that and keep using it. Difficulty ${p.difficulty}/5${t ? `, ${topic} mastery estimate ${t.mastery}%` : ''}. Next chunk builds right on what just landed.\n\nCheck: want a harder question on ${topic}, or the next part?`
  } else if (signal === 'example') {
    body = `${DEMO_STRATEGY_BODY['worked-example'](topic)}\n\nCheck: does seeing a concrete case first make ${topic} clearer? Tap "I get it" and I'll learn that examples work for you.`
  } else if (signal === 'quiz-me') {
    body = `One question, difficulty ${p.difficulty}/5${t ? ` (your ${topic} mastery estimate is ${t.mastery}%)` : ''}: what is the main idea of ${topic}, in one sentence, in your own words?\n\n(Tap "I get it" or "I'm confused" after — your answer updates what I've learned about you, even in demo mode.)`
  } else if (t && t.visits > 1 && t.misconceptions.length) {
    body = `Welcome back to ${topic}. Last time you got stuck on: ${t.misconceptions.join(', ')}. Mastery estimate ${t.mastery}%, so we revisit that first — with ${strategy.label} this time${style ? `, your ${style.name} style` : ''}.\n\n${DEMO_STRATEGY_BODY[strategyId](topic)}\n\nCheck: does that stuck point feel any clearer now?`
  } else if (t && t.visits > 1) {
    body = `Continuing ${topic} where we left off — mastery estimate ${t.mastery}%, difficulty ${t.difficulty}/5, teaching with ${strategy.label} because that's what's worked for you.\n\n${DEMO_STRATEGY_BODY[strategyId](topic)}\n\nCheck: ready for the next chunk, or review the last one first?`
  } else {
    body = `Let's learn ${topic}${style ? ` in your ${style.name} style` : ''}, starting with ${strategy.label}.\n\nFirst, diagnose: what do you already know about ${topic}, even a little? That tells me where to start so I don't teach too easy or too hard — and your answer starts teaching me how YOU learn.`
  }
  return [head, '', body, '', adaptationSummary(p), '', 'Add your own free API key in the vault — the key is the engine that makes this a real AI teacher. The learning loop above works either way.'].join('\n')
}

// --- Today: streak + review queue ------------------------------------
// Honest counts from recorded session dates only. A streak ending
// yesterday still counts (today is not over); anything older is 0.
export function studyStreak(profile, now = new Date().toISOString()) {
  const p = normalizeProfile(profile)
  const days = [...new Set(p.sessions.map((s) => s.date).filter(Boolean))].sort()
  const today = localDateKey(now)
  const dayMs = 86400000
  const toMs = (k) => Date.parse(`${k}T00:00:00Z`)
  let streak = 0
  if (days.length && today) {
    let cursor = toMs(days[days.length - 1])
    if (toMs(today) - cursor <= dayMs) {
      const set = new Set(days.map(toMs))
      while (set.has(cursor)) { streak += 1; cursor -= dayMs }
    }
  }
  return {
    streak,
    studiedToday: days.includes(today),
    totalDays: days.length,
    lastDate: days[days.length - 1] || null,
    topicsStudied: Object.keys(p.topics).length,
  }
}

// One ordered "what should I do next?" list: due spaced reviews first
// (weakest first), then stuck topics, then continuing where you left
// off. Deduped; each item carries the exact chat prompt to start it.
export function reviewQueue(profile, now = new Date().toISOString(), limit = 5) {
  const p = normalizeProfile(profile)
  const seen = new Set()
  const queue = []
  const push = (item) => { if (!seen.has(item.topic)) { seen.add(item.topic); queue.push(item) } }
  for (const d of dueReviews(p, now)) {
    const overdue = Math.max(0, Math.floor((Date.parse(now) - Date.parse(d.nextReview)) / 86400000))
    push({ topic: d.topic, kind: 'review', mastery: d.mastery,
      reason: `due for review${overdue ? ` (${overdue} day${overdue === 1 ? '' : 's'} overdue)` : ''} · mastery estimate ${d.mastery}%`,
      prompt: `Review ${d.topic}` })
  }
  for (const [name, t] of Object.entries(p.topics).sort((a, b) => a[1].mastery - b[1].mastery)) {
    if (t.misconceptions.length && t.mastery < 60) {
      push({ topic: name, kind: 'stuck', mastery: t.mastery,
        reason: `you got stuck on ${t.misconceptions[0]} · mastery estimate ${t.mastery}%`,
        prompt: `Teach me about ${name}` })
    }
  }
  const t = p.topics[p.currentTopic]
  if (p.currentTopic && t) {
    push({ topic: p.currentTopic, kind: 'continue', mastery: t.mastery,
      reason: `where you left off · difficulty ${t.difficulty}/5 · mastery estimate ${t.mastery}%`,
      prompt: `Teach me about ${p.currentTopic}` })
  }
  return queue.slice(0, Math.max(0, limit))
}
