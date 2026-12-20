// Theme AI for the teaching website.
//
// Two honest paths:
// 1. Local generator (no key needed): understands plain words like
//    "dark space with neon purple" and deterministically builds a theme.
//    This is keyword logic on the device, not a real AI model.
// 2. Real engine (optional): if the vault is unlocked and engines exist,
//    the user's own AI model is asked for theme JSON. Every value is
//    validated/clamped against an allowlist before it touches the page —
//    no arbitrary CSS, JS, or URLs can get through. Any failure or bad
//    output falls back to the local generator, and the UI says which
//    path made the theme.
//
// Themes are plain design tokens applied as CSS variables. Only the
// theme itself is saved in localStorage — never keys or passphrases.
import { sendChatWithFallback } from './chatApi.js'

export const THEME_KEY = 'ai_teaching_theme'
export const PREVIOUS_THEME_KEY = 'ai_teaching_theme_previous'

export const FONT_STACKS = {
  system: "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif",
  rounded: "'Comic Sans MS', 'Chalkboard SE', 'Segoe UI Rounded', system-ui, sans-serif",
  serif: "Georgia, 'Times New Roman', serif",
  mono: "ui-monospace, 'SF Mono', Menlo, Consolas, monospace",
  display: "'Trebuchet MS', 'Segoe UI', system-ui, sans-serif",
}
const FONTS = Object.keys(FONT_STACKS)
const DENSITIES = ['compact', 'comfortable', 'roomy']
const SHADOWS = ['none', 'soft', 'strong', 'glow']
const COLOR_FIELDS = [
  'background', 'backgroundAlt', 'surface', 'surfaceAlt', 'text', 'muted',
  'primary', 'primaryText', 'secondary', 'secondaryText', 'accent', 'border',
]

// --- Color math -------------------------------------------------------

export function isHexColor(value) {
  return typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value.trim())
}

function hexToRgb(hex) {
  const n = parseInt(hex.slice(1), 16)
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 }
}

function rgbToHex({ r, g, b }) {
  const part = (v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')
  return `#${part(r)}${part(g)}${part(b)}`
}

export function hslToHex(h, s, l) {
  const hue = ((h % 360) + 360) % 360
  const sat = Math.max(0, Math.min(100, s)) / 100
  const light = Math.max(0, Math.min(100, l)) / 100
  const c = (1 - Math.abs(2 * light - 1)) * sat
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1))
  const m = light - c / 2
  let rgb
  if (hue < 60) rgb = [c, x, 0]
  else if (hue < 120) rgb = [x, c, 0]
  else if (hue < 180) rgb = [0, c, x]
  else if (hue < 240) rgb = [0, x, c]
  else if (hue < 300) rgb = [x, 0, c]
  else rgb = [c, 0, x]
  return rgbToHex({ r: (rgb[0] + m) * 255, g: (rgb[1] + m) * 255, b: (rgb[2] + m) * 255 })
}

function hexToHsl(hex) {
  const { r, g, b } = hexToRgb(hex)
  const rn = r / 255, gn = g / 255, bn = b / 255
  const max = Math.max(rn, gn, bn), min = Math.min(rn, gn, bn)
  const l = (max + min) / 2
  if (max === min) return { h: 0, s: 0, l: l * 100 }
  const d = max - min
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min)
  let h
  if (max === rn) h = ((gn - bn) / d + (gn < bn ? 6 : 0)) * 60
  else if (max === gn) h = ((bn - rn) / d + 2) * 60
  else h = ((rn - gn) / d + 4) * 60
  return { h, s: s * 100, l: l * 100 }
}

function mixHex(a, b, amount) {
  const ca = hexToRgb(a), cb = hexToRgb(b)
  return rgbToHex({
    r: ca.r + (cb.r - ca.r) * amount,
    g: ca.g + (cb.g - ca.g) * amount,
    b: ca.b + (cb.b - ca.b) * amount,
  })
}

