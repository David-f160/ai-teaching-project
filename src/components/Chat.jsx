import React, { useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useStore } from '../store'
import { LEARNING_STYLES } from '../lib/learning'
import { PROVIDERS, sendChatWithFallback, sortEngines, capConversation } from '../lib/chatApi'
import {
  SIGNALS, applySignal, learnFromMessage, adaptationSummary,
  buildAdaptiveSystemPrompt, applyStructuredUpdate, demoAdaptiveReply, continueSuggestion,
} from '../lib/profile'

const Chat = () => {
  const { profile, setProfile, vaultStatus, engines } = useStore()
  const suggestion = continueSuggestion(profile)
  const [messages, setMessages] = useState([
    {
      role: 'assistant',
      content:
        'Hi! I\'m your adaptive teacher. I learn how YOU learn — what strategies land, where you get stuck, how fast to go — and I change how I teach based on that. ' +
        (suggestion
          ? `Last time: ${suggestion.reason}. Want to ${suggestion.kind === 'review' ? 'review' : 'continue'} ${suggestion.topic}? Just say "teach me about ${suggestion.topic}", or pick something new.`
          : LEARNING_STYLES[profile.learningStyle]
            ? `I'll teach in your ${LEARNING_STYLES[profile.learningStyle].name} learning style. Tell me what you want to learn and I'll check what you already know first.`
            : 'Take the learning-style quiz and I will adapt to how you learn best — I keep learning from your answers either way. Tell me what you want to learn.'),
    },
  ])
  // One-tap start from Home's review queue: ?start=Review+fractions
  // prefills (never auto-sends, so nothing is recorded until you tap Send).
  const [searchParams] = useSearchParams()
  const [input, setInput] = useState(() => (searchParams.get('start') || '').slice(0, 200))
  const [failed, setFailed] = useState(null) // for Retry without re-applying signals
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [cue, setCue] = useState('')
  const scrollRef = useRef(null)

  // Keep the newest message in view inside the chat box (demo + real).
  useEffect(() => {
    const el = scrollRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [messages, busy])

  const orderedEngines = sortEngines(engines)
  const demoMode = vaultStatus !== 'unlocked' || orderedEngines.length === 0

  const send = async (overrideText, signal = null) => {
    const text = String(overrideText ?? input).trim()
    if (!text || busy) return
    setError('')
    setInput('')

    // 1) Learn from this message / button before teaching.
    let nextProfile = learnFromMessage(profile, signal ? '' : text)
    if (signal) {
      const applied = applySignal(nextProfile, signal)
      nextProfile = applied.profile
      setCue(applied.cue ? `Adapting: ${applied.cue}` : '')
    } else {
      setCue(nextProfile.lastAdaptation ? `Adapting: ${nextProfile.lastAdaptation}` : '')
    }
    setProfile(nextProfile)

    const nextMessages = [...messages, { role: 'user', content: text }]
    setMessages(nextMessages)
    await deliver(text, nextProfile, nextMessages, signal)
  }

  // Teaching only — no notebook learning here, so Retry after an engine
  // failure cannot credit a signal or move mastery twice.
  const deliver = async (text, nextProfile, nextMessages, signal) => {
    setError('')
    setFailed(null)

    // 2) Demo engine: scripted, but still runs the adaptive loop.
    if (demoMode) {
      setMessages([
        ...nextMessages,
        { role: 'assistant', content: demoAdaptiveReply(text, nextProfile, signal) },
      ])
      return
    }

    // 3) Real engines: try in priority order, auto-switch on failure.
    setBusy(true)
    try {
      const result = await sendChatWithFallback({
        engines: orderedEngines,
        messages: [
          { role: 'system', content: buildAdaptiveSystemPrompt(nextProfile) },
          ...capConversation(nextMessages),
        ],
      })
      const { text: cleanReply, profile: updated } = applyStructuredUpdate(result.text, nextProfile)
      setProfile(updated)
      if (updated.lastAdaptation && updated.lastAdaptation !== nextProfile.lastAdaptation) {
        setCue(`Adapting: ${updated.lastAdaptation}`)
      }
      const failedBefore = result.attempts.filter((a) => !a.ok)
      const engineLabel = failedBefore.length
        ? `Answered by ${result.engine.name} (${result.model}) — switched automatically because ${failedBefore.map((a) => `${a.engineName} failed`).join(', ')}.`
        : `Answered by ${result.engine.name} (${result.model}).`
      setMessages([...nextMessages, { role: 'assistant', content: cleanReply, engineLabel }])
    } catch (err) {
      setError(err.message || 'Something went wrong. Try again.')
      setFailed({ text, profile: nextProfile, messages: nextMessages, signal })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="min-h-[80vh] theme-page p-4">
      <div className="max-w-3xl mx-auto theme-card shadow-2xl border theme-border flex flex-col">
        <div className="p-5 border-b theme-border">
          <h1 className="text-2xl font-bold">Adaptive Teacher Chat</h1>
          <p className="text-sm theme-muted mt-1">
            This website is the classroom. Your API key is the{' '}
            <strong>engine</strong> — the brain that powers the teacher.
          </p>
          {demoMode ? (
            <p className="text-sm theme-banner-warn rounded-xl px-4 py-3 mt-3">
              <strong>Engine: demo mode — not a real AI.</strong>{' '}
              {vaultStatus === 'locked'
                ? <>Your encrypted vault is locked, so no real engine can run yet. </>
                : vaultStatus === 'unavailable'
                  ? <>The encrypted vault is unavailable on this page (WebCrypto needs a secure context). </>
                  : <>No engines are set up yet. </>}
              The adaptive loop still works (try the buttons below), but replies are scripted.{' '}
              <Link to="/keys" className="underline font-medium">
                {vaultStatus === 'locked' ? 'Unlock your vault' : 'Open the API Keys / Vault page'}
              </Link>{' '}
              for a real teacher. No subscription needed.
            </p>
          ) : (
            <p className="text-sm theme-muted mt-2">
              <strong>Engines (auto-switch order):</strong>{' '}
              {orderedEngines.map((e, i) => {
                const preset = PROVIDERS[e.provider] || PROVIDERS.openrouter
                return `${i + 1}. ${e.name} (${e.model || preset.defaultModel})`
              }).join(' → ')}
              . If one fails, chat automatically tries the next and tells you which answered.{' '}
              <Link to="/keys" className="underline">Manage vault &amp; engines</Link>
            </p>
          )}
          <p className="text-sm theme-surface-alt rounded-xl px-4 py-2 mt-3">
            {cue || adaptationSummary(profile)}{' '}
            <Link to="/profile" className="underline">See what it's learned about you</Link>
          </p>
          {messages.length > 1 && (
            <button onClick={() => { setMessages(messages.slice(0, 1)); setError(''); setFailed(null); setCue('') }}
              className="text-xs theme-btn-outline px-3 py-2 mt-2 min-h-[36px]">
              Clear this chat (keeps the notebook)
            </button>
          )}

        </div>

        <div ref={scrollRef} className="p-5 space-y-4 overflow-y-auto" style={{ maxHeight: '50vh' }} aria-live="polite" aria-label="Conversation">
          {messages.map((m, i) => (
            <div key={i} className={m.role === 'user' ? 'text-right' : 'text-left'}>
              <div
                className={
                  m.role === 'user'
                    ? 'inline-block theme-bubble-user px-4 py-3 max-w-[85%] whitespace-pre-wrap text-left'
                    : 'inline-block theme-bubble-bot px-4 py-3 max-w-[85%] whitespace-pre-wrap text-left'
                }
              >
                {m.content}
                {m.engineLabel && (
                  <span className="block text-xs theme-muted mt-2">{m.engineLabel}</span>
                )}
              </div>
            </div>
          ))}
          {busy && <p className="theme-muted text-sm">Teacher is thinking…</p>}
        </div>

        {error && (
          <div className="mx-5 mb-3 text-sm theme-banner-error rounded-xl px-4 py-3" role="alert">
            <p>{error}</p>
            {failed && (
              <button onClick={() => deliver(failed.text, failed.profile, failed.messages, failed.signal)}
                disabled={busy} className="theme-btn-outline px-4 py-2 mt-2 min-h-[44px] disabled:opacity-50">
                ↻ Retry — won't count your button tap twice
              </button>
            )}
          </div>
        )}

        <div className="px-5 pb-2 flex flex-wrap gap-2">
          {Object.entries(SIGNALS).map(([id, s]) => (
            <button
              key={id}
              onClick={() => send(s.message, id)}
              disabled={busy}
              className="text-sm theme-btn-outline px-3 py-2 rounded-full min-h-[44px] disabled:opacity-50"
            >
              {s.label}
            </button>
          ))}
        </div>
        <p className="px-5 text-xs theme-muted">
          These buttons teach the bot how you learn — confused means it reteaches a different way, too easy means it levels up. Answering its check question stays on the same topic; say “teach me about …” to switch subjects.
        </p>

        <div className="p-5 border-t theme-border flex gap-3 mt-2">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && send()}
            placeholder="Teach me about…"
            aria-label="Message your teacher"
            autoComplete="off"
            enterKeyHint="send"
            className="flex-1 min-w-0 px-4 py-3 rounded-xl theme-input text-base min-h-[48px]"
          />
          <button
            onClick={() => send()}
            disabled={busy || !input.trim()}
            className="theme-btn-primary px-4 sm:px-6 py-3 rounded-xl transition-colors min-h-[48px] disabled:opacity-50"
          >
            Send
          </button>
        </div>
      </div>
    </div>
  )
}

export default Chat
