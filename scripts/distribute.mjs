import { readFile, writeFile, mkdir, copyFile } from 'node:fs/promises'
import { replaceScript } from 'vite-plugin-singlefile'

// The extension has an external-script-only CSP. The standalone HTML instead
// carries identical, locally bundled JavaScript in its own script elements.
const entry = 'app.js'
const mermaid = 'mermaid.min.js'
const [file, app, charts] = await Promise.all(
  ['dist/index.html', 'dist/' + entry, 'node_modules/mermaid/dist/' + mermaid].map((p) =>
    readFile(p, 'utf8'),
  ),
)
const page = file
  .replace(/connect-src [^;]+;/, "connect-src 'none';")
  .replace('</head>', '<script src="./mermaid.min.js"></script></head>')
if (!page.includes('src="./app.js"')) throw Error('Unexpected entry script')
const portable = replaceScript(replaceScript(page, entry, app), mermaid, charts).replace(
  "script-src 'self' 'unsafe-inline'",
  "script-src 'unsafe-inline'",
)
const extension = page.replace("script-src 'self' 'unsafe-inline'", "script-src 'self'")
if (
  !portable.includes("connect-src 'none'") ||
  portable.includes('src="./app.js"') ||
  portable.includes('src="./mermaid.min.js"')
)
  throw Error('Check offline build')
await mkdir('extension', { recursive: true })
await Promise.all([
  writeFile('dist/index.html', portable),
  writeFile('ChatToPDF.html', portable),
  writeFile('extension/index.html', extension),
  writeFile('extension/' + mermaid, charts),
  writeFile('extension/' + entry, app),
  ...['manifest.json', 'capture.js', 'background.js'].map((name) =>
    copyFile('browser/' + name, 'extension/' + name),
  ),
])
const licenses = await readFile('dist/licenses.md', 'utf8')
const extra = await Promise.all(
  [
    'node_modules/mermaid/LICENSE',
    'src/fonts/LICENSE-DejaVu.txt',
    ...['@fontsource-variable/inter', '@fontsource/jetbrains-mono', '@fontsource/noto-sans-arabic'].map(
      (font) => 'node_modules/' + font + '/LICENSE',
    ),
  ].map((file) => readFile(file, 'utf8')),
)
const notices = [licenses, ...extra].join('\n\n---\n\n')
await writeFile('THIRD-PARTY-NOTICES.md', notices)
await writeFile('extension/NOTICE.txt', notices)
