# Changelog

## 1.5.0 — 2026-12-19 (local build, not yet published)

### New
- **Today on Home:** study streak (local days) + one ordered queue —
  due spaced reviews (weakest/overdue first), stuck topics, then
  continue where you left off. Tapping prefills chat; nothing is
  recorded until you tap Send.
- **Move your classroom:** export/import the learner notebook + theme
  as one JSON file from What It's Learned. No API keys, no vault, no
  chat transcripts, ever. Import is size-capped, format-checked,
  field-whitelisted (a tampered file cannot smuggle a key or CSS),
  previewed, and only replaces your notebook after you confirm.
- Chat: Retry after an engine failure, "clear this chat (keeps the
  notebook)", screen-reader live region/labels, 44px+ tap targets,
  no iOS focus-zoom, reduced-motion support, visible focus rings.

### Fixed
- **Notebook corruption:** every free-text message used to become a new
  topic, so answering a check question ("the denominator is the bottom
  number") or saying "keep it short" created fake topics and lost your
  place. Now only explicit requests switch topics ("teach me about…",
  "can you explain…?", "I'm confused about…", "quiz me on…",
  "new topic:…"), or the first substantive message.
- A long "I'm confused" streak could eventually reteach with the exact
  strategy that just failed; it never does now.
- The 30-topic cap could delete the topic you were studying; it keeps
  the current topic, then the most recent. Session history grew from
  20 to 120 entries so streaks are real, and session dates are local
  (an 11pm session is not "tomorrow" in UTC).
- Saved/imported profile JSON is field-whitelisted — unknown fields
  (including anything key-like) no longer ride into localStorage;
  invalid dates are dropped instead of breaking review scheduling.
- Engine calls have deadlines (45s chat / 15s test) instead of spinning
  forever; a custom engine with no URL fails plainly instead of calling
  a relative path; only the last 24 turns are sent (cost/context);
  provider error text is scrubbed of your key and key-like strings;
  content-parts provider replies are read; Retry never re-applies a
  signal, so mastery cannot move twice for one tap.

### Honest limits
- Still not tested with a real API key. Demo mode remains scripted and
  clearly labelled. Mastery/streaks come from your signals and session
  dates, not grades. Chat transcripts are still not stored, on purpose.

## 1.4.0 — 2026-12-14
Adaptive learner profile v2, encrypted vault, multi-engine fallback,
Theme AI, 50 tests. (Summarised from the README; no earlier changelog.)
