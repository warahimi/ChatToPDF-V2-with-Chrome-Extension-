// Run a real unpacked extension with a fresh profile. Both test modes intercept
// chatgpt.com locally, without signing in or contacting a ChatGPT endpoint.
// --bridge substitutes only the tabs/runtime transport on headless shells
// without an extension host. It still runs the built content script, worker,
// popup actions, preview, link handling and PDF exporter.
import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { mkdir, readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import vm from 'node:vm'
const bridge = process.argv.includes('--bridge')
const dir = resolve('extension'),
  out = resolve('test-output')
await mkdir(out, { recursive: true })
const file = (name) => readFile(resolve(dir, name), 'utf8')
const settings = {
  headless: true,
  acceptDownloads: true,
  viewport: { width: 1350, height: 880 },
  executablePath: process.env.CHROMIUM_PATH || undefined,
}
const browser = bridge ? await chromium.launch(settings) : null
const context = bridge
  ? await browser.newContext({ acceptDownloads: true, viewport: settings.viewport })
  : await chromium.launchPersistentContext('', {
      ...settings,
      channel: process.env.CHROMIUM_PATH ? undefined : 'chromium',
      ignoreDefaultArgs: ['--disable-extensions'],
      args: ['--disable-extensions-except=' + dir, '--load-extension=' + dir],
    })
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 340 105" width="100%">
<defs><marker id="arr" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto"><path d="M0 0 L6 3 L0 6" fill="#556578"/></marker></defs>
<rect x="10" y="15" width="120" height="53" rx="8" fill="#e1f7ee" stroke="#21936c"/>
<text x="70" y="45" text-anchor="middle" font-size="13">Order service</text>
<path d="M130 41H210" marker-end="url(#arr)" stroke="#556578" stroke-width="1.5"/>
<rect x="210" y="15" width="120" height="53" rx="8" fill="#eaf2ff" stroke="#3866bf"/>
<text x="270" y="45" text-anchor="middle" font-size="13">Queue</text>
</svg>`
const fixture = (name) => `<!doctype html><html lang="en"><head><title>${name}</title><style>
body{margin:0;font:16px/1.65 Arial,sans-serif;color:#202833}header{display:flex;justify-content:flex-end;padding:16px;border-bottom:1px solid #ddd}main{max-width:720px;padding:30px;margin:auto}pre{background:#172030;color:white;padding:20px;border-radius:8px}
button{padding:8px 18px;background:white;border:1px solid #ccc;border-radius:20px} .question{background:#f1f3f4;border-radius:18px;margin-left:150px;padding:16px}
</style></head>
<body><header id="page-header"><button data-testid="share-chat-button">Share</button></header>
<nav>Unrelated sidebar</nav><main><section data-testid="conversation-turn-1" data-turn="user">
<div data-message-author-role="user" class="question"><div class="whitespace-pre-wrap">Explain the order flow with a diagram.</div></div></section>
<section data-turn="assistant" data-testid="conversation-turn-2"><div data-message-author-role="assistant">
<div class="markdown"><h2>Message delivery</h2><p>Send a message for each <strong>order</strong>.</p>${svg}
<pre><button>Copy code</button><code class="language-java">public record Order(String id) {}</code></pre>
<table><thead><tr><th>Event</th><th>Producer</th></tr></thead><tbody><tr><td>OrderCreated</td><td>Orders</td></tr></tbody></table></div>
<div class="markdown"><h3>Second fragment</h3><p>The consumer can read the message later.</p></div>
<canvas width="200" height="60"></canvas></div></section>
<form><textarea>Unsent private draft</textarea></form></main>
<script>const ctx=document.querySelector('canvas').getContext('2d');ctx.fillStyle='#10745c';ctx.fillRect(0,0,200,60);ctx.fillStyle='white';ctx.font='16px Arial';ctx.fillText('Rendered canvas',27,35)</script></body></html>`
const requested = []
const issues = []
context.on('page', (page) => {
  page.on('pageerror', (e) => issues.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') console.warn(m.text().slice(0, 200))
  })
})
const local = 'https://preview.test/'
await context.route('https://chatgpt.com/**', (route) => {
  const url = route.request().url()
  if (url.endsWith('/favicon.ico')) return route.fulfill({ status: 204 })
  requested.push(url)
  return route.fulfill({
    contentType: 'text/html',
    body: fixture(url.includes('second') ? 'Imported via URL' : 'In-page conversion'),
  })
})
async function installBridge() {
  const id = 'local-test-extension'
  let worker, toolbar
  const pages = new Map()
  let counter = 11
  const code = await file('capture.js')
  const makeTab = async ({ url }) => {
    const tab = { id: counter++, url, active: true }
    const page = await context.newPage()
    pages.set(tab.id, page)
    await page.goto(url)
    return tab
  }
  const runtime = {
    id,
    getURL: (name) => local + name,
    onMessage: {
      addListener(fn) {
        worker = fn
      },
    },
  }
  const tabs = {
    create: makeTab,
    sendMessage: async (id, req) => pages.get(id).evaluate((req) => window.replyToTest(req), req),
  }
  vm.runInNewContext(await file('background.js'), {
    chrome: {
      runtime,
      tabs,
      action: {
        onClicked: {
          addListener(fn) {
            toolbar = fn
          },
        },
      },
    },
  })
  await context.exposeBinding('testTransport', async ({ page }, type, params) => {
    const origin = [...pages].find(([, entry]) => entry === page)?.[0]
    if (type === 'id') return { id: origin }
    if (type === 'post')
      return new Promise((res) =>
        worker(params, { frameId: 0, id, url: page.url(), tab: { id: origin } }, res),
      )
    if (type === 'read') return tabs.sendMessage(params.id, params.request)
    if (type === 'new') return makeTab(params)
    if (type === 'get') return { id: params, active: true }
    if (type === 'active') return pages.get(params).bringToFront()
  })
  await context.addInitScript(
    ({ local, id }) => {
      let receiver
      const runtime = {
        id,
        getURL: (name) => local + name,
        sendMessage: (req) => window.testTransport('post', req),
        onMessage: {
          addListener(fn) {
            receiver = fn
          },
        },
      }
      window.replyToTest = (req) =>
        new Promise((resolve) => receiver(req, { id, url: local + 'index.html' }, resolve))
      const tabs = {
        getCurrent: () => window.testTransport('id'),
        create: (opts) => window.testTransport('new', opts),
        get: (id) => window.testTransport('get', id),
        update: (id) => window.testTransport('active', id),
        sendMessage: (id, request) => window.testTransport('read', { id, request }),
      }
      Object.assign(window.chrome || (window.chrome = {}), { runtime, tabs })
    },
    { local, id },
  )
  await context.addInitScript({
    content:
      'if(location.hostname==="chatgpt.com")document.addEventListener("DOMContentLoaded",()=>{\n' +
      code +
      '\n})',
  })
  await context.route(local + '**', async (route) => {
    const name = new URL(route.request().url()).pathname.slice(1)
    if (!['app.js', 'index.html', 'mermaid.min.js'].includes(name)) return route.fulfill({ status: 404 })
    return route.fulfill({
      contentType: name.endsWith('js') ? 'text/javascript' : 'text/html',
      body: await file(name),
    })
  })
  return async (url) => pages.get((await makeTab({ url })).id)
}
try {
  const open = bridge
    ? await installBridge()
    : async (url) => {
        const p = await context.newPage()
        await p.goto(url)
        return p
      }
  const page = await open('https://chatgpt.com/c/first')
  await page.locator('#chat-to-pdf-control').waitFor({ timeout: 7500 })
  await page.screenshot({ path: resolve(out, 'chat-button.png') })
  const [preview] = await Promise.all([
    context.waitForEvent('page', { timeout: 10000 }),
    page.locator('#chat-to-pdf-control').click(),
  ])
  preview.setDefaultTimeout(12000)
  await preview.locator('.doc-title').filter({ hasText: 'In-page conversion' }).first().waitFor()
  await preview.locator('.save-btn:enabled').waitFor()
  await preview.screenshot({ path: resolve(out, 'chat-preview.png') })
  const body = await preview.locator('.page-slot').first().innerText()
  assert.match(body, /Second fragment/)
  assert.doesNotMatch(body, /Unsent private|sidebar|Copy code|<svg/)
  for (const sel of ['.chart img', 'img.attachment', 'table', 'pre .hljs-keyword', '.person', '.bot'])
    assert.ok(await preview.locator('.page-slot ' + sel).count(), sel)
  const [dl] = await Promise.all([
    preview.waitForEvent('download', { timeout: 30000 }),
    preview.locator('.save-btn').click(),
  ])
  await dl.saveAs(resolve(out, 'chat-button.pdf'))
  await preview.getByRole('button', { name: 'Chat link' }).click()
  await preview.getByLabel('ChatGPT conversation URL').fill('https://chatgpt.com.invalid/c/wrong')
  await preview.getByRole('button', { name: 'Import from link' }).click()
  await preview.getByRole('alert').waitFor()
  await preview
    .getByLabel('ChatGPT conversation URL')
    .fill('https://chatgpt.com/c/second?query=discard#fragment')
  await preview.getByRole('button', { name: 'Import from link' }).click()
  await preview.locator('.doc-title').filter({ hasText: 'Imported via URL' }).first().waitFor()
  assert.deepEqual(requested, ['https://chatgpt.com/c/first', 'https://chatgpt.com/c/second'])
  assert.deepEqual(issues, [])
  console.log(
    'Passed',
    bridge ? 'browser bridge test' : 'unpacked extension test',
    'including URL capture, code, SVG, image, table and download.',
  )
} catch (err) {
  console.warn(issues)
  for (const [i, p] of context.pages().entries()) {
    console.warn(
      p.url(),
      (
        await p
          .locator('body')
          .innerText()
          .catch(() => '')
      ).slice(-550),
    )
    await p.screenshot({ path: resolve(out, 'error-' + i + '.png') }).catch(() => {})
  }
  throw err
} finally {
  await context.close()
  await browser?.close()
}