function relativeLuminance(hex) {
  const { r, g, b } = hexToRgb(hex)
  const channel = (v) => {
    const s = v / 255
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b)
}

export function contrastRatio(a, b) {
  if (!isHexColor(a) || !isHexColor(b)) return 1
  const la = relativeLuminance(a), lb = relativeLuminance(b)
  const [hi, lo] = la >= lb ? [la, lb] : [lb, la]
  return (hi + 0.05) / (lo + 0.05)
}

function bestTextOn(bg) {
  return contrastRatio('#ffffff', bg) >= contrastRatio('#111111', bg) ? '#ffffff' : '#111111'
}

// Nudge a color's lightness until `fg` on it (or it on `bg`) is readable.
function adjustForContrast(color, against, target = 4.5) {
  if (contrastRatio(color, against) >= target) return color
  const hsl = hexToHsl(color)
  const darken = relativeLuminance(against) > 0.18
  let { l } = hsl
  for (let i = 0; i < 40; i++) {
    l += darken ? -2.5 : 2.5
    if (l < 0 || l > 100) break
    const candidate = hslToHex(hsl.h, hsl.s, Math.max(0, Math.min(100, l)))
    if (contrastRatio(candidate, against) >= target) return candidate
  }
  return bestTextOn(against) === '#ffffff' ? '#111111' : '#ffffff'
}

// --- Theme shape, defaults, presets -----------------------------------

export const DEFAULT_THEME = {
  name: 'Classic Classroom',
  mode: 'light',
  colors: {
    background: '#eef2ff', backgroundAlt: '#ede9fe', surface: '#ffffff',
    surfaceAlt: '#eef2ff', text: '#1e1b4b', muted: '#4b5563',
    primary: '#4f46e5', primaryText: '#ffffff', secondary: '#7c3aed',
    secondaryText: '#ffffff', accent: '#6d28d9', border: '#c7d2fe',
  },
  radius: 16, font: 'system', density: 'comfortable', shadow: 'soft',
}

function preset(name, mode, colors, extra = {}) {
  return { name, mode, colors: { ...DEFAULT_THEME.colors, ...colors }, radius: 16, font: 'system', density: 'comfortable', shadow: 'soft', ...extra }
}

export const PRESET_THEMES = [
  DEFAULT_THEME,
  preset('Dark Neon', 'dark', {
    background: '#070312', backgroundAlt: '#160a33', surface: '#140b2e',
    surfaceAlt: '#1e1245', text: '#f5f3ff', muted: '#c4b5fd',
    primary: '#a855f7', primaryText: '#ffffff', secondary: '#22d3ee',
    secondaryText: '#082f3a', accent: '#e879f9', border: '#4c1d95',
  }, { radius: 14, font: 'display', shadow: 'glow' }),
  preset('Cozy Autumn', 'light', {
    background: '#fdf3e3', backgroundAlt: '#fbe3c2', surface: '#fffaf0',
    surfaceAlt: '#fdeeda', text: '#431407', muted: '#7c4a2d',
    primary: '#c2410c', primaryText: '#ffffff', secondary: '#b45309',
    secondaryText: '#ffffff', accent: '#9a3412', border: '#f0c9a0',
  }, { radius: 20, font: 'serif', density: 'roomy' }),
  preset('Pastel Cute', 'light', {
    background: '#fdf2f8', backgroundAlt: '#e0e7ff', surface: '#ffffff',
    surfaceAlt: '#fce7f3', text: '#4a044e', muted: '#86198f',
    primary: '#ec4899', primaryText: '#ffffff', secondary: '#8b5cf6',
    secondaryText: '#ffffff', accent: '#db2777', border: '#f9a8d4',
  }, { radius: 24, font: 'rounded' }),
  preset('Ocean', 'light', {
    background: '#ecfeff', backgroundAlt: '#cffafe', surface: '#ffffff',
    surfaceAlt: '#e0f7fa', text: '#083344', muted: '#155e75',
    primary: '#0369a1', primaryText: '#ffffff', secondary: '#0e7490',
    secondaryText: '#ffffff', accent: '#075985', border: '#a5f3fc',
  }, { radius: 18, font: 'rounded' }),
  preset('Forest', 'dark', {
    background: '#0a1a12', backgroundAlt: '#123524', surface: '#10261a',
    surfaceAlt: '#1a3a28', text: '#ecfdf5', muted: '#a7d7bb',
    primary: '#22c55e', primaryText: '#052e12', secondary: '#84cc16',
    secondaryText: '#1a2e05', accent: '#4ade80', border: '#245c3a',
  }, { radius: 16, font: 'serif' }),
  preset('High Contrast', 'light', {
    background: '#ffffff', backgroundAlt: '#ffffff', surface: '#ffffff',
    surfaceAlt: '#f2f2f2', text: '#000000', muted: '#222222',
    primary: '#0000cc', primaryText: '#ffffff', secondary: '#000000',
    secondaryText: '#ffffff', accent: '#0000cc', border: '#000000',
  }, { radius: 4, font: 'system', density: 'roomy', shadow: 'none' }),
  preset('Minimal Mono', 'light', {
    background: '#fafafa', backgroundAlt: '#f0f0f0', surface: '#ffffff',
    surfaceAlt: '#f4f4f5', text: '#18181b', muted: '#52525b',
    primary: '#27272a', primaryText: '#ffffff', secondary: '#52525b',
    secondaryText: '#ffffff', accent: '#27272a', border: '#d4d4d8',
  }, { radius: 10, font: 'system', density: 'compact', shadow: 'none' }),
]

