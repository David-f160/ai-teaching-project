import React, { useState } from 'react'
import { useStore } from '../store'
import { PROVIDERS, testKey, sortEngines } from '../lib/chatApi'
import { newEngineId } from '../lib/vault'

const inputClass =
  'w-full px-4 py-2 rounded-lg theme-input'
const labelClass = 'block text-sm font-medium theme-text mb-2'

const ApiKeyManager = () => {
  const {
    vaultStatus, engines, legacyCount, createVault, unlockVault, lockVault,
    resetVault, importLegacyKeys, discardLegacyKeys, saveEngines,
  } = useStore()

  const [passphrase, setPassphrase] = useState('')
  const [confirmPass, setConfirmPass] = useState('')
  const [vaultError, setVaultError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [testState, setTestState] = useState({}) // engineId -> {busy, ok, message}
  const [edits, setEdits] = useState({}) // engineId -> draft fields

  const [form, setForm] = useState({
    name: '', provider: 'openrouter', model: '', baseUrl: '', priority: '', apiKey: '',
  })
  const formProvider = PROVIDERS[form.provider] || PROVIDERS.openrouter
  const ordered = sortEngines(engines)

  const run = async (fn) => {
    setBusy(true)
    setVaultError('')
    setNotice('')
    try {
      await fn()
    } catch (err) {
      setVaultError(err.message || 'Something went wrong.')
    } finally {
      setBusy(false)
    }
  }

  const handleCreate = () =>
    run(async () => {
      if (passphrase.length < 8) throw new Error('Pick a passphrase of at least 8 characters.')
      if (passphrase !== confirmPass) throw new Error('Those passphrases do not match. Type the same one twice.')
      await createVault(passphrase)
      setPassphrase('')
      setConfirmPass('')
      setNotice('Vault created and unlocked for this session. Add your first engine below.')
    })

  const handleUnlock = () =>
    run(async () => {
      await unlockVault(passphrase)
      setPassphrase('')
      setNotice('Vault unlocked for this session.')
    })

  const handleReset = () => {
    const sure = window.confirm(
      'Reset the vault? This permanently deletes the encrypted vault and every engine/key inside it. ' +
      'Your learner profile is NOT deleted. This cannot be undone.',
    )
    if (!sure) return
    resetVault()
    setPassphrase('')
    setConfirmPass('')
    setNotice('Vault deleted. You can create a new one and add keys again.')
  }

  const handleImportLegacy = () =>
    run(async () => {
      const count = await importLegacyKeys()
      setNotice(`Imported ${count} old key${count === 1 ? '' : 's'} into the encrypted vault and deleted the old plain copy.`)
    })

  const addEngine = () =>
    run(async () => {
      if (!form.name.trim()) throw new Error('Give the engine a name, like "OpenRouter free".')
      if (!form.apiKey.trim()) throw new Error('Paste the API key for this engine.')
      if (form.provider === 'custom' && !form.baseUrl.trim()) {
        throw new Error('Custom engines need an endpoint base URL, like http://localhost:11434/v1')
      }
      const priority = form.priority === '' ? ordered.length + 1 : Number(form.priority)
      if (!Number.isFinite(priority)) throw new Error('Priority must be a number (lower = tried first).')
      await saveEngines([
        ...engines,
        {
          id: newEngineId(),
          name: form.name.trim(),
          provider: form.provider,
          model: form.model.trim(),
          baseUrl: form.provider === 'custom' ? form.baseUrl.trim() : '',
          priority,
          apiKey: form.apiKey.trim(),
        },
      ])
      // Clear the key field immediately; keys are never shown back.
      setForm({ name: '', provider: form.provider, model: '', baseUrl: '', priority: '', apiKey: '' })
      setNotice('Engine saved inside the encrypted vault. Its key will never be shown back.')
    })

  const draftFor = (engine) => edits[engine.id] || {
    name: engine.name, provider: engine.provider, model: engine.model,
    baseUrl: engine.baseUrl, priority: String(engine.priority), apiKey: '',
  }

  const saveEdit = (engine) =>
    run(async () => {
      const draft = draftFor(engine)
      const priority = Number(draft.priority)
      if (!draft.name.trim()) throw new Error('Engine name cannot be empty.')
      if (!Number.isFinite(priority)) throw new Error('Priority must be a number (lower = tried first).')
      await saveEngines(engines.map((e) => (e.id === engine.id ? {
        ...e,
        name: draft.name.trim(),
        provider: draft.provider,
        model: draft.model.trim(),
        baseUrl: draft.provider === 'custom' ? draft.baseUrl.trim() : '',
        priority,
        apiKey: draft.apiKey.trim() ? draft.apiKey.trim() : e.apiKey,
      } : e)))
      setEdits((prev) => { const next = { ...prev }; delete next[engine.id]; return next })
      setNotice(`Saved changes to "${draft.name.trim()}".`)
    })

  const removeEngine = (engine) =>
    run(async () => {
      if (!window.confirm(`Remove engine "${engine.name}" and its key from the vault?`)) return
      await saveEngines(engines.filter((e) => e.id !== engine.id))
      setNotice(`Removed "${engine.name}".`)
    })

  // Move in rotation order by swapping priority numbers with the neighbour.
  const move = (index, dir) =>
    run(async () => {
      const other = ordered[index + dir]
      const current = ordered[index]
      if (!other || !current) return
      const next = engines.map((e) => {
        if (e.id === current.id) return { ...e, priority: other.priority }
        if (e.id === other.id) return { ...e, priority: current.priority }
        return e
      })
      // Equal priorities would not actually swap order; nudge if needed.
      if (current.priority === other.priority) {
        const fixed = next.map((e) =>
          e.id === current.id ? { ...e, priority: e.priority + dir * 0.5 } : e)
        await saveEngines(fixed.map((e) => ({ ...e, priority: Math.round(e.priority * 2) })))
        return
      }
      await saveEngines(next)
    })

  const runTest = async (engine) => {
    setTestState((prev) => ({ ...prev, [engine.id]: { busy: true, message: 'Testing engine…' } }))
    try {
      const message = await testKey({
        provider: engine.provider,
        apiKey: engine.apiKey,
        baseUrl: engine.provider === 'custom' ? engine.baseUrl : undefined,
      })
      setTestState((prev) => ({ ...prev, [engine.id]: { busy: false, ok: true, message } }))
    } catch (err) {
      setTestState((prev) => ({ ...prev, [engine.id]: { busy: false, ok: false, message: err.message } }))
    }
  }

  return (
    <div className="min-h-[80vh] theme-page p-4">
      <div className="max-w-3xl mx-auto">
        <div className="theme-card p-5 sm:p-6 shadow-2xl mb-8 border theme-border">
          <h1 className="text-2xl font-bold mb-4">🔐 API Keys — Encrypted Vault &amp; Engines</h1>
          <p className="theme-text mb-4">
            This website is the <strong>classroom</strong>. Each engine — a provider, a model,
            and your API key — is a possible <strong>brain</strong> for the teacher. Add several
            and the chat tries them in your priority order, automatically switching to the next
            one if the first fails (rate limit, bad key, server down).
          </p>
          <p className="text-sm theme-surface-alt theme-border border rounded-xl px-4 py-3 mb-4">
            Keys are stored <strong>encrypted</strong> in this browser, locked by a passphrase
            only you know. They are decrypted in memory only while the vault is unlocked, are
            never shown back, and are sent only to the provider you picked for that engine.
            No key = demo mode (scripted, not a real AI), no subscription needed.
          </p>

          {vaultError && (
            <p className="text-sm theme-banner-error rounded-xl px-4 py-3 mb-4">{vaultError}</p>
          )}
          {notice && (
            <p className="text-sm theme-banner-ok rounded-xl px-4 py-3 mb-4">{notice}</p>
          )}

          {vaultStatus === 'unavailable' && (
            <p className="text-sm theme-banner-warn rounded-xl px-4 py-3">
              ⚠️ The encrypted vault is unavailable on this page: the browser is not providing
              WebCrypto, which needs a secure context (https, localhost, or opening the file
              directly in a modern browser). Demo mode still works, but keys cannot be saved
              safely here — so this page will not store them unencrypted.
            </p>
          )}

          {vaultStatus === 'none' && (
            <div className="space-y-4">
              <p className="theme-text">
                <strong>First time:</strong> create a vault passphrase. You will type it to
                unlock your keys each session.
              </p>
              <p className="text-sm theme-banner-warn rounded-xl px-4 py-3">
                ⚠️ If you forget this passphrase, nobody can recover it or the keys inside —
                the only fix is resetting the vault and adding keys again. Pick something you
                will remember, at least 8 characters, and do not reuse an important password.
              </p>
              {legacyCount > 0 && (
                <p className="text-sm theme-muted">
                  We found {legacyCount} key{legacyCount === 1 ? '' : 's'} saved the old
                  unencrypted way. After creating the vault you can import
                  {legacyCount === 1 ? ' it' : ' them'} in and delete the plain copy.
                </p>
              )}
              <div>
                <label className={labelClass} htmlFor="vault-pass">Vault passphrase</label>
                <input id="vault-pass" type="password" autoComplete="new-password" value={passphrase}
                  onChange={(e) => setPassphrase(e.target.value)} className={inputClass} />
              </div>
              <div>
                <label className={labelClass} htmlFor="vault-pass2">Type it again</label>
                <input id="vault-pass2" type="password" autoComplete="new-password" value={confirmPass}
                  onChange={(e) => setConfirmPass(e.target.value)} className={inputClass} />
              </div>
              <button onClick={handleCreate} disabled={busy}
                className="w-full theme-btn-primary py-3 rounded-xl font-medium disabled:opacity-50">
                {busy ? 'Creating vault…' : 'Create encrypted vault'}
              </button>
            </div>
          )}

          {vaultStatus === 'locked' && (
            <div className="space-y-4">
              <p className="theme-text">
                🔒 Your vault is locked. Unlock it to use or edit your engines.
                Chat stays in demo mode until then.
              </p>
              <div>
                <label className={labelClass} htmlFor="vault-unlock">Vault passphrase</label>
                <input id="vault-unlock" type="password" autoComplete="current-password" value={passphrase}
                  onChange={(e) => setPassphrase(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handleUnlock()} className={inputClass} />
              </div>
              <button onClick={handleUnlock} disabled={busy || !passphrase}
                className="w-full theme-btn-primary py-3 rounded-xl font-medium disabled:opacity-50">
                {busy ? 'Unlocking…' : 'Unlock vault'}
              </button>
              <p className="text-sm theme-muted">
                Forgot the passphrase? It cannot be recovered. You can{' '}
                <button onClick={handleReset} className="theme-danger-text underline">reset the vault</button>{' '}
                — that deletes the encrypted vault and its keys (not your learner profile),
                then you add keys again.
              </p>
            </div>
          )}

          {vaultStatus === 'unlocked' && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm theme-ok-text">🔓 Vault unlocked for this session. Reloading the page locks it again.</p>
                <div className="flex gap-3">
                  <button onClick={() => { lockVault(); setVaultError(''); setNotice('Vault locked. Chat is back in demo mode until you unlock.') }}
                    className="text-sm theme-btn-outline px-4 py-2 rounded-xl">
                    Lock vault
                  </button>
                  <button onClick={handleReset} className="text-sm theme-danger-text underline">Reset vault</button>
                </div>
              </div>

              {legacyCount > 0 && (
                <div className="text-sm theme-banner-warn rounded-xl px-4 py-3 space-y-2">
                  <p>
                    ⚠️ {legacyCount} key{legacyCount === 1 ? '' : 's'} from the old version
                    {legacyCount === 1 ? ' is' : ' are'} still saved unencrypted in this browser.
                    Import {legacyCount === 1 ? 'it' : 'them'} into the vault and the plain copy gets deleted.
                  </p>
                  <div className="flex flex-wrap gap-3">
                    <button onClick={handleImportLegacy} disabled={busy}
                      className="theme-btn-secondary px-4 py-2 disabled:opacity-50">
                      Import into vault &amp; delete plain copy
                    </button>
                    <button onClick={() => { discardLegacyKeys(); setNotice('Old plain keys deleted without importing.') }}
                      className="theme-danger-text underline">Delete without importing</button>
                    <span className="theme-text">or leave for now — they stay unencrypted until you choose.</span>
                  </div>
                </div>
              )}

              <div>
                <h2 className="text-lg font-semibold mb-1">Rotation order</h2>
                <p className="text-sm theme-muted mb-3">
                  Chat tries #1 first. If it fails, it automatically switches to #2, then #3 —
                  and tells you which engine actually answered. Lower priority number = tried first.
                </p>
                {ordered.length === 0 ? (
                  <p className="theme-muted theme-surface-alt rounded-xl px-4 py-3">
                    No engines yet — chat is in demo mode. Add one below; a free{' '}
                    <a className="theme-accent-text underline" href="https://openrouter.ai" target="_blank" rel="noreferrer">OpenRouter</a>{' '}
                    key with a <code>:free</code> model needs no subscription.
                  </p>
                ) : (
                  <ol className="space-y-3">
                    {ordered.map((engine, index) => {
                      const draft = draftFor(engine)
                      const preset = PROVIDERS[engine.provider] || PROVIDERS.openrouter
                      return (
                        <li key={engine.id} className="border theme-border rounded-xl p-4">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="font-medium">
                              #{index + 1} {engine.name}
                              <span className="text-sm theme-muted font-normal">
                                {' '}· {preset.shortName || preset.name} · <code className="theme-break">{engine.model || preset.defaultModel || 'no model set'}</code>
                                {' '}· priority {engine.priority} · key •••• saved
                              </span>
                            </p>
                            <div className="flex gap-2 text-sm">
                              <button onClick={() => move(index, -1)} disabled={busy || index === 0}
                                className="theme-accent-text hover:underline disabled:opacity-40" aria-label={`Move ${engine.name} up`}>↑ first-er</button>
                              <button onClick={() => move(index, 1)} disabled={busy || index === ordered.length - 1}
                                className="theme-accent-text hover:underline disabled:opacity-40" aria-label={`Move ${engine.name} down`}>↓ later</button>
                              <button onClick={() => runTest(engine)} disabled={testState[engine.id]?.busy}
                                className="theme-accent-text hover:underline disabled:opacity-50">
                                {testState[engine.id]?.busy ? 'Testing…' : 'Test engine'}
                              </button>
                              <button onClick={() => removeEngine(engine)} disabled={busy}
                                className="theme-danger-text hover:underline">Remove</button>
                            </div>
                          </div>
                          {testState[engine.id]?.message && (
                            <p className={`text-sm mt-2 ${testState[engine.id].ok ? 'theme-ok-text' : 'theme-danger-text'}`}>
                              {testState[engine.id].message}
                            </p>
                          )}
                          <details className="mt-3 text-sm">
                            <summary className="theme-muted cursor-pointer">Edit engine</summary>
                            <div className="grid sm:grid-cols-2 gap-3 mt-3">
                              <label className="block"><span className="theme-muted">Name</span>
                                <input value={draft.name} className={inputClass}
                                  onChange={(e) => setEdits((p) => ({ ...p, [engine.id]: { ...draft, name: e.target.value } }))} /></label>
                              <label className="block"><span className="theme-muted">Provider</span>
                                <select value={draft.provider} className={inputClass}
                                  onChange={(e) => setEdits((p) => ({ ...p, [engine.id]: { ...draft, provider: e.target.value } }))}>
                                  {Object.values(PROVIDERS).map((prov) => (
                                    <option key={prov.id} value={prov.id}>{prov.shortName || prov.name}</option>
                                  ))}
                                </select></label>
                              <label className="block"><span className="theme-muted">Model</span>
                                <input value={draft.model} className={inputClass}
                                  placeholder={(PROVIDERS[draft.provider] || PROVIDERS.openrouter).defaultModel || 'model name'}
                                  onChange={(e) => setEdits((p) => ({ ...p, [engine.id]: { ...draft, model: e.target.value } }))} /></label>
                              <label className="block"><span className="theme-muted">Priority (lower = first)</span>
                                <input type="number" value={draft.priority} className={inputClass}
                                  onChange={(e) => setEdits((p) => ({ ...p, [engine.id]: { ...draft, priority: e.target.value } }))} /></label>
                              {draft.provider === 'custom' && (
                                <label className="block sm:col-span-2"><span className="theme-muted">Endpoint base URL</span>
                                  <input value={draft.baseUrl} className={inputClass} placeholder="http://localhost:11434/v1"
                                    onChange={(e) => setEdits((p) => ({ ...p, [engine.id]: { ...draft, baseUrl: e.target.value } }))} /></label>
                              )}
                              <label className="block sm:col-span-2"><span className="theme-muted">Replace key (leave blank to keep current — it is never shown)</span>
                                <input type="password" value={draft.apiKey} className={inputClass} autoComplete="off"
                                  onChange={(e) => setEdits((p) => ({ ...p, [engine.id]: { ...draft, apiKey: e.target.value } }))} /></label>
                            </div>
                            <button onClick={() => saveEdit(engine)} disabled={busy}
                              className="mt-3 theme-btn-primary px-4 py-2 rounded-xl disabled:opacity-50">
                              Save engine changes
                            </button>
                          </details>
                        </li>
                      )
                    })}
                  </ol>
                )}
              </div>

              <div className="border-t theme-border pt-5">
                <h2 className="text-lg font-semibold mb-3">Add an engine</h2>
                <div className="grid sm:grid-cols-2 gap-4">
                  <div>
                    <label className={labelClass} htmlFor="eng-name">Engine name *</label>
                    <input id="eng-name" value={form.name} placeholder="e.g. OpenRouter free" className={inputClass}
                      onChange={(e) => setForm({ ...form, name: e.target.value })} />
                  </div>
                  <div>
                    <label className={labelClass} htmlFor="eng-provider">Provider</label>
                    <select id="eng-provider" value={form.provider} className={inputClass}
                      onChange={(e) => setForm({ ...form, provider: e.target.value, model: '' })}>
                      {Object.values(PROVIDERS).map((prov) => (
                        <option key={prov.id} value={prov.id}>{prov.shortName || prov.name}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className={labelClass} htmlFor="eng-model">Model</label>
                    <input id="eng-model" value={form.model} className={inputClass}
                      placeholder={formProvider.defaultModel || 'model name'}
                      onChange={(e) => setForm({ ...form, model: e.target.value })} />
                  </div>
                  <div>
                    <label className={labelClass} htmlFor="eng-priority">Priority (lower = tried first)</label>
                    <input id="eng-priority" type="number" value={form.priority} className={inputClass}
                      placeholder={String(ordered.length + 1)}
                      onChange={(e) => setForm({ ...form, priority: e.target.value })} />
                  </div>
                  {form.provider === 'custom' && (
                    <div className="sm:col-span-2">
                      <label className={labelClass} htmlFor="eng-base">Endpoint base URL</label>
                      <input id="eng-base" value={form.baseUrl} className={inputClass}
                        placeholder="http://localhost:11434/v1"
                        onChange={(e) => setForm({ ...form, baseUrl: e.target.value })} />
                    </div>
                  )}
                  <div className="sm:col-span-2">
                    <label className={labelClass} htmlFor="eng-key">API key *</label>
                    <input id="eng-key" type="password" autoComplete="off" value={form.apiKey}
                      placeholder="Paste key — saved encrypted, never shown back" className={inputClass}
                      onChange={(e) => setForm({ ...form, apiKey: e.target.value })} />
                    <p className="text-xs theme-muted mt-1">{formProvider.keyHint}</p>
                  </div>
                </div>
                <button onClick={addEngine} disabled={busy}
                  className="mt-4 w-full theme-btn-primary py-3 rounded-xl font-medium disabled:opacity-50">
                  {busy ? 'Saving…' : 'Add engine to vault'}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

export default ApiKeyManager
