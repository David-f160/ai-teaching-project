# AI Teaching Platform — adaptive teacher website

A plain **static website**: a teacher bot that **learns how you learn, then
teaches you that way**. No server, no database, no account, no subscription —
just open it in a browser.

**The idea:** this website is the **classroom** (the pages, the quiz, and the
bot's notebook about how you learn). Your **API key + model is the engine** —
the AI brain that actually teaches. Swap the engine any time; the classroom
and what it's learned about you stay.

**Live site (once GitHub Pages is on):**
https://david-f160.github.io/ai-teaching-project/

## How the adaptive teaching works — the core idea

The point of this site is that the teacher **learns how to teach YOU
better over time**, and you can see it happening. Its notebook (learner
profile v2, only in your browser, no chat transcripts stored) records:

- **Per topic:** mastery + confidence estimates (from your signals, not
  grades), attempts, what landed vs what you struggled with, difficulty
  and pace *for that topic*, stuck points/misconceptions, strengths,
  when you last studied it, and when to review it again (spaced review:
  low mastery comes back sooner).
- **Teaching strategies:** worked example, analogy, step-by-step, visual
  description, check questions, definition-first, story, hands-on —
  each tracked by outcome. A strategy only gets credit when you then
  say "I get it"; it gets marked down when you're confused. The teacher
  starts with what has worked for you (seeded by your quiz style) and
  switches away from what keeps not landing.
- **Preferences:** pace, examples/definition first, step-by-step/big
  picture, practice amount, explanation length, and tone — inferred
  from buttons and phrases like "keep it short" or "be direct", and
  editable by you any time.

The loop every reply: diagnose (or revisit your stuck point) → teach one
small chunk with the chosen strategy → exactly one check question →
adapt. "I'm confused" never repeats the same explanation: it switches
strategy (and remembers which ones failed on that topic), slows down,
shortens, and lowers difficulty. "I get it" keeps the winning strategy,
raises mastery, and levels difficulty up after a streak. Chat shows an
honest "Adapting: …" line explaining *why* it changed, tied to your
actual data ("visual description didn't land, so switching to worked
example… mastery estimate 8%").

Home shows a **Today** list — due spaced reviews first, then stuck
topics, then where you left off, each one tap from starting (it prefills
chat; nothing is recorded until you tap Send) — plus your study streak
(local calendar days; a streak ending yesterday still counts).
The **What It's Learned** page (`#/profile`) shows mastery bars, stuck
points, strengths, strategy effectiveness ("worked 2/3 times"), and
review suggestions — remove individual items or reset everything there.

With a real engine, the model receives this learner model + the chosen
strategy and can report back durable observations (validated/clamped,
hidden from you). In demo mode the same loop runs scripted — clearly
labelled not a real AI — so you can feel it adapt before adding a key.
Mastery is an estimate from signals; real teaching quality depends on
the engine/model you plug in.

## Pages

- **Home** (`#/`) — start chatting, take the quiz, add an engine key.
- **Adaptive Teacher Chat** (`#/chat`) — the teaching loop above. The header
  shows the engine rotation order (or demo/locked mode), and each reply says
  which engine actually answered.
- **Learning Style Quiz** (`#/quiz`) — 7 questions; the result seeds your
  learner profile.
- **API Keys / Vault** (`#/keys`) — create/unlock the encrypted vault, add
  engines (provider + model + key + priority), reorder them, edit them, and
  **Test engine** to check a key works before chatting.
- **What It's Learned** (`#/profile`) — your learner profile, editable,
  with a reset/delete button, and **export/import**: move your notebook +
  theme to another phone/PC as one JSON file. API keys and the vault are
  never in the file (add keys again on the new device); import validates
  and whitelists every field, shows what is in the backup, and only
  replaces your notebook after you confirm.
- **Theme AI** (`#/theme`) — tell it how the site should look in plain
  words ("dark space with neon purple", "cozy autumn classroom",
  "pastel cute", "high contrast for reading") and the whole site
  restyles live. Presets, undo, and reset included.

## Engines, the encrypted vault, and auto-switching

An **engine** is one provider + model + your API key + a priority number.
Add several engines and the chat tries them in priority order (lower =
first), **automatically switching to the next one** if the first fails —
bad key, rate limit (429), model not found, server error, or network.
Each reply says which engine/model actually answered, and whether it
switched because an earlier engine failed. "Best" here means your
priority order and actually working — not an AI quality ranking.

- **No engine / vault locked:** clearly-labelled **demo mode — not a real
  AI**. Replies are scripted, but the adaptive loop still works.
- **Free key (recommended):** [OpenRouter](https://openrouter.ai) — sign up,
  create a key, add it as an engine. Models ending in `:free`
  (default: `nvidia/nemotron-3-ultra-550b-a55b:free`) need **no
  subscription**. Free models have rate limits — that is exactly what
  auto-switching to a backup engine is for.
- **Groq** (`https://api.groq.com/openai/v1`, default model
  `llama-3.3-70b-versatile`, editable), **OpenAI**, and custom
  OpenAI-compatible endpoints (e.g. local Ollama at
  `http://localhost:11434/v1`) also work as engines.

### The vault

Keys live in an **encrypted vault in your browser**: you pick a passphrase
(8+ characters), it is stretched with PBKDF2 into an AES-GCM key, and only
ciphertext is saved in `localStorage`. The passphrase and decrypted keys
exist in memory only while the vault is unlocked — reload the page or tap
**Lock vault** and they are gone until you unlock again. Keys are never
shown back in the UI.

- **Forgot the passphrase?** Nobody can recover it or the keys inside.
  Resetting deletes only the encrypted vault (your learner profile stays),
  then you create a new vault and add keys again.
- **Old plain keys:** if the older version saved keys unencrypted, the
  vault page offers to import them into the vault and delete the plain
  copy. Until you choose, they remain unencrypted — import or delete them.
- **Secure context required:** WebCrypto only works on https, localhost,
  or a file opened directly in a modern browser. On an insecure page the
  vault says so honestly and refuses to store keys unencrypted; demo mode
  still works.

## Theme AI — tell it how to look

Open **Theme AI** (`#/theme`), type a vibe, tap **Make my theme**, and
every page restyles at once: colors, gradient, card/button colors,
corner roundness, font, spacing, and shadows. Example prompts:
`dark space with neon purple`, `cozy autumn classroom`,
`clean green and black gaming`, `pastel cute`, `deep ocean`,
`retro arcade`, `high contrast for reading`, `minimal clean`.
One-tap example chips and 8 presets (Classic Classroom, Dark Neon,
Cozy Autumn, Pastel Cute, Ocean, Forest, High Contrast, Minimal Mono)
are on the same page, plus **Undo** (previous theme) and
**Reset to default**. Your theme is saved in your browser and
survives reload.

Two honest ways a theme gets made, and the page tells you which one
happened:

- **Local generator (no key needed):** keyword logic on your device
  understands colors and moods (dark/light, neon, pastel, cozy,
  ocean, space, retro, monochrome, high-contrast, …) and builds a
  coherent theme. This is not a real AI model — it is instant, free,
  and works offline in demo mode.
- **Your AI engine (optional):** if your vault is unlocked and you
  have engines set up, your own model is asked to design the theme.
  Only your theme description is sent to that provider. Its answer
  is treated as untrusted: only validated hex colors, allowlisted
  fonts/spacing/shadows, and a clamped corner radius are applied —
  no arbitrary CSS, JavaScript, or URLs can get through. If the
  engine fails or replies with junk, the local generator makes the
  theme instead and the page says so.

Either way, readability is enforced: text, muted text, button text,
and accent colors are checked for contrast and auto-adjusted if a
combination would be hard to read (the page notes when it adjusts).

## Privacy — read this

- Your **learner profile and theme** live only in your browser
  (`localStorage`). The saved theme is just colors/fonts — no keys.
  Your **API keys** live only there too, encrypted in the vault above.
  There is no server and no account. Clear them any time: profile on the
  What It's Learned page, keys by resetting the vault, or clear site data.
- A key is sent **only to the provider you picked for that engine**,
  directly from your browser. Chat messages go to whichever engine answers
  (that is how it teaches) — do not type anything into chat you would not
  send that provider. With auto-switching, a failed attempt may also have
  sent your message to the engine that failed.
- Never share your key or vault passphrase, and never commit a key to
  GitHub. Encryption protects keys at rest in the browser; while the vault
  is unlocked, anyone using that browser session could use the site (keys
  still are not displayed). Lock the vault on a shared computer.

## Turn on the live website (GitHub Pages)

This repo contains a GitHub Actions workflow (`.github/workflows/pages.yml`)
that tests, builds, and publishes the site on every push to `main`. One time
only:

1. On GitHub, open this repo → **Settings** → **Pages**.
2. Under **Build and deployment → Source**, choose **GitHub Actions**.
3. Push to `main` (or run the workflow from the **Actions** tab).

The site then lives at https://david-f160.github.io/ai-teaching-project/

## Run it yourself (optional, for developing)

You do **not** need this just to use the website.

```bash
npm install
npm run dev          # dev server, prints a local URL
npm test             # unit tests (quiz, profile, demo loop, vault, engine fallback, Theme AI)
npm run build        # builds the static site into dist/
npm run preview      # preview the built static site
npm run standalone   # one self-contained HTML file in dist/ (open it anywhere)
```

Routing uses `#` URLs and relative asset paths, so the built site works on
GitHub Pages, any static host, a subfolder, or as a single file.

## v1.5.0 notes

Answering the teacher's check question now stays on the same topic
(before, every sentence could become a new "topic" in the notebook) —
say "teach me about …", "review …", or "new topic: …" to switch.
Engine calls time out instead of spinning forever, a failed reply has a
Retry that cannot count a button tap twice, only the last 24 turns are
sent to an engine (the notebook is the long-term memory), and provider
error text is scrubbed of key-like strings. See `CHANGELOG.md`.

## Tech

React + Vite + Tailwind CSS. No backend. Preferences, learner profile, and theme
live in `localStorage`; API keys live there only as vault ciphertext.
