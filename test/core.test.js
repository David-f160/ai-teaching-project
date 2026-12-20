import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  defaultProfile, normalizeProfile, applySignal, learnFromMessage,
  buildAdaptiveSystemPrompt, applyStructuredUpdate, demoAdaptiveReply,
  dueReviews, continueSuggestion, rankedStrategies, chooseStrategy,
  removeLearnedItem, loadProfile, saveProfile, PROFILE_KEY,
} from '../src/lib/profile.js'

const start = (style) => learnFromMessage({ ...defaultProfile(), learningStyle: style || null }, 'teach me about fractions')

test('v1 profile migrates to v2 with mastery estimates, nothing lost', () => {
  const v1 = {
    version: 1, learningStyle: 'visual', pace: 'slow', difficulty: 3,
    explanation: { order: 'definition-first', structure: 'big-picture', practice: 'few' },
    currentTopic: 'fractions',
    topics: { fractions: { visits: 3, difficulty: 3, lastSeen: '2026-12-01' }, gravity: { visits: 1, difficulty: 2, lastSeen: null } },
    strengths: ['gravity'], misconceptions: ['fractions'],
    whatWorked: { example: 2, analogy: 1 }, signals: { confused: 2 },
    sessions: [{ date: '2026-12-01', topic: 'fractions', summary: 'Studied fractions' }],
  }
  const p = normalizeProfile(v1)
  assert.equal(p.version, 2)
  assert.equal(p.learningStyle, 'visual')
  assert.equal(p.topics.fractions.mastery, 30) // was a misconception
  assert.equal(p.topics.gravity.mastery, 70) // was a strength
  assert.equal(p.strategyStats['worked-example'].worked, 2)
  assert.equal(p.strategyStats.analogy.worked, 1)
  assert.equal(p.explanation.length, 'medium')
  assert.equal(p.sessions[0].summary, 'Studied fractions')
})

