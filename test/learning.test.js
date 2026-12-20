import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  QUIZ_QUESTIONS,
  scoreQuiz,
  tutorSystemPrompt,
  demoReply,
} from '../src/lib/learning.js'
import { sendChat, ChatError } from '../src/lib/chatApi.js'

test('quiz has 7 questions, each covering all 4 styles', () => {
  assert.equal(QUIZ_QUESTIONS.length, 7)
  for (const q of QUIZ_QUESTIONS) {
    assert.deepEqual(
      q.options.map((o) => o.style).sort(),
      ['auditory', 'kinesthetic', 'reading', 'visual'],
    )
  }
})

test('scoreQuiz picks the majority style', () => {
  const { style, counts } = scoreQuiz([
    'visual', 'visual', 'auditory', 'visual', 'reading', 'visual', 'kinesthetic',
  ])
  assert.equal(style, 'visual')
  assert.equal(counts.visual, 4)
})

test('tutor prompt adapts to learning style', () => {
  assert.match(tutorSystemPrompt('kinesthetic'), /hands-on/i)
  assert.match(tutorSystemPrompt(null), /friendly tutor/i)
})

test('demo reply is clearly labelled not a real AI', () => {
  const reply = demoReply('fractions', 'visual')
  assert.match(reply, /Demo mode — not a real AI/)
  assert.match(reply, /fractions/)
})

test('sendChat returns assistant text from a stubbed provider', async () => {
  const fetchImpl = async (url, opts) => {
    assert.match(url, /openrouter\.ai\/api\/v1\/chat\/completions$/)
    assert.equal(opts.headers.Authorization, 'Bearer test-key')
    const body = JSON.parse(opts.body)
    assert.match(body.model, /:free$/)
    return {
      ok: true,
      status: 200,
      json: async () => ({ choices: [{ message: { content: 'Hello!' } }] }),
    }
  }
  const text = await sendChat({
    provider: 'openrouter',
    apiKey: 'test-key',
    messages: [{ role: 'user', content: 'hi' }],
    fetchImpl,
  })
  assert.equal(text, 'Hello!')
})

test('sendChat explains a bad key (401) plainly', async () => {
  const fetchImpl = async () => ({
    ok: false,
    status: 401,
    text: async () => 'unauthorized',
  })
  await assert.rejects(
    sendChat({
      provider: 'openrouter',
      apiKey: 'bad',
      messages: [{ role: 'user', content: 'hi' }],
      fetchImpl,
    }),
    (err) => err instanceof ChatError && /key was rejected/.test(err.message),
  )
})

test('sendChat explains rate limits (429) plainly', async () => {
  const fetchImpl = async () => ({ ok: false, status: 429, text: async () => '' })
  await assert.rejects(
    sendChat({
      provider: 'openrouter',
      apiKey: 'k',
      messages: [{ role: 'user', content: 'hi' }],
      fetchImpl,
    }),
    /Rate limited/,
  )
})

test('sendChat explains network failure plainly', async () => {
  const fetchImpl = async () => {
    throw new Error('boom')
  }
  await assert.rejects(
    sendChat({
      provider: 'openrouter',
      apiKey: 'k',
      messages: [{ role: 'user', content: 'hi' }],
      fetchImpl,
    }),
    /network error/,
  )
})
