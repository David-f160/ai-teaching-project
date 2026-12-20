import test from 'node:test'
import assert from 'node:assert/strict'
import {
  defaultProfile, normalizeProfile, learnFromMessage, applySignal, extractTopic,
  isTopicRequest, chooseStrategy, STRATEGY_IDS, studyStreak, reviewQueue, localDateKey,
} from '../src/lib/profile.js'
import { createBackup, parseBackup } from '../src/lib/backup.js'
import { DEFAULT_THEME } from '../src/lib/theme.js'
import { capConversation, redactSecrets, sendChat } from '../src/lib/chatApi.js'

test('check-question answers stay on topic; explicit requests switch', () => {
  let p = learnFromMessage(defaultProfile(), 'teach me about fractions')
  p = learnFromMessage(p, 'the denominator is the bottom number')
  p = learnFromMessage(p, 'keep it short')
  assert.deepEqual(Object.keys(p.topics), ['fractions'])
  assert.equal(p.currentTopic, 'fractions')
  p = learnFromMessage(p, 'Can you teach me about gravity please?')
  assert.equal(p.currentTopic, 'gravity')
  assert.equal(isTopicRequest('the bottom number'), false)
  assert.equal(extractTopic("I'm confused about black holes"), 'black holes')
  assert.equal(extractTopic('quiz me on the water cycle'), 'the water cycle')
  assert.equal(extractTopic('new topic: magnets'), 'magnets')
})

test('normalize whitelists fields and drops secrets/junk dates', () => {
  const p = normalizeProfile({
    ...defaultProfile(), apiKey: 'sk-shouldnotsurvive123', vault: { x: 1 },
    currentTopic: 'x', topics: { x: { mastery: 50, apiKey: 'sk-nope123456', lastSeen: 'not a date', nextReview: 'junk' } },
  })
  assert.equal('apiKey' in p, false); assert.equal('vault' in p, false)
  assert.equal('apiKey' in p.topics.x, false)
  assert.equal(p.topics.x.lastSeen, null); assert.equal(p.topics.x.nextReview, null)
  assert.ok(!JSON.stringify(p).includes('shouldnotsurvive'))
})

test('topic cap never drops the current topic', () => {
  const topics = { current: { mastery: 40, lastSeen: '2026-01-01T00:00:00.000Z' } }
  for (let i = 0; i < 35; i++) topics[`t${i}`] = { mastery: 50, lastSeen: `2026-12-${String((i % 28) + 1).padStart(2, '0')}T00:00:00.000Z` }
  const p = normalizeProfile({ ...defaultProfile(), currentTopic: 'current', topics })
  assert.ok(p.topics.current); assert.equal(Object.keys(p.topics).length, 30)
})

test('confused streak never reteaches the just-failed strategy, even when all avoided', () => {
  assert.notEqual(chooseStrategy(defaultProfile(), { avoid: STRATEGY_IDS }), STRATEGY_IDS[0])
  let p = learnFromMessage(defaultProfile(), 'teach me about fractions')
  for (let i = 0; i < 12; i++) {
    const before = p.currentStrategy
    p = applySignal(p, 'confused').profile
    assert.notEqual(p.currentStrategy, before)
  }
})

test('streak: today/yesterday count, gaps reset, local date key', () => {
  const mk = (dates) => normalizeProfile({ ...defaultProfile(), sessions: dates.map((date) => ({ date, topic: 'x', summary: 'Studied x', signals: 0 })) })
  // Midday UTC keeps the local date unambiguous in most test timezones;
  // derive "today" the same way the code does.
  const now = new Date(); now.setHours(12, 0, 0, 0)
  const key = (offset) => { const d = new Date(now); d.setDate(d.getDate() + offset); return localDateKey(d) }
  assert.equal(studyStreak(mk([key(-2), key(-1), key(0)]), now.toISOString()).streak, 3)
  assert.equal(studyStreak(mk([key(-2), key(-1)]), now.toISOString()).streak, 2) // today not over
  assert.equal(studyStreak(mk([key(-5), key(-4)]), now.toISOString()).streak, 0)
  assert.equal(studyStreak(mk([key(0), key(0)]), now.toISOString()).totalDays, 1)
})

