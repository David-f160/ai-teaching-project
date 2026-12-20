import React from 'react'
import { Link } from 'react-router-dom'
import { useStore } from '../store'
import { LEARNING_STYLES } from '../lib/learning'
import { reviewQueue, studyStreak, STRATEGIES } from '../lib/profile'

const Home = () => {
  const { userPreferences, profile } = useStore()
  const style = LEARNING_STYLES[userPreferences.learningStyle]
  const queue = reviewQueue(profile)
  const progress = studyStreak(profile)

  return (
    <div className="min-h-[80vh] theme-page flex items-center justify-center p-4">
      <div className="theme-card p-8 shadow-2xl max-w-md w-full text-center border theme-border">
        <div className="text-6xl mb-4">🤖</div>
        <h1 className="text-3xl font-bold mb-6">AI Teaching Platform</h1>
        <p className="theme-muted mb-8">
          I learn how you learn, then teach you that way — checking as I go, and reteaching a different way when something doesn't land.
        </p>
        {style && (
          <p className="text-sm theme-surface-alt rounded-xl px-4 py-3 mb-6">
            Your learning style: <strong>{style.name}</strong> — the tutor will
            teach that way.
          </p>
        )}
        <div className="space-y-3">
          <Link
            to="/chat"
            className="block w-full theme-btn-primary px-4 py-3 rounded-xl transition-colors"
          >
            Start Chatting
          </Link>
          <Link
            to="/quiz"
            className="block w-full theme-btn-secondary px-4 py-3 rounded-xl transition-colors"
          >
            Take Learning Style Quiz
          </Link>
          <Link
            to="/keys"
            className="block w-full theme-btn-outline px-4 py-3 rounded-xl transition-colors"
          >
            API Keys / Encrypted Vault (optional — free)
          </Link>
          <Link
            to="/profile"
            className="block w-full theme-btn-outline px-4 py-3 rounded-xl transition-colors"
          >
            What It's Learned About You
          </Link>
          <Link
            to="/theme"
            className="block w-full theme-btn-secondary px-4 py-3 transition-colors"
          >
            🎨 Theme AI — tell it how to look
          </Link>
        </div>
        {progress.totalDays > 0 && (
          <p className="text-sm theme-surface-alt rounded-xl px-4 py-3 mt-4">
            {progress.streak > 1 ? `🔥 ${progress.streak}-day streak` : progress.studiedToday ? '✅ Studied today' : '👋 Welcome back'}
            <span className="theme-muted"> · {progress.totalDays} day{progress.totalDays === 1 ? '' : 's'} of learning · {progress.topicsStudied} topic{progress.topicsStudied === 1 ? '' : 's'} in the notebook</span>
          </p>
        )}
        {queue.length > 0 && (
          <div className="text-left mt-4">
            <h2 className="font-bold text-sm mb-2">Today — tap one to start</h2>
            <div className="space-y-2">
              {queue.map((item) => (
                <Link key={item.topic} to={`/chat?start=${encodeURIComponent(item.prompt)}`}
                  className="block text-sm theme-surface-alt rounded-xl px-4 py-3 min-h-[44px]">
                  {item.kind === 'review' ? '🔁 Review' : item.kind === 'stuck' ? '🧩 Unstick' : '▶️ Continue'}: <strong>{item.topic}</strong>
                  <span className="block theme-muted mt-1">
                    {item.reason}
                    {profile.currentStrategy && item.topic === profile.currentTopic ? ` · teaching with ${STRATEGIES[profile.currentStrategy].label}` : ''}
                  </span>
                </Link>
              ))}
            </div>
          </div>
        )}
        <p className="text-xs theme-muted mt-6">
          This website is the classroom; your API key is the engine (the AI brain). No account and no subscription needed — demo mode works right away, or add a free key for a real teacher. Keys stay encrypted in a passphrase vault in your browser; your learner profile stays there too.
        </p>
      </div>
    </div>
  )
}

export default Home
