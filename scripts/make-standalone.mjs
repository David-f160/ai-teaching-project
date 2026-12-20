// Build one self-contained HTML file from dist/ (inline JS + CSS),
// so the website can be opened as a single file with no server.
// Usage: npm run build && npm run standalone [output-path]
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'

const root = new URL('..', import.meta.url).pathname
const out = process.argv[2] || join(root, 'dist', 'ai-teaching-platform.html')
let html = readFileSync(join(root, 'dist', 'index.html'), 'utf8')

html = html.replace(/<script[^>]*src="\.\/assets\/([^"]+)"[^>]*><\/script>/, (_, file) => {
  const js = readFileSync(join(root, 'dist', 'assets', file), 'utf8').replaceAll('</script', '<\\/script')
  return `<script type="module">\n${js}\n</script>`
})
html = html.replace(/<link[^>]*href="\.\/assets\/([^"]+\.css)"[^>]*>/, (_, file) => {
  const css = readFileSync(join(root, 'dist', 'assets', file), 'utf8')
  return `<style>\n${css}\n</style>`
})
if (html.includes('./assets/')) throw new Error('standalone build still references external assets')

mkdirSync(dirname(out), { recursive: true })
writeFileSync(out, html)
console.log(`standalone written: ${out} (${Math.round(html.length / 1024)} KB)`)
