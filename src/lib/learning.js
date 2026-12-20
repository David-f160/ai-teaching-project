// Learning styles and the quiz that picks one. Pure functions, no React,
// so they can be unit-tested with plain Node.

export const LEARNING_STYLES = {
  visual: {
    id: 'visual',
    name: 'Visual',
    blurb: 'You learn best by seeing it — diagrams, examples, and things laid out clearly.',
    tutorInstruction:
      'The student is a visual learner. Use clear structure: headings, bullet lists, simple text diagrams or tables, and concrete examples. Describe what things would look like.',
  },
  auditory: {
    id: 'auditory',
    name: 'Auditory',
    blurb: 'You learn best by hearing it explained — like someone talking it through with you.',
    tutorInstruction:
      'The student is an auditory learner. Explain conversationally, like talking it through out loud. Use rhythm, repetition of key points, and phrases they can say back to themselves.',
  },
  reading: {
    id: 'reading',
    name: 'Reading / Writing',
    blurb: 'You learn best by reading and writing — notes, definitions, and step-by-step text.',
    tutorInstruction:
      'The student learns best by reading and writing. Give precise definitions, numbered steps, and short summaries they can copy into notes. Suggest they write key ideas in their own words.',
  },
  kinesthetic: {
    id: 'kinesthetic',
    name: 'Hands-on',
    blurb: 'You learn best by doing — trying things, building, and learning from what happens.',
    tutorInstruction:
      'The student is a hands-on learner. Teach through small things they can try right away: mini-experiments, practice problems, and real-world examples. Keep theory short and get them doing something.',
  },
}

export const QUIZ_QUESTIONS = [
  {
    question: 'When you are learning something new, what helps most?',
    options: [
      { text: 'Seeing a diagram or example', style: 'visual' },
      { text: 'Someone explaining it out loud', style: 'auditory' },
      { text: 'Reading about it step by step', style: 'reading' },
      { text: 'Just trying it myself', style: 'kinesthetic' },
    ],
  },
  {
    question: 'You need to remember directions to a new place. You would rather:',
    options: [
      { text: 'Look at a map', style: 'visual' },
      { text: 'Have someone tell you the turns', style: 'auditory' },
      { text: 'Read written directions', style: 'reading' },
      { text: 'Walk it once and remember the feel of it', style: 'kinesthetic' },
    ],
  },
  {
    question: 'In class, you remember best when the teacher:',
    options: [
      { text: 'Draws it on the board', style: 'visual' },
      { text: 'Talks through it with stories', style: 'auditory' },
      { text: 'Gives notes or a handout', style: 'reading' },
      { text: 'Lets you do an activity or lab', style: 'kinesthetic' },
    ],
  },
  {
    question: 'You got a new game or app. First thing you do:',
    options: [
      { text: 'Watch how it looks / check screenshots', style: 'visual' },
      { text: 'Watch or listen to someone explain it', style: 'auditory' },
      { text: 'Read the instructions', style: 'reading' },
      { text: 'Start pressing buttons and figure it out', style: 'kinesthetic' },
    ],
  },
  {
    question: 'When you study for a test, you usually:',
    options: [
      { text: 'Make charts, highlights, or flashcards with pictures', style: 'visual' },
      { text: 'Say things out loud or study with a friend', style: 'auditory' },
      { text: 'Re-read notes and write summaries', style: 'reading' },
      { text: 'Do practice problems over and over', style: 'kinesthetic' },
    ],
  },
  {
    question: 'Which sounds most like you?',
    options: [
      { text: '"Show me."', style: 'visual' },
      { text: '"Tell me."', style: 'auditory' },
      { text: '"Let me read it."', style: 'reading' },
      { text: '"Let me try."', style: 'kinesthetic' },
    ],
  },
  {
    question: 'You are stuck on homework. What unsticks you?',
    options: [
      { text: 'A worked example I can look at', style: 'visual' },
      { text: 'Talking the problem through', style: 'auditory' },
      { text: 'Reading the textbook section again', style: 'reading' },
      { text: 'Trying a simpler version myself first', style: 'kinesthetic' },
    ],
  },
]

// answers: array of style ids, one per question. Returns the winning style id.
// Ties break in a fixed order so the result is predictable.
export function scoreQuiz(answers) {
  const counts = { visual: 0, auditory: 0, reading: 0, kinesthetic: 0 }
  for (const a of answers) {
    if (a in counts) counts[a] += 1
  }
  let best = 'visual'
  for (const id of Object.keys(counts)) {
    if (counts[id] > counts[best]) best = id
  }
  return { style: best, counts }
}

export function tutorSystemPrompt(styleId) {
  const style = LEARNING_STYLES[styleId]
  const base =
    'You are a friendly tutor in an AI Teaching Platform. Teach whatever the student asks about, ' +
    'in plain language, one step at a time. Check understanding with a short question now and then. ' +
    'If you do not know something, say so honestly instead of making it up.'
  return style ? `${base}\n\n${style.tutorInstruction}` : base
}

// Honest offline/demo reply. This is NOT an AI — it is a small set of canned
// teaching prompts so the app can be tried without any API key.
export function demoReply(message, styleId) {
  const style = LEARNING_STYLES[styleId]
  const topic = String(message || '').trim()
  const styleLine = style
    ? `Since your learning style is ${style.name}, a real tutor here would teach it this way: ${style.blurb}`
    : 'Take the learning-style quiz and a real tutor here would adapt to how you learn best.'
  return [
    `[Demo mode — not a real AI] You asked: "${topic || '...'}"`,
    '',
    styleLine,
    '',
    'To get real answers, add your own free OpenRouter API key on the API Keys page, then come back and ask again. No subscription is needed for the free models.',
  ].join('\n')
}
