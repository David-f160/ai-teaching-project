import React, { useEffect } from 'react'
import { HashRouter, Routes, Route, NavLink, Navigate, useLocation } from 'react-router-dom'
import { StoreProvider } from './store'
import Home from './components/Home'
import Chat from './components/Chat'
import Quiz from './components/Quiz'
import ApiKeyManager from './components/ApiKeyManager'
import Profile from './components/Profile'
import ThemeAI from './components/ThemeAI'

// HashRouter on purpose: this is a plain static website (GitHub Pages /
// opening the file), so routes live after # and need no server rewrites.
const navClass = ({ isActive }) =>
  `px-2 py-2 sm:px-3 rounded-lg text-sm font-medium transition-colors ${
    isActive
      ? 'theme-nav-active'
      : 'theme-nav-idle'
  }`

// New page = start at the top, instead of keeping the old scroll spot.
const ScrollToTop = () => {
  const { pathname } = useLocation()
  useEffect(() => { window.scrollTo(0, 0) }, [pathname])
  return null
}

const App = () => (
  <StoreProvider>
    <HashRouter>
      <ScrollToTop />
      <header className="theme-surface border-b theme-border">
        <nav className="max-w-5xl mx-auto px-3 sm:px-4 py-3 flex items-center gap-1 sm:gap-2 flex-wrap">
          <NavLink to="/" className="font-bold text-base sm:text-lg mr-2 sm:mr-4">
            🤖 AI Teaching Platform
          </NavLink>
          <NavLink to="/" end className={navClass}>
            Home
          </NavLink>
          <NavLink to="/chat" className={navClass}>
            Chat
          </NavLink>
          <NavLink to="/quiz" className={navClass}>
            Learning Style Quiz
          </NavLink>
          <NavLink to="/keys" className={navClass}>
            API Keys / Vault
          </NavLink>
          <NavLink to="/profile" className={navClass}>
            What It's Learned
          </NavLink>
          <NavLink to="/theme" className={navClass}>
            🎨 Theme AI
          </NavLink>
        </nav>
      </header>
      <main>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/chat" element={<Chat />} />
          <Route path="/quiz" element={<Quiz />} />
          <Route path="/keys" element={<ApiKeyManager />} />
          <Route path="/profile" element={<Profile />} />
          <Route path="/theme" element={<ThemeAI />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
      <footer className="text-center text-xs theme-muted py-6 px-4" style={{ background: 'var(--theme-bg-alt)' }}>
        A static website — the classroom. Your API key is the engine. Keys, your learner profile, and your theme stay in your browser only.
      </footer>
    </HashRouter>
  </StoreProvider>
)

export default App