test('review queue: due first, then stuck, then continue, deduped with prompts', () => {
  const p = normalizeProfile({ ...defaultProfile(), currentTopic: 'gravity', topics: {
    fractions: { mastery: 30, nextReview: '2026-12-10T00:00:00.000Z', misconceptions: ['fractions: core idea'] },
    magnets: { mastery: 45, misconceptions: ['magnets: poles'] },
    gravity: { mastery: 70, difficulty: 3 },
    mastered: { mastery: 95, nextReview: '2026-12-01T00:00:00.000Z' },
  } })
  const q = reviewQueue(p, '2026-12-19T12:00:00.000Z')
  assert.deepEqual(q.map((i) => [i.topic, i.kind]), [['fractions', 'review'], ['magnets', 'stuck'], ['gravity', 'continue']])
  assert.equal(q[0].prompt, 'Review fractions')
  assert.match(q[0].reason, /overdue/)
  assert.equal(reviewQueue(defaultProfile()).length, 0)
})

test('backup round-trip has no keys; junk/wrong/tampered files rejected or cleaned', () => {
  let p = learnFromMessage(defaultProfile(), 'teach me about fractions')
  const file = JSON.stringify(createBackup({ ...p, apiKey: 'sk-secret123456' }, DEFAULT_THEME))
  assert.ok(!file.includes('sk-secret'))
  const back = parseBackup(file)
  assert.equal(back.profile.currentTopic, 'fractions')
  assert.equal(back.summary.topics, 1); assert.ok(back.theme)
  assert.throws(() => parseBackup('nope'), /not valid JSON/)
  assert.throws(() => parseBackup('{"type":"other"}'), /not an AI Teaching/)
  assert.throws(() => parseBackup(''), /empty/)
  const tampered = JSON.parse(file)
  tampered.profile.apiKey = 'sk-evil12345678'
  tampered.theme.colors.background = 'url(javascript:alert(1))'
  const clean = parseBackup(JSON.stringify(tampered))
  assert.ok(!JSON.stringify(clean).includes('sk-evil'))
  assert.match(clean.theme.colors.background, /^#[0-9a-f]{6}$/)
})

test('chat: history capped, secrets redacted, missing custom URL is plain, timeout + parts', async () => {
  const msgs = Array.from({ length: 60 }, (_, i) => ({ role: i % 2 ? 'assistant' : 'user', content: `m${i}`, extra: 1 }))
  const capped = capConversation(msgs)
  assert.equal(capped.length, 24); assert.equal(capped[23].content, 'm59'); assert.equal('extra' in capped[0], false)
  assert.ok(!redactSecrets('bad key sk-abcdefgh1234 Bearer xyz12345678', 'mykey').includes('sk-abcdefgh'))
  await assert.rejects(sendChat({ provider: 'custom', apiKey: 'k', model: 'm', messages: [] }), /No endpoint URL/)
  const hang = (url, o) => new Promise((_, rej) => o.signal.addEventListener('abort', () => { const e = new Error('x'); e.name = 'AbortError'; rej(e) }))
  await assert.rejects(
    sendChat({ provider: 'openai', apiKey: 'k', model: 'm', messages: [], fetchImpl: hang, timeoutMs: 20 }),
    /did not answer/)
  const parts = async () => ({ ok: true, json: async () => ({ choices: [{ message: { content: [{ text: 'Hel' }, { text: 'lo' }] } }] }) })
  assert.equal(await sendChat({ provider: 'openai', apiKey: 'k', model: 'm', messages: [], fetchImpl: parts }), 'Hello')
  const echo = async () => ({ ok: false, status: 400, text: async () => 'key sk-abcdefgh1234 invalid' })
  await assert.rejects(
    sendChat({ provider: 'openai', apiKey: 'sk-abcdefgh1234', model: 'm', messages: [], fetchImpl: echo }),
    (e) => !e.message.includes('sk-abcdefgh'))
})