// --- Validation / sanitization -----------------------------------------
// Anything that is not an allowlisted token is dropped and replaced with
// the fallback. This is what makes real-engine output safe to apply:
// hex colors only, font/density/shadow from fixed lists, radius clamped,
// no url()/javascript:/arbitrary CSS anywhere.

function cleanName(value, fallback) {
  if (typeof value !== 'string') return fallback
  if (/url\s*\(|javascript:|<|>|{|}|;/.test(value)) return fallback
  const clean = value.replace(/[^\p{L}\p{N} '&\-]/gu, '').trim().slice(0, 48)
  return clean || fallback
}

export function ensureReadable(theme) {
  const adjustments = []
  const colors = { ...theme.colors }

  const textTarget = contrastRatio(colors.text, colors.surface) >= contrastRatio(colors.text, colors.background)
    ? colors.surface : colors.background
  if (contrastRatio(colors.text, colors.surface) < 4.5 || contrastRatio(colors.text, colors.background) < 4.5) {
    const fixed = bestTextOn(textTarget)
    if (fixed !== colors.text) { colors.text = fixed; adjustments.push('text color adjusted for readability') }
  }
  if (contrastRatio(colors.muted, colors.surface) < 4.5) {
    let muted = colors.muted
    for (let i = 0; i < 20 && contrastRatio(muted, colors.surface) < 4.5; i++) {
      muted = mixHex(muted, colors.text, 0.18)
    }
    if (muted !== colors.muted) { colors.muted = muted; adjustments.push('muted text darkened/lightened so it stays readable') }
  }
  for (const [bgField, textField] of [['primary', 'primaryText'], ['secondary', 'secondaryText']]) {
    colors[textField] = bestTextOn(colors[bgField])
    if (contrastRatio(colors[textField], colors[bgField]) < 4.5) {
      colors[bgField] = adjustForContrast(colors[bgField], colors[textField])
      adjustments.push(`${bgField} color adjusted so button text stays readable`)
    }
  }
  if (contrastRatio(colors.accent, colors.surface) < 4.5) {
    colors.accent = adjustForContrast(colors.accent, colors.surface)
    adjustments.push('accent color adjusted for readability')
  }
  return { theme: { ...theme, colors }, adjustments }
}

export function sanitizeTheme(input, fallback = DEFAULT_THEME) {
  if (!input || typeof input !== 'object') return { ...fallback, colors: { ...fallback.colors } }
  const rawColors = (input.colors && typeof input.colors === 'object') ? input.colors : input
  const colors = {}
  for (const field of COLOR_FIELDS) {
    const value = rawColors[field]
    colors[field] = isHexColor(value) ? value.trim().toLowerCase() : fallback.colors[field]
  }
  const radiusRaw = typeof input.radius === 'number' ? input.radius : Number(input.radius)
  const radius = Number.isFinite(radiusRaw) ? Math.max(0, Math.min(28, Math.round(radiusRaw))) : fallback.radius
  const font = FONTS.includes(input.font) ? input.font : fallback.font
  const density = DENSITIES.includes(input.density) ? input.density : fallback.density
  const shadow = SHADOWS.includes(input.shadow) ? input.shadow : fallback.shadow
  const mode = input.mode === 'dark' || input.mode === 'light'
    ? input.mode
    : (relativeLuminance(colors.background) < 0.18 ? 'dark' : 'light')
  const theme = {
    name: cleanName(input.name, fallback.name), mode, colors, radius, font, density, shadow,
  }
  return ensureReadable(theme).theme
}

export function normalizeTheme(input) {
  return sanitizeTheme(input, DEFAULT_THEME)
}

// --- Local generator (no key needed) -----------------------------------

const NAMED_COLORS = {
  purple: 270, violet: 262, indigo: 239, blue: 217, cyan: 190, teal: 174,
  green: 142, lime: 84, yellow: 48, gold: 45, orange: 25, red: 0,
  pink: 330, magenta: 300, brown: 24, black: null, white: null,
  gray: null, grey: null, silver: null,
}

function findNamedColors(text) {
  const found = []
  for (const name of Object.keys(NAMED_COLORS)) {
    const match = new RegExp(`\\b${name}\\b`).exec(text)
    if (match) found.push({ name, hue: NAMED_COLORS[name], index: match.index })
  }
  return found.sort((a, b) => a.index - b.index)
}

const MOODS = [
  { keys: ['high contrast', 'high-contrast', 'easy to read', 'readable', 'accessibility'], hue: 240, sat: 90, font: 'system', radius: 4, shadow: 'none', density: 'roomy', highContrast: true },
  { keys: ['space', 'galaxy', 'cosmic', 'stars', 'nebula', 'astronaut'], hue: 262, sat: 85, dark: true, font: 'display', radius: 14, shadow: 'glow' },
  { keys: ['neon', 'cyber', 'cyberpunk', 'glow', 'glowing'], hue: 290, sat: 100, dark: true, font: 'display', radius: 14, shadow: 'glow' },
  { keys: ['gaming', 'game', 'esports', 'console'], hue: 142, sat: 85, dark: true, font: 'display', radius: 8, shadow: 'glow' },
  { keys: ['ocean', 'sea', 'underwater', 'beach', 'wave', 'mermaid'], hue: 199, sat: 80, font: 'rounded', radius: 18, shadow: 'soft' },
  { keys: ['nature', 'forest', 'jungle', 'garden', 'earth'], hue: 142, sat: 55, font: 'serif', radius: 16, shadow: 'soft' },
  { keys: ['sunset', 'sunrise', 'dusk', 'dawn'], hue: 18, sat: 85, font: 'rounded', radius: 18, shadow: 'soft', altHueShift: 300 },
  { keys: ['autumn', 'fall', 'cozy', 'cosy', 'warm', 'classroom', 'coffee', 'cabin'], hue: 28, sat: 65, font: 'serif', radius: 20, shadow: 'soft', density: 'roomy' },
  { keys: ['pastel', 'cute', 'candy', 'kawaii', 'soft pink', 'bubblegum'], hue: 330, sat: 70, light: true, pastel: true, font: 'rounded', radius: 24, shadow: 'soft' },
  { keys: ['retro', 'vintage', '80s', '90s', 'arcade'], hue: 35, sat: 75, font: 'display', radius: 6, shadow: 'strong', altHueShift: 150 },
  { keys: ['monochrome', 'black and white', 'grayscale', 'greyscale'], hue: 0, sat: 0, font: 'system', radius: 8, shadow: 'none', mono: true },
  { keys: ['minimal', 'clean', 'simple', 'modern', 'professional'], hue: 230, sat: 25, light: true, font: 'system', radius: 10, shadow: 'none', density: 'compact' },
  { keys: ['royal', 'luxury', 'elegant', 'fancy'], hue: 265, sat: 60, dark: true, font: 'serif', radius: 12, shadow: 'strong' },
  { keys: ['ice', 'snow', 'winter', 'frozen'], hue: 200, sat: 60, light: true, font: 'rounded', radius: 18, shadow: 'soft' },
  { keys: ['fire', 'lava', 'volcano', 'dragon'], hue: 12, sat: 90, dark: true, font: 'display', radius: 10, shadow: 'glow' },
]

function titleCase(text) {
  return text.replace(/\b\w/g, (c) => c.toUpperCase())
}

export function generateLocalTheme(prompt) {
  const raw = String(prompt || '').trim()
  const text = raw.toLowerCase()
  const named = findNamedColors(text)
  const mood = MOODS.find((m) => m.keys.some((k) => text.includes(k)))

  const wantsDark = /\b(dark|black|night|midnight)\b/.test(text) || mood?.dark
  const wantsLight = /\b(light|bright|white)\b/.test(text) || mood?.light
  const dark = mood?.highContrast ? /\b(dark|black|night)\b/.test(text) : (wantsDark && !wantsLight ? true : wantsDark && !mood?.light)

  const hueNamed = named.filter((c) => c.hue !== null)
  const primaryHue = hueNamed[0]?.hue ?? mood?.hue ?? 250
  const secondaryHue = hueNamed[1]?.hue ?? (primaryHue + (mood?.altHueShift ?? 40))
  const sat = mood?.mono ? 0 : (mood?.sat ?? 70)
  const pastel = Boolean(mood?.pastel)

  let colors
  if (mood?.highContrast) {
    colors = dark
      ? { background: '#000000', backgroundAlt: '#000000', surface: '#0a0a0a', surfaceAlt: '#1a1a1a', text: '#ffffff', muted: '#f2f2f2', primary: hslToHex(primaryHue, 100, 72), primaryText: '#000000', secondary: '#ffffff', secondaryText: '#000000', accent: hslToHex(primaryHue, 100, 78), border: '#ffffff' }
      : { background: '#ffffff', backgroundAlt: '#ffffff', surface: '#ffffff', surfaceAlt: '#f2f2f2', text: '#000000', muted: '#222222', primary: hslToHex(primaryHue, 100, 38), primaryText: '#ffffff', secondary: '#000000', secondaryText: '#ffffff', accent: hslToHex(primaryHue, 100, 32), border: '#000000' }
  } else if (dark) {
    const bgSat = Math.min(sat, 55)
    colors = {
      background: hslToHex(primaryHue, bgSat, 7),
      backgroundAlt: hslToHex(secondaryHue, bgSat, 12),
      surface: hslToHex(primaryHue, Math.min(sat, 45), 13),
      surfaceAlt: hslToHex(primaryHue, Math.min(sat, 45), 18),
      text: hslToHex(primaryHue, 25, 96),
      muted: hslToHex(primaryHue, 20, 80),
      primary: hslToHex(primaryHue, sat, mood?.shadow === 'glow' ? 64 : 60),
      primaryText: '#ffffff',
      secondary: hslToHex(secondaryHue, sat, 58),
      secondaryText: '#ffffff',
      accent: hslToHex(secondaryHue, Math.min(100, sat + 10), 72),
      border: hslToHex(primaryHue, 35, 30),
    }
    // "green and black": black named -> near-black background.
    if (named.some((c) => c.name === 'black')) {
      colors.background = '#050505'
      colors.backgroundAlt = hslToHex(primaryHue, 45, 10)
      colors.surface = '#101010'
      colors.surfaceAlt = '#1a1a1a'
      colors.border = hslToHex(primaryHue, 40, 26)
    }
  } else {
    const bgSat = pastel ? 70 : Math.min(sat, 60)
    colors = {
      background: hslToHex(primaryHue, bgSat, pastel ? 95 : 96),
      backgroundAlt: hslToHex(secondaryHue, bgSat, pastel ? 90 : 91),
      surface: hslToHex(primaryHue, pastel ? 60 : 40, 99),
      surfaceAlt: hslToHex(primaryHue, bgSat, 93),
      text: hslToHex(primaryHue, 35, 15),
      muted: hslToHex(primaryHue, 22, 36),
      primary: hslToHex(primaryHue, pastel ? 75 : sat, pastel ? 62 : 47),
      primaryText: '#ffffff',
      secondary: hslToHex(secondaryHue, pastel ? 70 : sat, pastel ? 66 : 50),
      secondaryText: '#ffffff',
      accent: hslToHex(primaryHue, Math.min(100, sat + 5), 42),
      border: hslToHex(primaryHue, 55, 82),
    }
  }

  const name = raw
    ? titleCase(raw.replace(/[^\p{L}\p{N} '\-]/gu, '').trim().slice(0, 42)) || 'Custom Theme'
    : 'Custom Theme'

  const theme = {
    name,
    mode: dark ? 'dark' : 'light',
    colors,
    radius: mood?.radius ?? 16,
    font: mood?.font ?? 'system',
    density: mood?.density ?? 'comfortable',
    shadow: mood?.shadow ?? 'soft',
  }
  const { theme: readable, adjustments } = ensureReadable(theme)
  return { theme: readable, adjustments, source: 'local' }
}

// --- Real-engine generation (optional, validated) ----------------------

export function buildThemeMessages(prompt) {
  return [
    {
      role: 'system',
      content:
        'You design website color themes. Reply with ONLY a JSON object, no markdown, no explanation. ' +
        'Schema: {"name": string, "mode": "light"|"dark", "colors": {"background": "#rrggbb", "backgroundAlt": "#rrggbb", ' +
        '"surface": "#rrggbb", "surfaceAlt": "#rrggbb", "text": "#rrggbb", "muted": "#rrggbb", "primary": "#rrggbb", ' +
        '"primaryText": "#rrggbb", "secondary": "#rrggbb", "secondaryText": "#rrggbb", "accent": "#rrggbb", "border": "#rrggbb"}, ' +
        '"radius": number 0-28, "font": "system"|"rounded"|"serif"|"mono"|"display", ' +
        '"density": "compact"|"comfortable"|"roomy", "shadow": "none"|"soft"|"strong"|"glow"}. ' +
        'Text must be readable on surface and background. No CSS, no URLs, hex colors only.',
    },
    { role: 'user', content: `Make a theme: ${String(prompt || '').slice(0, 300)}` },
  ]
}

export function parseAiTheme(text) {
  if (typeof text !== 'string') return null
  const match = text.match(/\{[\s\S]*\}/)
  if (!match) return null
  let parsed
  try { parsed = JSON.parse(match[0]) } catch { return null }
  if (!parsed || typeof parsed !== 'object') return null
  const rawColors = (parsed.colors && typeof parsed.colors === 'object') ? parsed.colors : parsed
  const validCount = COLOR_FIELDS.filter((f) => isHexColor(rawColors[f])).length
  // Require the core of a real theme; a couple of stray hexes is not one.
  if (!isHexColor(rawColors.background) || !isHexColor(rawColors.primary) || validCount < 5) return null
  const { theme, adjustments } = ensureReadable(sanitizeTheme(parsed))
  return { theme, adjustments }
}

// Returns { theme, adjustments, source: 'local'|'engine'|'local-fallback',
// engineName?, model?, note? }. The theme prompt sent to a provider is
// only the user's theme description — no profile, no keys in the text.
export async function generateTheme({ prompt, engines = [], useEngine = true, fetchImpl } = {}) {
  const local = generateLocalTheme(prompt)
  if (!useEngine || !engines.length) return { ...local, source: 'local' }
  try {
    const result = await sendChatWithFallback({
      engines,
      messages: buildThemeMessages(prompt),
      ...(fetchImpl ? { fetchImpl } : {}),
    })
    const parsed = parseAiTheme(result.text)
    if (!parsed) {
      return { ...local, source: 'local-fallback', note: 'Your AI engine replied, but not with a usable theme, so the local generator made this one instead.' }
    }
    return {
      theme: parsed.theme,
      adjustments: parsed.adjustments,
      source: 'engine',
      engineName: result.engine?.name,
      model: result.model,
    }
  } catch {
    return { ...local, source: 'local-fallback', note: 'Your AI engines could not be reached, so the local generator made this theme instead.' }
  }
}

// --- Applying + persistence ---------------------------------------------

const SHADOW_VALUES = {
  none: 'none',
  soft: '0 10px 30px rgba(0,0,0,0.12)',
  strong: '0 18px 45px rgba(0,0,0,0.28)',
  glow: '0 0 28px var(--theme-primary)',
}
const DENSITY_FONT = { compact: '15px', comfortable: '16px', roomy: '17px' }

export function themeToCssVars(theme) {
  const t = normalizeTheme(theme)
  const c = t.colors
  return {
    '--theme-bg': c.background,
    '--theme-bg-alt': c.backgroundAlt,
    '--theme-surface': c.surface,
    '--theme-surface-alt': c.surfaceAlt,
    '--theme-text': c.text,
    '--theme-muted': c.muted,
    '--theme-primary': c.primary,
    '--theme-primary-text': c.primaryText,
    '--theme-secondary': c.secondary,
    '--theme-secondary-text': c.secondaryText,
    '--theme-accent': c.accent,
    '--theme-border': c.border,
    '--theme-radius': `${t.radius}px`,
    '--theme-font': FONT_STACKS[t.font],
    '--theme-shadow': SHADOW_VALUES[t.shadow],
    '--theme-font-size': DENSITY_FONT[t.density],
    // Legacy variable names kept in sync.
    '--background': c.background,
    '--foreground': c.text,
    '--card': c.surface,
    '--primary': c.primary,
    '--border': c.border,
  }
}

export function applyTheme(theme, root) {
  const target = root || (typeof document !== 'undefined' ? document.documentElement : null)
  if (!target) return
  const vars = themeToCssVars(theme)
  for (const [name, value] of Object.entries(vars)) target.style.setProperty(name, value)
  target.dataset.themeMode = normalizeTheme(theme).mode
}

function defaultStorage() {
  try { return typeof localStorage !== 'undefined' ? localStorage : null } catch { return null }
}

export function loadTheme(storage = defaultStorage()) {
  try {
    const saved = storage?.getItem(THEME_KEY)
    return saved ? normalizeTheme(JSON.parse(saved)) : { ...DEFAULT_THEME, colors: { ...DEFAULT_THEME.colors } }
  } catch {
    return { ...DEFAULT_THEME, colors: { ...DEFAULT_THEME.colors } }
  }
}

export function saveTheme(theme, storage = defaultStorage()) {
  const clean = normalizeTheme(theme)
  try { storage?.setItem(THEME_KEY, JSON.stringify(clean)) } catch { /* ignore */ }
  return clean
}

export function loadPreviousTheme(storage = defaultStorage()) {
  try {
    const saved = storage?.getItem(PREVIOUS_THEME_KEY)
    return saved ? normalizeTheme(JSON.parse(saved)) : null
  } catch {
    return null
  }
}

export function savePreviousTheme(theme, storage = defaultStorage()) {
  try {
    if (theme) storage?.setItem(PREVIOUS_THEME_KEY, JSON.stringify(normalizeTheme(theme)))
    else storage?.removeItem(PREVIOUS_THEME_KEY)
  } catch { /* ignore */ }
}