test('confused twice switches strategy each time, lowers difficulty, tracks stuck point', () => {
  let p = start()
  const first = p.currentStrategy
  let r = applySignal(p, 'confused'); p = r.profile
  assert.notEqual(p.currentStrategy, first)
  assert.match(r.cue, /didn't land.*switching to/)
  assert.equal(p.difficulty, 1)
  const second = p.currentStrategy
  r = applySignal(p, 'confused'); p = r.profile
  assert.notEqual(p.currentStrategy, second)
  assert.notEqual(p.currentStrategy, first) // never back to the one that just failed
  assert.equal(p.difficulty, 1) // clamped, not bouncing back up
  assert.equal(p.consecutiveConfused, 2)
  assert.ok(p.topics.fractions.misconceptions.includes('fractions: core idea'))
  assert.equal(p.strategyStats[first].struggled, 1)
  assert.ok(p.topics.fractions.mastery < 20)
})

test('get-it twice raises mastery + difficulty and credits the winning strategy', () => {
  let p = start()
  const strategy = p.currentStrategy
  const before = p.topics.fractions.mastery
  p = applySignal(p, 'get-it').profile
  p = applySignal(p, 'get-it').profile
  assert.ok(p.topics.fractions.mastery >= before + 25)
  assert.equal(p.difficulty, 3)
  assert.equal(p.strategyStats[strategy].worked, 2)
  assert.equal(p.currentStrategy, strategy) // keep what works
  assert.deepEqual(p.topics.fractions.misconceptions, [])
  assert.equal(p.checkOutcomes.landed, 2)
})

test('too-easy / too-hard move pace, difficulty, length and mastery per topic', () => {
  let p = start()
  p = applySignal(p, 'too-easy').profile
  assert.equal(p.pace, 'fast'); assert.equal(p.difficulty, 3)
  assert.equal(p.topics.fractions.difficulty, 3)
  p = applySignal(p, 'too-hard').profile
  assert.equal(p.pace, 'normal'); assert.equal(p.difficulty, 2)
  assert.equal(p.explanation.length, 'short')
})

test('example and quiz-me preferences are learned and change strategy', () => {
  let p = start()
  p = applySignal(p, 'example').profile
  assert.equal(p.currentStrategy, 'worked-example')
  assert.equal(p.explanation.order, 'examples-first')
  p = applySignal(p, 'quiz-me').profile
  assert.equal(p.currentStrategy, 'check-question')
  assert.equal(p.explanation.practice, 'lots')
  assert.equal(p.checkOutcomes.asked, 1)
})

test('strategy effectiveness learning: winners get chosen, losers avoided', () => {
  let p = start('visual')
  // analogy keeps failing, visual keeps working
  p.strategyStats.analogy = { tried: 4, worked: 0, struggled: 4 }
  p.strategyStats.visual = { tried: 4, worked: 4, struggled: 0 }
  assert.equal(rankedStrategies(p)[0].id, 'visual')
  assert.equal(chooseStrategy(p), 'visual')
  assert.notEqual(chooseStrategy(p, { avoid: ['visual'] }), 'visual')
})

test('per-topic state is independent: difficulty/mastery resume per topic', () => {
  let p = start()
  p = applySignal(p, 'get-it').profile
  p = applySignal(p, 'get-it').profile // fractions difficulty 3
  p = learnFromMessage(p, 'teach me about gravity')
  assert.equal(p.currentTopic, 'gravity')
  assert.equal(p.topics.gravity.mastery, 20)
  p = learnFromMessage(p, 'teach me about fractions')
  assert.equal(p.difficulty, 3) // resumed fractions difficulty
  assert.ok(p.topics.fractions.mastery > 30)
  assert.match(p.lastAdaptation, /continuing fractions|revisiting/)
})

test('spaced review: due after interval, low mastery first, continue suggestion', () => {
  let p = start()
  p = applySignal(p, 'confused', '2026-12-01T10:00:00.000Z').profile
  assert.equal(dueReviews(p, '2026-12-01T12:00:00.000Z').length, 0)
  const due = dueReviews(p, '2026-12-05T10:00:00.000Z')
  assert.equal(due[0].topic, 'fractions')
  const suggestion = continueSuggestion(p, '2026-12-05T10:00:00.000Z')
  assert.equal(suggestion.kind, 'review')
  assert.match(suggestion.reason, /due for review/)
})

test('prompt carries learner model, chosen strategy, stuck points, review', () => {
  let p = start('kinesthetic')
  p = applySignal(p, 'confused', '2026-12-01T10:00:00.000Z').profile
  const prompt = buildAdaptiveSystemPrompt(p, '2026-12-10T10:00:00.000Z')
  assert.match(prompt, /LEARNER MODEL/)
  assert.match(prompt, /mastery estimate \d+%/)
  assert.match(prompt, /fractions: core idea/)
  assert.match(prompt, /chosen from what has worked/)
  assert.match(prompt, /ONE check question/)
  assert.match(prompt, /Due for spaced review: fractions/)
  assert.match(prompt, /PROFILE_UPDATE/)
})

test('structured update: expanded fields, clamped, key-like stripped, malformed hidden', () => {
  const reply = 'Good!\nPROFILE_UPDATE: {"topic":"fractions","misconceptions":["fractions: common denominators","sk-FAKEFAKE12345678"],"strategyWorked":"analogy","strategyStruggled":"visual","checkOutcome":"struggled","difficulty":99,"length":"short","tone":"direct"}'
  const { text, profile } = applyStructuredUpdate(reply, start())
  assert.equal(text, 'Good!')
  assert.ok(profile.misconceptions.includes('fractions: common denominators'))
  assert.ok(!JSON.stringify(profile).includes('sk-FAKEFAKE'))
  assert.equal(profile.strategyStats.analogy.worked, 1)
  assert.equal(profile.strategyStats.visual.struggled, 1)
  assert.equal(profile.difficulty, 5)
  assert.equal(profile.explanation.tone, 'direct')
  const bad = applyStructuredUpdate('Hi\nPROFILE_UPDATE: {broken', start())
  assert.equal(bad.text, 'Hi')
  const multi = applyStructuredUpdate('A\nPROFILE_UPDATE: {"pace":"slow"}\nPROFILE_UPDATE: {"pace":"fast"}', start())
  assert.ok(!multi.text.includes('PROFILE_UPDATE'))
})

test('demo teaching differs by learner: same topic, different profile, different reply', () => {
  const visual = demoAdaptiveReply('teach me about fractions', start('visual'))
  const handsOn = demoAdaptiveReply('teach me about fractions', start('kinesthetic'))
  assert.notEqual(visual, handsOn)
  assert.match(visual, /Visual/)
  assert.match(handsOn, /Hands-on/)
  // Returning learner with a stuck point gets revisit-first teaching.
  let p = start()
  p = applySignal(p, 'confused').profile
  p = learnFromMessage(p, 'teach me about fractions')
  const returning = demoAdaptiveReply('teach me about fractions', p)
  assert.match(returning, /Welcome back|stuck/)
  // Confused reteach uses a different strategy body than the first teach.
  let q = start()
  const firstStrategy = q.currentStrategy
  q = applySignal(q, 'confused').profile
  assert.notEqual(q.currentStrategy, firstStrategy)
  assert.match(demoAdaptiveReply('confused', q, 'confused'), /different way, not the same explanation/)
})

test('persistence round-trip + remove learned items', () => {
  const store = new Map()
  const storage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) }
  let p = start()
  p = applySignal(p, 'confused').profile
  saveProfile(p, storage)
  const loaded = loadProfile(storage)
  assert.equal(loaded.version, 2)
  assert.equal(loaded.currentTopic, 'fractions')
  assert.ok(loaded.misconceptions.length)
  assert.ok(store.get(PROFILE_KEY).length < 20000)
  let cleaned = removeLearnedItem(loaded, 'misconception', loaded.misconceptions[0])
  assert.equal(cleaned.misconceptions.length, 0)
  cleaned = removeLearnedItem(cleaned, 'topic', 'fractions')
  assert.deepEqual(Object.keys(cleaned.topics), [])
  assert.equal(cleaned.currentTopic, '')
})

test('free-text preferences: shorter / direct / playful are remembered', () => {
  let p = start()
  p = learnFromMessage(p, 'keep it short and be direct')
  assert.equal(p.explanation.length, 'short')
  assert.equal(p.explanation.tone, 'direct')
  p = learnFromMessage(p, 'make it fun')
  assert.equal(p.explanation.tone, 'playful')
})
