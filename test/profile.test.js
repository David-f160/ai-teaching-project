import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  defaultProfile, normalizeProfile, applySignal, learnFromMessage,
  extractTopic, adaptationSummary, buildAdaptiveSystemPrompt,
  applyStructuredUpdate, demoAdaptiveReply, SIGNALS,
} from '../src/lib/profile.js'
import { testKey } from '../src/lib/chatApi.js'

test('profile defaults + normalization reject junk', () => {
  const p = normalizeProfile({ pace: 'warp', difficulty: 99, learningStyle: 'nope', strengths: ['fractions', 42, 'fractions'] })
  assert.equal(p.pace, 'normal')
  assert.equal(p.difficulty, 5)
  assert.equal(p.learningStyle, null)
  assert.deepEqual(p.strengths, ['fractions'])
  assert.equal(defaultProfile().version, 2)
})

test('confused signal slows down, lowers difficulty, records misconception', () => {
  let p = learnFromMessage(defaultProfile(), 'teach me about fractions')
  assert.equal(p.currentTopic, 'fractions')
  const { profile, cue, message } = applySignal(p, 'confused')
  assert.equal(profile.pace, 'slow')
  assert.equal(profile.difficulty, 1)
  assert.deepEqual(profile.misconceptions, ['fractions: core idea'])
  assert.match(cue, /switching to/)
  assert.match(message, /reteach/)
})

test('get-it twice raises difficulty and records strength; too-easy speeds up', () => {
  let p = learnFromMessage(defaultProfile(), 'explain gravity')
  p = applySignal(p, 'get-it').profile
  assert.equal(p.difficulty, 2)
  p = applySignal(p, 'get-it').profile
  assert.equal(p.difficulty, 3)
  assert.deepEqual(p.strengths, ['gravity'])
  p = applySignal(p, 'too-easy').profile
  assert.equal(p.pace, 'fast')
  assert.equal(p.difficulty, 4)
})

test('example and quiz-me signals record what worked', () => {
  let p = defaultProfile()
  p = applySignal(p, 'example').profile
  p = applySignal(p, 'quiz-me').profile
  // Requesting a strategy is a preference, not proof it worked yet:
  // effectiveness is only credited when the student then gets it.
  assert.equal(p.currentStrategy, 'check-question')
  p = applySignal(p, 'get-it').profile
  assert.equal(p.whatWorked.practice, 1)
  assert.equal(p.explanation.practice, 'lots')
  assert.equal(Object.keys(SIGNALS).length, 6)
})

test('free-text heuristics learn without buttons', () => {
  let p = learnFromMessage(defaultProfile(), 'teach me about photosynthesis')
  p = learnFromMessage(p, "I don't get it, slow down")
  assert.equal(p.pace, 'slow')
  assert.ok(p.misconceptions.includes('photosynthesis: core idea'))
  assert.equal(extractTopic('what is a black hole?'), 'a black hole')
  assert.equal(extractTopic('I get it'), '')
})

test('adaptive prompt contains loop + profile, one check question', () => {
  let p = { ...defaultProfile(), learningStyle: 'visual', pace: 'slow', difficulty: 1 }
  p = learnFromMessage(p, 'teach me about fractions')
  const prompt = buildAdaptiveSystemPrompt(p)
  assert.match(prompt, /TEACHING LOOP/)
  assert.match(prompt, /diagnose/i)
  assert.match(prompt, /ONE check question/)
  assert.match(prompt, /reteach genuinely differently/i)
  assert.match(prompt, /Visual/)
  assert.match(prompt, /fractions/)
  assert.match(adaptationSummary(p), /Adapting: Visual style · teaching with/)
})

test('structured update is parsed, stripped, and failure-safe', () => {
  const reply = 'Nice work!\nPROFILE_UPDATE: {"strengths":["fractions"],"whatWorked":"analogy","difficulty":3}'
  const { text, profile } = applyStructuredUpdate(reply, defaultProfile())
  assert.equal(text, 'Nice work!')
  assert.deepEqual(profile.strengths, ['fractions'])
  assert.equal(profile.whatWorked.analogy, 1)
  assert.equal(profile.difficulty, 3)
  const bad = applyStructuredUpdate('Hi\nPROFILE_UPDATE: {not json}', defaultProfile())
  assert.equal(bad.text, 'Hi')
  assert.equal(bad.profile.difficulty, 2)
  const none = applyStructuredUpdate('plain reply', defaultProfile())
  assert.equal(none.text, 'plain reply')
})

test('demo mode is labelled and adapts to signals', () => {
  let p = learnFromMessage(defaultProfile(), 'teach me about fractions')
  const first = demoAdaptiveReply('teach me about fractions', p)
  assert.match(first, /Demo mode — not a real AI/)
  assert.match(first, /what do you already know/i)
  p = applySignal(p, 'confused').profile
  const reteach = demoAdaptiveReply('confused', p, 'confused')
  assert.match(reteach, /different way, not the same explanation/)
  assert.match(reteach, /Adapting:/)
  const quiz = demoAdaptiveReply('quiz me', p, 'quiz-me')
  assert.match(quiz, /One question/)
})

test('testKey reports a working engine and plain failures', async () => {
  const ok = await testKey({
    provider: 'openrouter', apiKey: 'test-key',
    fetchImpl: async (url, opts) => {
      assert.match(url, /openrouter\.ai\/api\/v1\/models$/)
      assert.equal(opts.headers.Authorization, 'Bearer test-key')
      return { ok: true, status: 200 }
    },
  })
  assert.match(ok, /Engine works/)
  await assert.rejects(
    testKey({ provider: 'openrouter', apiKey: 'bad', fetchImpl: async () => ({ ok: false, status: 401, text: async () => '' }) }),
    /key was rejected/,
  )
  await assert.rejects(testKey({ provider: 'openrouter', apiKey: '' }), /No API key/)
})
