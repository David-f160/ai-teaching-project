import React, { useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useStore } from '../store'
import { LEARNING_STYLES } from '../lib/learning'
import { adaptationSummary, rankedStrategies, dueReviews, removeLearnedItem, STRATEGIES } from '../lib/profile'
import { createBackup, parseBackup } from '../lib/backup'

const Section = ({ title, children }) => (
  <div className="theme-card p-6 shadow border theme-border mb-4">
    <h2 className="font-bold mb-3">{title}</h2>
    {children}
  </div>
)

const List = ({ items, empty, onRemove }) =>
  items.length ? (
    <ul className="theme-text space-y-1">
      {items.map((x) => (
        <li key={x} className="flex items-center justify-between gap-2">
          <span>• {x}</span>
          {onRemove && (
            <button onClick={() => onRemove(x)} aria-label={`Remove ${x}`}
              className="text-xs theme-btn-outline px-2 py-1 rounded-lg shrink-0">Remove</button>
          )}
        </li>
      ))}
    </ul>
  ) : (
    <p className="theme-muted text-sm">{empty}</p>
  )

const Select = ({ label, value, onChange, options }) => (
  <label className="block text-sm">
    <span className="theme-muted">{label}</span>
    <select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="mt-1 w-full px-3 py-2 rounded-lg theme-input"
    >
      {options.map(([v, labelText]) => <option key={v} value={v}>{labelText}</option>)}
    </select>
  </label>
)

