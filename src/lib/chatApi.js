// Talks to an OpenAI-compatible chat endpoint using the user's own key.
// Default provider is OpenRouter, which has free models and needs no
// subscription. Keys come from the encrypted vault (src/lib/vault.js),
// decrypted in memory only, and are sent only to the provider picked
// for that engine.
import { sortEngines } from './vault.js'

export { sortEngines }

export const PROVIDERS = {
  openrouter: {
    id: 'openrouter',
    name: 'OpenRouter (free models, no subscription)',
    shortName: 'OpenRouter (free)',
    baseUrl: 'https://openrouter.ai/api/v1',
    defaultModel: 'nvidia/nemotron-3-ultra-550b-a55b:free',
    keyHint: 'Get a free key at openrouter.ai — no subscription needed for :free models.',
  },
  groq: {
    id: 'groq',
    name: 'Groq',
    shortName: 'Groq',
    baseUrl: 'https://api.groq.com/openai/v1',
    defaultModel: 'llama-3.3-70b-versatile',
    keyHint: 'Get a key at console.groq.com — the model name is editable if Groq renames theirs.',
  },
  openai: {
    id: 'openai',
    name: 'OpenAI',
    shortName: 'OpenAI',
    baseUrl: 'https://api.openai.com/v1',
    defaultModel: 'gpt-4o-mini',
    keyHint: 'Uses your own OpenAI API key (paid by usage).',
  },
  custom: {
    id: 'custom',
    name: 'Custom OpenAI-compatible endpoint',
    shortName: 'Custom endpoint',
    baseUrl: '',
    defaultModel: '',
    keyHint: 'Any server that speaks the OpenAI chat-completions format, e.g. a local Ollama at http://localhost:11434/v1',
  },
}

export class ChatError extends Error {
  constructor(message, status) {
    super(message)
    this.status = status
  }
}

// A provider error body must never echo a key back into the UI.
export function redactSecrets(text, apiKey) {
  let out = String(text || '')
  if (apiKey) out = out.split(apiKey).join('[removed]')
  return out.replace(/\b(sk-[A-Za-z0-9_-]{8,}|ghp_[A-Za-z0-9]{8,}|AIza[A-Za-z0-9_-]{8,}|Bearer\s+[A-Za-z0-9._-]{8,})\b/g, '[removed]')
}

// fetch with a deadline, so a hung provider cannot leave chat spinning
// forever. Test stubs that ignore `signal` keep working unchanged.
async function fetchWithTimeout(fetchImpl, url, options, timeoutMs) {
  if (!timeoutMs || typeof AbortController === 'undefined') return fetchImpl(url, options)
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try { return await fetchImpl(url, { ...options, signal: controller.signal }) }
  finally { clearTimeout(timer) }
}
const timedOut = (err) => err?.name === 'AbortError'

