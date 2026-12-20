import React, { useState } from 'react'
import { Link } from 'react-router-dom'
import { useStore } from '../store'
import { PRESET_THEMES, generateTheme } from '../lib/theme'

const EXAMPLES = [
  'dark space with neon purple',
  'cozy autumn classroom',
  'clean green and black gaming',
  'pastel cute',
  'deep ocean',
  'sunset vibes',
  'retro arcade',
  'high contrast for reading',
  'minimal clean',
  'royal luxury gold',
]

const SWATCH_FIELDS = [
  ['background', 'Background'],
  ['surface', 'Card'],
  ['primary', 'Primary'],
  ['secondary', 'Secondary'],
  ['accent', 'Accent'],
  ['text', 'Text'],
]

function Swatches({ theme, size = 'h-8 w-8' }) {
  return (
    <div className="flex gap-1.5" aria-label={`Palette for ${theme.name}`}>
      {SWATCH_FIELDS.map(([field, label]) => (
        <span
          key={field}
          title={`${label}: ${theme.colors[field]}`}
          className={`${size} inline-block border theme-border`}
          style={{ background: theme.colors[field], borderRadius: Math.min(theme.radius, 12) }}
        />
      ))}
    </div>
  )
}

const ThemeAI = () => {
  const { theme, previousTheme, setTheme, undoTheme, resetTheme, vaultStatus, engines } = useStore()
  const [prompt, setPrompt] = useState('')
  const [useEngine, setUseEngine] = useState(true)
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState('')

  const engineReady = vaultStatus === 'unlocked' && engines.length > 0

  const makeTheme = async (text) => {
    const request = (text ?? prompt).trim()
    if (!request || busy) return
    setBusy(true)
    setStatus(engineReady && useEngine ? 'Asking your AI engine to design it…' : 'Designing locally on this device…')
    try {
      const result = await generateTheme({
        prompt: request,
        engines: engineReady ? engines : [],
        useEngine,
      })
      setTheme(result.theme)
      const sourceLine =
        result.source === 'engine'
          ? `Made by your AI engine (${result.engineName || 'engine'}${result.model ? ` · ${result.model}` : ''}).`
          : result.source === 'local-fallback'
            ? result.note
            : 'Made by the local theme generator on this device (no API key needed — keyword logic, not a real AI model).'
      const adjustLine = result.adjustments?.length
        ? ` Adjusted for readability: ${result.adjustments.join('; ')}.`
        : ''
      setStatus(`Applied “${result.theme.name}” to the whole site. ${sourceLine}${adjustLine}`)
    } catch {
      setStatus('Something went wrong making that theme — your current theme is unchanged. Try different words.')
    } finally {
      setBusy(false)
    }
  }

  const applyPreset = (preset) => {
    setTheme(preset)
    setStatus(`Applied preset “${preset.name}” to the whole site.`)
  }

  return (
    <div className="min-h-[80vh] theme-page p-4">
      <div className="max-w-3xl mx-auto space-y-4">
        <div className="theme-card border p-6">
          <h1 className="text-2xl font-bold mb-2">🎨 Theme AI</h1>
          <p className="theme-muted mb-4">
            Tell it how you want the site to look, in plain words, and the whole
            site restyles live — home, chat, quiz, vault, profile, everything.
            It works with <strong>no API key</strong> using a local generator on
            this device. If your vault is unlocked with engines set up, your own
            AI model can design it instead (its answer is checked and clamped
            to safe colors/fonts before anything is applied).
          </p>

          <label className="block text-sm font-medium mb-2" htmlFor="theme-prompt">
            Describe your theme
          </label>
          <div className="flex flex-col sm:flex-row gap-3">
            <input
              id="theme-prompt"
              type="text"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && makeTheme()}
              placeholder="dark space with neon purple…"
              className="theme-input flex-1 min-w-0 px-4 py-3"
            />
            <button
              onClick={() => makeTheme()}
              disabled={busy || !prompt.trim()}
              className="theme-btn-primary px-6 py-3 font-medium disabled:opacity-50"
            >
              {busy ? 'Designing…' : '✨ Make my theme'}
            </button>
          </div>

          <div className="flex flex-wrap gap-2 mt-4">
            {EXAMPLES.map((example) => (
              <button
                key={example}
                onClick={() => { setPrompt(example); makeTheme(example) }}
                disabled={busy}
                className="theme-chip text-sm px-3 py-1.5 disabled:opacity-50"
              >
                {example}
              </button>
            ))}
          </div>

          <label className="flex items-start gap-2 mt-5 text-sm theme-muted">
            <input
              type="checkbox"
              checked={useEngine}
              onChange={(e) => setUseEngine(e.target.checked)}
              className="mt-1"
            />
            <span>
              Use my AI engine if available.{' '}
              {engineReady
                ? `Vault unlocked with ${engines.length} engine${engines.length === 1 ? '' : 's'} — your model designs first, local generator is the backup. Only your theme description is sent.`
                : vaultStatus === 'locked'
                  ? <>Vault is locked, so themes are made locally right now. <Link to="/keys" className="underline theme-accent-text">Unlock it</Link> to let your AI model design themes.</>
                  : <>No engines yet, so themes are made locally. Add one on the <Link to="/keys" className="underline theme-accent-text">API Keys / Vault page</Link> if you want your AI model to design themes.</>}
            </span>
          </label>

          {status && (
            <p className="theme-banner-ok text-sm px-4 py-3 mt-4" role="status">{status}</p>
          )}
        </div>

        <div className="theme-card border p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
            <h2 className="text-lg font-semibold">Current theme: {theme.name}</h2>
            <div className="flex gap-2">
              <button
                onClick={() => { undoTheme(); setStatus('Back to your previous theme.') }}
                disabled={!previousTheme}
                className="theme-btn-outline text-sm px-4 py-2 disabled:opacity-50"
              >
                ↩ Undo
              </button>
              <button
                onClick={() => { resetTheme(); setStatus('Reset to the Classic Classroom theme.') }}
                className="theme-btn-outline text-sm px-4 py-2"
              >
                Reset to default
              </button>
            </div>
          </div>
          <Swatches theme={theme} size="h-10 w-10" />
          <p className="text-sm theme-muted mt-3">
            {theme.mode} mode · font: {theme.font} · corners: {theme.radius}px ·{' '}
            {theme.density} spacing · {theme.shadow} shadows. Saved in this browser,
            so it stays after reload. Undo also works after reload.
          </p>
          <div className="theme-surface-alt theme-radius p-4 mt-4">
            <p className="font-semibold mb-1">Live preview</p>
            <p className="text-sm theme-muted mb-3">
              This card, the buttons, and every other page already use this theme.
            </p>
            <div className="flex flex-wrap gap-2">
              <span className="theme-btn-primary px-4 py-2 text-sm">Primary button</span>
              <span className="theme-btn-secondary px-4 py-2 text-sm">Secondary</span>
              <span className="theme-btn-outline px-4 py-2 text-sm">Outline</span>
            </div>
          </div>
        </div>

        <div className="theme-card border p-6">
          <h2 className="text-lg font-semibold mb-1">Preset themes</h2>
          <p className="text-sm theme-muted mb-4">One tap, applied everywhere immediately.</p>
          <div className="grid sm:grid-cols-2 gap-3">
            {PRESET_THEMES.map((preset) => (
              <button
                key={preset.name}
                onClick={() => applyPreset(preset)}
                className="theme-surface-alt theme-radius border theme-border text-left p-4"
                aria-pressed={theme.name === preset.name}
              >
                <span className="font-medium block mb-2">
                  {preset.name}{theme.name === preset.name ? ' ✓' : ''}
                </span>
                <Swatches theme={preset} />
                <span className="text-xs theme-muted block mt-2">
                  {preset.mode} · {preset.font} font · {preset.radius}px corners
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}

export default ThemeAI
