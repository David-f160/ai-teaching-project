import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  createVault, unlockVault, encryptVaultData, sortEngines, legacyKeysToEngines,
} from '../src/lib/vault.js'
import { PROVIDERS, sendChatWithFallback } from '../src/lib/chatApi.js'

// Low iteration count keeps tests fast; production default is 210k.
const FAST = { iterations: 1000 }
const fakeEngine = (over = {}) => ({
  id: 'e1', name: 'Fake One', provider: 'openrouter',
  model: 'fake-model:free', baseUrl: '', priority: 1,
  apiKey: 'sk-test-FAKEKEY-do-not-use-12345', ...over,
})

test('vault encrypt/decrypt round-trip', async () => {
  const { record, key, data } = await createVault('correct horse battery', { engines: [fakeEngine()] }, FAST)
  assert.equal(data.engines.length, 1)
  assert.ok(record.salt && record.iv && record.ciphertext)
  const unlocked = await unlockVault(record, 'correct horse battery')
  assert.equal(unlocked.data.engines[0].apiKey, 'sk-test-FAKEKEY-do-not-use-12345')
  assert.equal(unlocked.data.engines[0].name, 'Fake One')
  // Re-encrypt with the session key (fresh IV) and unlock again.
  const record2 = await encryptVaultData(key, record, { engines: [fakeEngine(), fakeEngine({ id: 'e2', name: 'Two', priority: 2 })] })
  assert.notEqual(record2.iv, record.iv)
  const again = await unlockVault(record2, 'correct horse battery')
  assert.equal(again.data.engines.length, 2)
})

test('wrong passphrase is rejected plainly and ciphertext has no plaintext key', async () => {
  const { record } = await createVault('right-passphrase', { engines: [fakeEngine()] }, FAST)
  await assert.rejects(unlockVault(record, 'wrong-passphrase'), /Wrong passphrase/)
  const stored = JSON.stringify(record)
  assert.ok(!stored.includes('FAKEKEY'), 'ciphertext record must not contain the key')
  assert.ok(!stored.includes('right-passphrase'), 'record must not contain the passphrase')
  assert.ok(!stored.includes('Fake One'), 'engine names are inside the ciphertext too')
  await assert.rejects(createVault('short', { engines: [] }, FAST), /at least 8/)
})

test('engine sorting is priority order with stable tie-break', () => {
  const sorted = sortEngines([
    fakeEngine({ id: 'c', name: 'Charlie', priority: 3 }),
    fakeEngine({ id: 'a', name: 'Alpha', priority: 1 }),
    fakeEngine({ id: 'b', name: 'Bravo', priority: 1 }),
    fakeEngine({ id: 'x', name: 'NoKey', priority: 0, apiKey: '' }),
  ])
  assert.deepEqual(sorted.map((e) => e.name), ['Alpha', 'Bravo', 'Charlie'])
})

test('legacy plain keys convert to engines with old defaults', () => {
  const engines = legacyKeysToEngines(
    { 'My OpenRouter': 'sk-test-legacy', Empty: '  ' },
    { provider: 'groq', model: 'some-model' },
  )
  assert.equal(engines.length, 1)
  assert.equal(engines[0].provider, 'groq')
  assert.equal(engines[0].model, 'some-model')
  assert.equal(engines[0].priority, 1)
  assert.ok(engines[0].id)
})

test('fallback: first engine 429s, second answers, switch is reported', async () => {
  const calls = []
  const fetchImpl = async (url, opts) => {
    calls.push(url)
    if (url.includes('openrouter')) return { ok: false, status: 429, text: async () => '' }
    assert.match(url, /api\.groq\.com\/openai\/v1\/chat\/completions$/)
    assert.equal(JSON.parse(opts.body).model, 'llama-3.3-70b-versatile')
    return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: 'hello from groq' } }] }) }
  }
  const result = await sendChatWithFallback({
    engines: [
      fakeEngine({ id: 'g', name: 'Groq backup', provider: 'groq', model: '', priority: 2 }),
      fakeEngine({ id: 'o', name: 'OpenRouter main', priority: 1 }),
    ],
    messages: [{ role: 'user', content: 'hi' }],
    fetchImpl,
  })
  assert.equal(result.text, 'hello from groq')
  assert.equal(result.engine.name, 'Groq backup')
  assert.equal(result.attempts.length, 2)
  assert.equal(result.attempts[0].ok, false)
  assert.match(result.attempts[0].error, /Rate limited/)
  assert.equal(calls.length, 2)
  assert.ok(!JSON.stringify(result.attempts).includes('FAKEKEY'))
})

test('fallback: all engines fail with plain summary and no keys leaked', async () => {
  const fetchImpl = async () => { throw new Error('network down') }
  await assert.rejects(
    sendChatWithFallback({
      engines: [fakeEngine(), fakeEngine({ id: 'e2', name: 'Second', priority: 2 })],
      messages: [{ role: 'user', content: 'hi' }],
      fetchImpl,
    }),
    (err) => {
      assert.match(err.message, /All 2 engines failed/)
      assert.match(err.message, /Fake One/)
      assert.match(err.message, /Second/)
      assert.ok(!err.message.includes('FAKEKEY'))
      assert.equal(err.attempts.length, 2)
      return true
    },
  )
  await assert.rejects(sendChatWithFallback({ engines: [], messages: [] }), /No engines/)
})

test('groq provider preset is OpenAI-compatible with editable default model', () => {
  assert.equal(PROVIDERS.groq.baseUrl, 'https://api.groq.com/openai/v1')
  assert.ok(PROVIDERS.groq.defaultModel.length > 0)
  assert.match(PROVIDERS.openrouter.defaultModel, /:free$/)
})