// Keep the conversation sent to an engine bounded: the learner model in
// the system prompt carries the long-term memory, so old turns are just
// cost and context overflow. System messages are the caller's job.
export function capConversation(messages, max = 24) {
  const clean = (Array.isArray(messages) ? messages : [])
    .filter((m) => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string')
    .map(({ role, content }) => ({ role, content }))
  return max > 0 ? clean.slice(-max) : clean
}

function friendlyHttpError(status, bodyText, apiKey) {
  if (status === 401 || status === 403) {
    return 'That API key was rejected (401/403). Check the key on the API Keys page — it may be wrong, expired, or for a different provider.'
  }
  if (status === 429) {
    return 'Rate limited (429). Free models have daily/minute limits — wait a bit and try again, or pick a different model.'
  }
  if (status === 404) {
    return 'Model or endpoint not found (404). Check the model name and provider settings.'
  }
  if (status >= 500) {
    return `The provider had a server error (${status}). Try again in a minute.`
  }
  const snippet = bodyText ? ` Provider said: ${redactSecrets(bodyText, apiKey).slice(0, 200)}` : ''
  return `Request failed (${status}).${snippet}`
}

// Test whether a key works as the "engine": GET /models with the key.
// Returns a plain success string; throws ChatError with a plain reason.
export async function testKey({ provider, apiKey, baseUrl, fetchImpl = fetch, timeoutMs = 15000 }) {
  const preset = PROVIDERS[provider] || PROVIDERS.openrouter
  const root = (baseUrl || preset.baseUrl || '').replace(/\/+$/, '')
  if (!root) throw new ChatError('No endpoint URL set. Add one for the custom provider first.')
  if (!apiKey) throw new ChatError('No API key to test. Add a key first.')
  let res
  try {
    res = await fetchWithTimeout(fetchImpl, `${root}/models`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${apiKey}` },
    }, timeoutMs)
  } catch (err) {
    throw new ChatError(timedOut(err)
      ? 'The provider did not answer in time. Check the endpoint URL and try again.'
      : 'Could not reach the provider (network error). Check your internet connection and the endpoint URL, then try again.')
  }
  if (!res.ok) {
    let bodyText = ''
    try { bodyText = await res.text() } catch { /* ignore */ }
    throw new ChatError(friendlyHttpError(res.status, bodyText, apiKey), res.status)
  }
  return `Engine works — ${preset.name} accepted your key.`
}

// messages: [{role, content}]. Returns the assistant reply text.
// fetchImpl is injectable so tests can stub the network.
export async function sendChat({ provider, apiKey, model, baseUrl, messages, fetchImpl = fetch, timeoutMs = 45000 }) {
  const preset = PROVIDERS[provider] || PROVIDERS.openrouter
  const root = String(baseUrl || preset.baseUrl || '').replace(/\/+$/, '')
  if (!root) throw new ChatError('No endpoint URL set for this engine. Add one on the API Keys page (custom engines need a URL).')
  const url = `${root}/chat/completions`
  const useModel = model || preset.defaultModel
  if (!useModel) throw new ChatError('No model set. Pick a model in the chat settings.')
  if (!apiKey) throw new ChatError('No API key configured.')

  let res
  try {
    res = await fetchWithTimeout(fetchImpl, url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({ model: useModel, messages }),
    }, timeoutMs)
  } catch (err) {
    throw new ChatError(timedOut(err)
      ? 'The provider did not answer within 45 seconds, so this engine was given up on. Try again, or a backup engine will be tried automatically.'
      : 'Could not reach the provider (network error). Check your internet connection and the endpoint URL, then try again.')
  }

  if (!res.ok) {
    let bodyText = ''
    try {
      bodyText = await res.text()
    } catch {
      /* ignore */
    }
    throw new ChatError(friendlyHttpError(res.status, bodyText, apiKey), res.status)
  }

  let data
  try {
    data = await res.json()
  } catch {
    throw new ChatError('The provider replied with something unreadable. Try again.')
  }
  let text = data?.choices?.[0]?.message?.content
  if (Array.isArray(text)) text = text.map((part) => part?.text || '').join('') // content-parts providers
  if (!text) throw new ChatError('The provider replied, but with no message text. Try again or pick another model.')
  return text
}

// Try engines in rotation order (lowest priority number first). If one
// fails — bad key, rate limit, model not found, server error, network —
// automatically fall through to the next. "Best" here means: your
// priority order, and actually working. It is not a quality ranking.
// Returns { text, engine, model, attempts } where attempts records each
// try (names/models/errors only, never keys) so the UI can honestly say
// which engine answered and whether it switched.
export async function sendChatWithFallback({ engines, messages, fetchImpl = fetch, timeoutMs }) {
  const ordered = sortEngines(engines)
  if (!ordered.length) throw new ChatError('No engines configured. Add one on the API Keys page.')
  const attempts = []
  for (const engine of ordered) {
    const preset = PROVIDERS[engine.provider] || PROVIDERS.openrouter
    const model = engine.model || preset.defaultModel
    try {
      const text = await sendChat({
        provider: engine.provider,
        apiKey: engine.apiKey,
        model: engine.model,
        baseUrl: engine.provider === 'custom' ? engine.baseUrl : undefined,
        messages,
        fetchImpl,
        timeoutMs,
      })
      attempts.push({ engineName: engine.name, provider: engine.provider, model, ok: true })
      return { text, engine, model, attempts }
    } catch (err) {
      attempts.push({
        engineName: engine.name,
        provider: engine.provider,
        model,
        ok: false,
        error: err.message || 'Failed.',
      })
    }
  }
  const summary = attempts.map((a) => `${a.engineName} (${a.model || 'no model'}): ${a.error}`).join(' ')
  const err = new ChatError(`All ${attempts.length} engine${attempts.length === 1 ? '' : 's'} failed. ${summary}`)
  err.attempts = attempts
  throw err
}
