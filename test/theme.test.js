import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  DEFAULT_THEME, PRESET_THEMES, generateLocalTheme, generateTheme,
  sanitizeTheme, parseAiTheme, contrastRatio, isHexColor,
  loadTheme, saveTheme, themeToCssVars, THEME_KEY,
} from '../src/lib/theme.js'

function luminance(hex) {
  const n = parseInt(hex.slice(1), 16)
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => v / 255)
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
function hueOf(hex) {
  const n = parseInt(hex.slice(1), 16)
  const r = ((n >> 16) & 255) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255
  const max = Math.max(r, g, b), min = Math.min(r, g, b)
  if (max === min) return 0
  const d = max - min
  let h
  if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) * 60
  else if (max === g) h = ((b - r) / d + 2) * 60
  else h = ((r - g) / d + 4) * 60
  return h
}

test('local: dark space neon purple -> dark bg, purple-ish primary, readable', () => {
  const { theme, source } = generateLocalTheme('dark space with neon purple')
  assert.equal(source, 'local')
  assert.equal(theme.mode, 'dark')
  assert.ok(luminance(theme.colors.background) < 0.15, theme.colors.background)
  const hue = hueOf(theme.colors.primary)
  assert.ok(hue > 240 && hue < 310, `primary hue ${hue}`)
  assert.ok(contrastRatio(theme.colors.text, theme.colors.surface) >= 4.5)
  assert.ok(contrastRatio(theme.colors.primaryText, theme.colors.primary) >= 4.5)
})

test('local: pastel cute -> light theme, rounded font, big radius', () => {
  const { theme } = generateLocalTheme('pastel cute')
  assert.equal(theme.mode, 'light')
  assert.ok(luminance(theme.colors.background) > 0.8)
  assert.equal(theme.font, 'rounded')
  assert.ok(theme.radius >= 20)
})

test('local: high contrast -> very strong text contrast', () => {
  const { theme } = generateLocalTheme('high contrast for reading')
  assert.ok(contrastRatio(theme.colors.text, theme.colors.background) >= 12)
  assert.ok(contrastRatio(theme.colors.text, theme.colors.surface) >= 12)
  assert.equal(theme.shadow, 'none')
})

test('local: named colors respected — green and black gaming', () => {
  const { theme } = generateLocalTheme('clean green and black gaming')
  assert.equal(theme.mode, 'dark')
  assert.ok(luminance(theme.colors.background) < 0.08, theme.colors.background)
  const hue = hueOf(theme.colors.primary)
  assert.ok(hue > 100 && hue < 180, `primary hue ${hue} should be green-ish`)
})

test('local: cozy autumn is warm; ocean is blue-ish; unknown words stay sane', () => {
  const cozy = generateLocalTheme('cozy autumn classroom').theme
  assert.ok(hueOf(cozy.colors.primary) < 60, 'warm hue')
  assert.equal(cozy.font, 'serif')
  const ocean = generateLocalTheme('deep ocean').theme
  const oh = hueOf(ocean.colors.primary)
  assert.ok(oh > 180 && oh < 230, `ocean hue ${oh}`)
  const unknown = generateLocalTheme('flibberty gibbet zzz').theme
  for (const value of Object.values(unknown.colors)) assert.ok(isHexColor(value), value)
  assert.ok(contrastRatio(unknown.colors.text, unknown.colors.surface) >= 4.5)
  const empty = generateLocalTheme('').theme
  assert.ok(isHexColor(empty.colors.primary))
})

test('sanitize: rejects url(), javascript:, arbitrary CSS, bad hex; clamps tokens', () => {
  const dirty = {
    name: 'Evil url(javascript:alert(1))',
    mode: 'dark',
    colors: {
      background: 'url(https://evil.example/x.png)',
      surface: 'javascript:alert(1)',
      primary: '#12zz99',
      text: '#ffffff; background:red',
      accent: '#a855f7',
    },
    radius: 9999,
    font: 'url(evil)',
    density: 'huge',
    shadow: 'expression(alert(1))',
    css: 'body{display:none}',
  }
  const clean = sanitizeTheme(dirty)
  assert.equal(clean.colors.background, DEFAULT_THEME.colors.background)
  assert.equal(clean.colors.surface, DEFAULT_THEME.colors.surface)
  assert.equal(clean.colors.primary, DEFAULT_THEME.colors.primary)
  // Valid hex survives (possibly darkened a touch for contrast on white).
  assert.ok(isHexColor(clean.colors.accent))
  assert.ok(hueOf(clean.colors.accent) > 240 && hueOf(clean.colors.accent) < 310)
  assert.equal(clean.radius, 28)
  assert.equal(clean.font, DEFAULT_THEME.font)
  assert.equal(clean.density, DEFAULT_THEME.density)
  assert.equal(clean.shadow, DEFAULT_THEME.shadow)
  assert.ok(!JSON.stringify(clean).includes('evil'))
  assert.ok(!JSON.stringify(clean).includes('javascript'))
  assert.ok(!('css' in clean))
  for (const value of Object.values(clean.colors)) assert.ok(isHexColor(value), value)
})

test('sanitize: unreadable combos are auto-adjusted to readable', () => {
  const clean = sanitizeTheme({
    name: 'Unreadable',
    colors: {
      background: '#888888', backgroundAlt: '#888888', surface: '#999999',
      surfaceAlt: '#999999', text: '#777777', muted: '#888888',
      primary: '#777777', primaryText: '#888888', secondary: '#777777',
      secondaryText: '#888888', accent: '#999999', border: '#aaaaaa',
    },
    radius: -50, font: 'mono', density: 'compact', shadow: 'glow',
  })
  assert.equal(clean.radius, 0)
  assert.equal(clean.font, 'mono')
  assert.ok(contrastRatio(clean.colors.text, clean.colors.surface) >= 4.5)
  assert.ok(contrastRatio(clean.colors.primaryText, clean.colors.primary) >= 4.5)
  assert.ok(contrastRatio(clean.colors.muted, clean.colors.surface) >= 4.5)
})

