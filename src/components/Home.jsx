import React, { useState } from 'react'
import { Link } from 'react-router-dom'

const Home = () => {
  const [showStart, setShowStart] = useState(true)

  const startApp = () => setShowStart(false)

  return (
    <div className="min-h-screen bg-gradient-to-b from-indigo-50 to-violet-100 flex items-center justify-center p-4">
      {showStart ? (
        <div className="bg-white rounded-2xl p-8 shadow-2xl max-w-md w-full text-center border-indigo-200">
          <div className="text-6xl mb-4">🤖</div>
          <h1 className="text-3xl font-bold mb-6">AI Teaching Platform</h1>
          <p className="text-gray-600 mb-8">
            I adapt to your learning style and teach you whatever you want to know.
          </p>
          <div className="space-y-3">
            <Link to="/chat" className="w-full bg-indigo-600 text-white py-3 rounded-xl hover:bg-indigo-700 transition-colors">
              Start Chatting
            </Link>
            <Link to="/quiz" className="w-full bg-violet-500 text-white py-3 rounded-xl hover:bg-violet-600 transition-colors">
              Take Learning Style Quiz
            </Link>
          </div>
        </div>
      ) : (
        <div className="text-center">
          <h2 className="text-2xl font-bold mb-4">Welcome!</h2>
          <p className="text-gray-600">I'm ready when you are.</p>
        </div>
      )}
    </div>
  )
}

export default Home