const Profile = () => {
  const { profile, setProfile, resetProfile, theme, setTheme, updatePreferences } = useStore()
  const fileRef = useRef(null)
  const [pendingImport, setPendingImport] = useState(null)
  const [backupNote, setBackupNote] = useState('')

  const exportNotebook = () => {
    const blob = new Blob([JSON.stringify(createBackup(profile, theme), null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `ai-teaching-notebook-${new Date().toISOString().slice(0, 10)}.json`
    a.click()
    URL.revokeObjectURL(url)
    setBackupNote('Downloaded. Notebook + theme only — no API keys, no vault, no chat transcripts.')
  }
  const readImport = async (file) => {
    setBackupNote(''); setPendingImport(null)
    if (!file) return
    try { setPendingImport(parseBackup(await file.text())) }
    catch (err) { setBackupNote(err.message || 'That file could not be read. Nothing was imported.') }
  }
  const applyImport = () => {
    if (!pendingImport) return
    setProfile(() => pendingImport.profile)
    updatePreferences({ learningStyle: pendingImport.profile.learningStyle })
    if (pendingImport.theme) setTheme(pendingImport.theme)
    setPendingImport(null)
    setBackupNote('Notebook imported on this device. Your vault and API keys here were not touched.')
  }
  const [confirmReset, setConfirmReset] = useState(false)
  const style = LEARNING_STYLES[profile.learningStyle]
  const topics = Object.entries(profile.topics)
  const ranked = rankedStrategies(profile)
  const tried = ranked.filter((r) => r.tried > 0)
  const reviews = dueReviews(profile)
  const remove = (kind) => (value) => setProfile((prev) => removeLearnedItem(prev, kind, value))

  const patchExplanation = (patch) =>
    setProfile((p) => ({ ...p, explanation: { ...p.explanation, ...patch } }))

  return (
    <div className="min-h-[80vh] theme-page p-4">
      <div className="max-w-3xl mx-auto">
        <div className="theme-card p-6 shadow-2xl border theme-border mb-4">
          <h1 className="text-2xl font-bold mb-2">🧠 What the teacher bot has learned about you</h1>
          <p className="theme-muted text-sm">
            This is the bot's notebook. It updates as you learn — from the quiz,
            from the “I get it / I'm confused” buttons, and from how your answers go.
            It lives <strong>only in this browser</strong> (localStorage). Nobody else
            can see it, and you can delete it below any time.
          </p>
          <p className="text-sm theme-surface-alt rounded-xl px-4 py-3 mt-4">
            {adaptationSummary(profile)}
            {profile.lastAdaptation ? <> · Last change: {profile.lastAdaptation}</> : null}
          </p>
        </div>

        <Section title="How you learn">
          <p className="theme-text mb-4">
            Learning style: <strong>{style ? style.name : 'not set yet'}</strong>
            {style ? ` — ${style.blurb}` : <> — <Link to="/quiz" className="theme-accent-text underline">take the quiz</Link> so the bot can adapt.</>}
          </p>
          <div className="grid sm:grid-cols-2 gap-3">
            <Select label="Pace" value={profile.pace}
              onChange={(v) => setProfile((p) => ({ ...p, pace: v }))}
              options={[['slow', 'Slow — small steps'], ['normal', 'Normal'], ['fast', 'Fast — skip ahead']]} />
            <Select label="Difficulty" value={String(profile.difficulty)}
              onChange={(v) => setProfile((p) => ({ ...p, difficulty: Number(v) }))}
              options={[1, 2, 3, 4, 5].map((n) => [String(n), `${n} / 5`])} />
            <Select label="Explanations" value={profile.explanation.order}
              onChange={(v) => patchExplanation({ order: v })}
              options={[['examples-first', 'Examples first'], ['definition-first', 'Definition first']]} />
            <Select label="Structure" value={profile.explanation.structure}
              onChange={(v) => patchExplanation({ structure: v })}
              options={[['step-by-step', 'Step by step'], ['big-picture', 'Big picture first']]} />
            <Select label="Practice questions" value={profile.explanation.practice}
              onChange={(v) => patchExplanation({ practice: v })}
              options={[['lots', 'Lots — quiz me often'], ['few', 'A few']]} />
            <Select label="Explanation length" value={profile.explanation.length}
              onChange={(v) => patchExplanation({ length: v })}
              options={[['short', 'Short — just the point'], ['medium', 'Medium'], ['detailed', 'Detailed — go deep']]} />
            <Select label="Tone" value={profile.explanation.tone}
              onChange={(v) => patchExplanation({ tone: v })}
              options={[['encouraging', 'Encouraging'], ['direct', 'Direct — no fluff'], ['playful', 'Playful']]} />
          </div>
          <p className="text-xs theme-muted mt-3">You can change these yourself, or just use the buttons in chat and the bot will adjust them.</p>
        </Section>

        <div className="grid sm:grid-cols-2 gap-4">
          <Section title="💪 Strengths">
            <List onRemove={remove('strength')} items={profile.strengths} empty="Nothing recorded yet — tap “I get it” in chat when something clicks." />
          </Section>
          <Section title="🧩 Things you got stuck on">
            <List onRemove={remove('misconception')} items={profile.misconceptions} empty="Nothing recorded yet — tap “I'm confused” and the bot will reteach it a different way." />
          </Section>
        </div>

        <Section title="📚 Topics, mastery & review">
          <p className="text-xs theme-muted mb-3">Mastery is an estimate from your signals (I get it / confused / too easy…), not a grade. Low or old topics get suggested for spaced review.</p>
          {reviews.length > 0 && (
            <p className="text-sm theme-banner-warn rounded-xl px-4 py-3 mb-3">
              🔁 Due for review: {reviews.map((r) => `${r.topic} (${r.mastery}%)`).join(', ')} —{' '}
              <Link to="/chat" className="underline font-medium">review in chat</Link>
            </p>
          )}
          {topics.length ? (
            <ul className="theme-text space-y-3">
              {topics.map(([name, t]) => (
                <li key={name}>
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <strong>{name}</strong>
                    <span className="theme-muted text-sm">
                      mastery estimate {t.mastery}% · confidence {t.confidence}% · difficulty {t.difficulty}/5 · {t.attempts} attempt{t.attempts === 1 ? '' : 's'} ({t.successes} landed, {t.struggles} struggled)
                    </span>
                    <button onClick={() => remove('topic')(name)} aria-label={`Remove topic ${name}`}
                      className="text-xs theme-btn-outline px-2 py-1 rounded-lg">Remove</button>
                  </div>
                  <div className="h-2 rounded-full theme-surface-alt mt-1 overflow-hidden" role="img" aria-label={`${name} mastery ${t.mastery} percent`}>
                    <div className="h-full theme-btn-primary" style={{ width: `${t.mastery}%` }} />
                  </div>
                  <p className="text-xs theme-muted mt-1">
                    {t.lastStrategy ? `Last taught with ${STRATEGIES[t.lastStrategy].label}. ` : ''}
                    {t.misconceptions.length ? `Stuck on: ${t.misconceptions.join(', ')}. ` : ''}
                    {t.nextReview ? `Next review suggested ${t.nextReview.slice(0, 10)}.` : ''}
                  </p>
                </li>
              ))}
            </ul>
          ) : <p className="theme-muted text-sm">No topics yet. Ask the tutor to teach you something.</p>}
        </Section>

        <Section title="🎯 Teaching strategies — what actually works for you">
          {tried.length ? (
            <>
              <p className="text-sm theme-text mb-2">
                Best so far: <strong>{tried[0].label}</strong> — the teacher starts there and switches away from strategies that keep not landing.
              </p>
              <ul className="theme-text space-y-1">
                {tried.map((r) => (
                  <li key={r.id} className="capitalize">{r.label}{' '}
                    <span className="theme-muted text-sm normal-case">· worked {r.worked}/{r.tried} times{r.struggled ? ` · didn't land ${r.struggled}×` : ''}</span>
                  </li>
                ))}
              </ul>
            </>
          ) : <p className="theme-muted text-sm">Not recorded yet — as you tap “I get it” or “I'm confused”, the teacher learns which strategies (worked examples, analogies, step-by-step, visual, stories, hands-on…) actually land for you.</p>}
          <p className="text-xs theme-muted mt-3">
            Signals so far: {Object.entries(profile.signals).map(([k, n]) => `${k} ×${n}`).join(' · ')}
            {' '}· Check questions: {profile.checkOutcomes.landed} landed, {profile.checkOutcomes.struggled} struggled
          </p>
        </Section>

        <Section title="🗓️ Recent sessions">
          {profile.sessions.length ? (
            <ul className="theme-text space-y-1">
              {[...profile.sessions].reverse().map((s, i) => (
                <li key={i}><span className="theme-muted text-sm">{s.date}</span> {s.summary}{s.signals ? ` · ${s.signals} learning signals` : ''}</li>
              ))}
            </ul>
          ) : <p className="theme-muted text-sm">No sessions yet.</p>}
        </Section>

        <Section title="🎒 Move your classroom — export / import">
          <p className="text-sm theme-muted mb-4">
            Your notebook normally lives only in this browser, so a new phone or a cleared
            browser would lose it. Export one small file and import it anywhere.
            <strong> API keys and your vault are never in the file</strong> — add keys again on the new device.
          </p>
          <div className="flex gap-3 flex-wrap">
            <button onClick={exportNotebook} className="theme-btn-primary px-5 py-2 min-h-[44px]">⬇ Export notebook + theme</button>
            <button onClick={() => fileRef.current?.click()} className="theme-btn-outline px-5 py-2 min-h-[44px]">⬆ Import a backup…</button>
            <input ref={fileRef} type="file" accept="application/json,.json" className="hidden"
              aria-label="Choose a notebook backup file"
              onChange={(e) => { readImport(e.target.files?.[0]); e.target.value = '' }} />
          </div>
          {pendingImport && (
            <div className="text-sm theme-banner-warn rounded-xl px-4 py-3 mt-4">
              <p>
                This backup has <strong>{pendingImport.summary.topics} topics</strong>,{' '}
                {pendingImport.summary.sessions} sessions, {pendingImport.summary.strengths} strengths,{' '}
                {pendingImport.summary.stuckPoints} stuck points
                {pendingImport.summary.currentTopic ? <>, last topic <strong>{pendingImport.summary.currentTopic}</strong></> : ''}
                {pendingImport.summary.themeName ? <>, theme “{pendingImport.summary.themeName}”</> : ''}.
                Importing <strong>replaces</strong> the notebook on this device (vault untouched).
              </p>
              <div className="flex gap-3 flex-wrap mt-3">
                <button onClick={applyImport} className="theme-btn-primary px-5 py-2 min-h-[44px]">Yes, replace my notebook</button>
                <button onClick={() => setPendingImport(null)} className="theme-btn-outline px-5 py-2 min-h-[44px]">Keep mine</button>
              </div>
            </div>
          )}
          {backupNote && <p className="text-sm theme-muted mt-3" role="status">{backupNote}</p>}
        </Section>

        <div className="theme-card p-6 shadow border theme-border mb-4">
          <h2 className="font-bold mb-2">Delete what it's learned</h2>
          <p className="text-sm theme-muted mb-4">Wipes the learner profile from this browser. Your API keys are separate and stay unless you remove them on the API Keys page.</p>
          {confirmReset ? (
            <div className="flex gap-3 flex-wrap">
              <button onClick={() => { resetProfile(); setConfirmReset(false) }}
                className="theme-btn-danger px-5 py-2">Yes, delete my profile</button>
              <button onClick={() => setConfirmReset(false)}
                className="theme-btn-outline px-5 py-2">Keep it</button>
            </div>
          ) : (
            <button onClick={() => setConfirmReset(true)}
              className="theme-btn-outline theme-danger-text px-5 py-2">Reset / delete profile</button>
          )}
        </div>

        <p className="text-center mb-6">
          <Link to="/chat" className="theme-accent-text underline">Back to tutor chat</Link>
        </p>
      </div>
    </div>
  )
}

export default Profile