test('contrast helper: black/white is 21, same color is 1', () => {
  assert.ok(Math.abs(contrastRatio('#000000', '#ffffff') - 21) < 0.1)
  assert.equal(contrastRatio('#123456', '#123456'), 1)
  assert.equal(contrastRatio('not-a-color', '#ffffff'), 1)
})

test('presets: at least 6, all valid and readable', () => {
  assert.ok(PRESET_THEMES.length >= 6)
  const names = PRESET_THEMES.map((t) => t.name)
  for (const expected of ['Dark Neon', 'Cozy Autumn', 'Pastel Cute', 'Ocean', 'High Contrast']) {
    assert.ok(names.includes(expected), expected)
  }
  for (const preset of PRESET_THEMES) {
    const clean = sanitizeTheme(preset)
    assert.ok(contrastRatio(clean.colors.text, clean.colors.surface) >= 4.5, preset.name)
    assert.ok(contrastRatio(clean.colors.primaryText, clean.colors.primary) >= 4.5, preset.name)
  }
})

test('persistence: save/load round-trip, junk falls back to default', () => {
  const store = new Map()
  const storage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, v),
    removeItem: (k) => store.delete(k),
  }
  const { theme } = generateLocalTheme('dark space with neon purple')
  saveTheme(theme, storage)
  assert.ok(store.has(THEME_KEY))
  assert.ok(!store.get(THEME_KEY).includes('apiKey'))
  const loaded = loadTheme(storage)
  assert.equal(loaded.name, theme.name)
  assert.equal(loaded.colors.primary, theme.colors.primary)
  store.set(THEME_KEY, '{not json!!')
  assert.equal(loadTheme(storage).name, DEFAULT_THEME.name)
  store.set(THEME_KEY, JSON.stringify({ colors: { background: 'url(evil)' }, font: 'evil' }))
  const normalized = loadTheme(storage)
  assert.equal(normalized.colors.background, DEFAULT_THEME.colors.background)
  assert.equal(normalized.font, DEFAULT_THEME.font)
})

test('css vars: only safe values, radius/font from allowlist', () => {
  const vars = themeToCssVars({ ...DEFAULT_THEME, radius: 500, font: 'evil' })
  assert.equal(vars['--theme-radius'], '28px')
  assert.ok(!vars['--theme-font'].includes('evil'))
  assert.ok(isHexColor(vars['--theme-primary']))
})

test('ai parse: valid JSON theme accepted and sanitized; junk rejected', () => {
  const good = parseAiTheme('Here you go: {"name":"Lava","mode":"dark","colors":{"background":"#1a0505","backgroundAlt":"#330a0a","surface":"#2a0a0a","surfaceAlt":"#3d1010","text":"#fff7ed","muted":"#fdba74","primary":"#ea580c","primaryText":"#ffffff","secondary":"#dc2626","secondaryText":"#ffffff","accent":"#fb923c","border":"#7c2d12"},"radius":10,"font":"display","density":"comfortable","shadow":"glow"} hope you like it')
  assert.ok(good)
  assert.equal(good.theme.name, 'Lava')
  assert.equal(good.theme.mode, 'dark')
  assert.equal(parseAiTheme('no json here'), null)
  assert.equal(parseAiTheme('{"colors":{"background":"url(evil)","primary":"red"}}'), null)
  assert.equal(parseAiTheme(''), null)
})

test('generateTheme: no engines -> local; engine success -> engine; engine junk/failure -> local fallback', async () => {
  const localOnly = await generateTheme({ prompt: 'pastel cute', engines: [] })
  assert.equal(localOnly.source, 'local')

  const engines = [{ id: 'e1', name: 'Fake Engine', provider: 'openrouter', model: 'fake-model', priority: 1, apiKey: 'sk-fake-test-key' }]
  const okFetch = async () => ({
    ok: true,
    json: async () => ({
      choices: [{ message: { content: '{"name":"Ocean AI","mode":"light","colors":{"background":"#ecfeff","backgroundAlt":"#cffafe","surface":"#ffffff","surfaceAlt":"#e0f7fa","text":"#083344","muted":"#155e75","primary":"#0369a1","primaryText":"#ffffff","secondary":"#0e7490","secondaryText":"#ffffff","accent":"#075985","border":"#a5f3fc"},"radius":18,"font":"rounded","density":"comfortable","shadow":"soft"}' } }],
    }),
  })
  const fromEngine = await generateTheme({ prompt: 'ocean', engines, fetchImpl: okFetch })
  assert.equal(fromEngine.source, 'engine')
  assert.equal(fromEngine.theme.name, 'Ocean AI')
  assert.equal(fromEngine.engineName, 'Fake Engine')

  const junkFetch = async () => ({
    ok: true,
    json: async () => ({ choices: [{ message: { content: 'sure! use some blue lol' } }] }),
  })
  const junk = await generateTheme({ prompt: 'ocean', engines, fetchImpl: junkFetch })
  assert.equal(junk.source, 'local-fallback')
  assert.ok(junk.note.includes('local generator'))

  const failFetch = async () => { throw new Error('network down') }
  const failed = await generateTheme({ prompt: 'ocean', engines, fetchImpl: failFetch })
  assert.equal(failed.source, 'local-fallback')
  assert.ok(isHexColor(failed.theme.colors.primary))

  const forcedLocal = await generateTheme({ prompt: 'ocean', engines, useEngine: false, fetchImpl: okFetch })
  assert.equal(forcedLocal.source, 'local')
})
