import React, { useState } from 'react'
import { Link } from 'react-router-dom'
import { QUIZ_QUESTIONS, LEARNING_STYLES, scoreQuiz } from '../lib/learning'
import { useStore } from '../store'

const Quiz = () => {
  const { setLearningStyle } = useStore()
  const [answers, setAnswers] = useState([])
  const [result, setResult] = useState(null)

  const choose = (style) => {
    const next = [...answers, style]
    if (next.length >= QUIZ_QUESTIONS.length) {
      const scored = scoreQuiz(next)
      setAnswers(next)
      setResult(scored)
      setLearningStyle(scored.style)
    } else {
      setAnswers(next)
    }
  }

  const restart = () => {
    setAnswers([])
    setResult(null)
  }

  if (result) {
    const style = LEARNING_STYLES[result.style]
    return (
      <div className="min-h-[80vh] theme-page flex items-center justify-center p-4">
        <div className="theme-card p-8 shadow-2xl max-w-md w-full text-center border theme-border">
          <div className="text-5xl mb-4">🎓</div>
          <h1 className="text-2xl font-bold mb-3">
            You are a {style.name} learner
          </h1>
          <p className="theme-muted mb-8">{style.blurb}</p>
          <div className="space-y-3">
            <Link
              to="/chat"
              className="block w-full theme-btn-primary px-4 py-3 rounded-xl transition-colors"
            >
              Start Chatting — tutor will teach {style.name} style
            </Link>
            <button
              onClick={restart}
              className="w-full theme-btn-outline py-3 rounded-xl transition-colors"
            >
              Retake Quiz
            </button>
          </div>
        </div>
      </div>
    )
  }

  const index = answers.length
  const q = QUIZ_QUESTIONS[index]

  return (
    <div className="min-h-[80vh] theme-page flex items-center justify-center p-4">
      <div className="theme-card p-8 shadow-2xl max-w-md w-full border theme-border">
        <p className="text-sm theme-muted mb-2">
          Question {index + 1} of {QUIZ_QUESTIONS.length}
        </p>
        <div className="h-2 theme-progress-track rounded-full mb-6">
          <div
            className="h-2 theme-progress-fill rounded-full transition-all"
            style={{ width: `${(index / QUIZ_QUESTIONS.length) * 100}%` }}
          />
        </div>
        <h1 className="text-xl font-bold mb-6">{q.question}</h1>
        <div className="space-y-3">
          {q.options.map((opt) => (
            <button
              key={opt.text}
              onClick={() => choose(opt.style)}
              className="w-full text-left theme-surface-alt theme-text py-3 px-4 rounded-xl transition-colors"
            >
              {opt.text}
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}

export default Quiz
