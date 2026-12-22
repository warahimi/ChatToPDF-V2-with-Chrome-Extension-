// Offline end-to-end smoke tests. Build first. See README for Chromium setup.
import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { mkdir, readFile } from 'node:fs/promises'
import { zipSync, strToU8 } from 'fflate'

const dir = resolve('test-output')
await mkdir(dir, { recursive: true })
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined })
const page = await browser.newPage({ viewport: { width: 1440, height: 960 }, acceptDownloads: true })
const issues = []
page.on('pageerror', (e) => {
  issues.push(e.message)
  console.error(e.message.slice(0, 500))
})
page.on('request', (req) => {
  if (/^https?:/i.test(req.url())) issues.push(req.url())
})
page.on('console', (msg) => {
  if (msg.type() === 'error') console.warn(msg.text().slice(0, 240))
})
page.setDefaultTimeout(12000)
const button = (name) => page.getByRole('button', { name, exact: true })
const text = (str) => page.getByText(str, { exact: true }).first()
const out = (file) => resolve(dir, file)
const ready = async () => {
  await page.locator('.scroller[aria-busy="false"] .page-slot').first().waitFor()
  await page.locator('.save-btn:enabled').waitFor()
}
const shot = async (file) => page.screenshot({ path: out(file + '.png') })
async function save(name) {
  await ready()
  const [file] = await Promise.all([
    page.waitForEvent('download', { timeout: 60000 }),
    button('Download PDF').click(),
  ])
  const path = out(name + '.pdf')
  await file.saveAs(path)
  const bytes = await readFile(path)
  assert.equal(bytes.subarray(0, 5).toString(), '%PDF-')
  console.log('Saved', file.suggestedFilename(), bytes.length, 'bytes')
  return file.suggestedFilename()
}
async function openFile(name, buffer) {
  await button('Import chat').click()
  await page.getByRole('tab', { name: 'Open file' }).click()
  await page.locator('input[type=file]').setInputFiles({ name, mimeType: 'application/octet-stream', buffer })
}
async function paste(raw) {
  await button('Import chat').click()
  await page.getByRole('textbox', { name: 'Conversation text' }).fill(raw)
  await button('Preview chat').click()
  await ready()
}
try {
  await page.goto(pathToFileURL(resolve('ChatToPDF.html')).href)
  await ready()
  await shot('desktop')
  assert.equal(await page.locator('.page-slot').count(), 2)
  assert.equal(await page.locator('.page-slot .chart img').count(), 1)
  await button('Next page').click()
  await page.waitForFunction(() => document.querySelector('.page-count')?.innerText.startsWith('2'))
  await button('Previous page').click()
  await page.waitForFunction(() => document.querySelector('.scroller').scrollTop === 0)
  assert.equal(await save('sample'), 'How REST APIs Work.pdf')
  // Intercept the print UI but allow the app to create the exact print tree.
  await page.evaluate(() => {
    window.print = () => {
      window.printRequested = true
    }
  })
  await button('More export options').click()
  await button('Print / Save as PDF').click()
  await page.waitForFunction(() => window.printRequested)
  await page.pdf({ path: out('native.pdf'), preferCSSPageSize: true, printBackground: true })
  await page.evaluate(() => window.dispatchEvent(new Event('afterprint')))

  await button('Edit chat').click()
  assert.match(await page.getByRole('textbox', { name: 'Conversation text' }).inputValue(), /mermaid/)
  await button('Cancel').click()
  await button('Dark theme').click()
  await ready()
  await page.getByRole('switch', { name: 'Your messages' }).click()
  await ready()
  assert.equal(await page.locator('.page-slot .person').count(), 0)
  await page.getByRole('switch', { name: 'Render diagrams' }).click()
  await ready()
  assert.equal(await page.locator('.page-slot .chart').count(), 0)
  await button('Reset').click()
  await ready()
  await page.getByRole('combobox', { name: 'Page size' }).selectOption('Letter')
  await ready()
  await button('Import chat').click()
  await shot('import')
  await button('Cancel').click()
  const chats = [
    {
      title: 'First conversation',
      messages: [
        { role: 'user', content: 'First question' },
        { role: 'assistant', content: 'First answer' },
      ],
    },
    {
      title: 'Java & math',
      messages: [
        { role: 'user', content: 'سلام جهان\n\nHow does this work?' },
        {
          role: 'assistant',
          content:
            'An [example](https://example.com) and **bold** text.\n\n```java\npublic class Order { }\n```\n\nInline math $x^2$ and a formula.\n\n\\[\n\\frac{a+b}{2}=c\n\\]\n\n```mermaid\nsequenceDiagram\nA->>B: Order\nB-->>A: Received\n```\n\n| Amount | Currency |\n|---|---|\n| 20 | USD |\n\n**Done.**',
        },
      ],
    },
  ]
  const zip = zipSync({
    'export/conversations-000.json': strToU8(JSON.stringify(chats)),
    'unrelated.txt': strToU8('ignore me'),
  })
  await openFile('export.zip', Buffer.from(zip))
  await page.getByPlaceholder('Search by title').fill('math')
  await text('Java & math').click()
  await ready()
  await shot('mixed')
  assert.equal(await page.locator('.page-slot:first-child .katex').count(), 2)
  assert.ok(await page.locator('.page-slot .chart img').count())
  assert.equal(await save('mixed'), 'Java & math.pdf')
  await button('Edit chat').click()
  await button('Apply changes').click()
  await ready()
  await button('Switch chat').click()
  await text('First conversation').click()
  await ready()
  assert.ok(await text('First answer').isVisible())

  const input =
    '<article data-message-author-role="user"><p>Who?</p></article><article data-message-author-role="assistant"><div class="markdown"><h3>Title</h3><pre><code class="language-js">const n = 4;</code></pre><p>Done.</p></div></article><script>throw new Error("Must not run")</script>'
  await openFile('save.html', Buffer.from(input))
  await text('Title').waitFor()
  await ready()
  assert.ok(await page.locator('.page-slot pre .hljs-keyword').count())
  await button('Edit chat').click()
  const picture = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 290
    canvas.height = 80
    const g = canvas.getContext('2d')
    g.fillStyle = '#087e69'
    g.fillRect(0, 0, 290, 80)
    g.font = '24px Arial'
    g.fillStyle = 'white'
    g.fillText('Producer → Queue', 35, 48)
    return canvas.toDataURL().split(',')[1]
  })
  const area = page.getByRole('textbox', { name: 'Conversation text' })
  await area.press('Control+End')
  await page
    .getByLabel('Image to insert')
    .setInputFiles({ name: 'diagram.png', mimeType: 'image/png', buffer: Buffer.from(picture, 'base64') })
  await page.waitForFunction(() => document.querySelector('.paste-area').value.includes('local-image-1'))
  await button('Apply changes').click()
  await ready()
  assert.equal(await page.locator('.page-slot .attachment').count(), 1)
  await save('attachment')
  await openFile('discussion.json', Buffer.from(JSON.stringify(chats[0])))
  await text('First answer').waitFor()
  await ready()
  await openFile(
    'discussion.md',
    Buffer.from(
      'User: Demo\n\nAssistant:\n\n```mermaid\nnot-a-real-graph\n```\n\n![Private](https://example.invalid/avatar.png)',
    ),
  )
  await page.locator('.warning').waitFor()
  await ready()
  assert.match(await page.locator('.warning').innerText(), /source/)
  assert.match(await page.locator('.page-slot pre').innerText(), /not-a-real-graph/)
  const svg =
    '<svg viewBox="0 0 340 112" width="100%" onload="alert(1)">' +
    '<defs><marker id="tip" markerWidth="7" markerHeight="7" refX="6" refY="3" orient="auto"><path d="M0 0 L6 3 L0 6" fill="#94a3b8"/></marker></defs>' +
    '<text x="40" y="50" fill="currentColor">Queue</text>' +
    '<path d="M100 50 H200" stroke="#94a3b8" marker-\nend="url(#tip)" />' +
    '<script>throw Error("not part of the figure")</script><image href="https://example.invalid/track.gif"/></svg>'
  await paste('ChatGPT:\n\n```svg\n' + svg + '\n```\n\nCode\n' + svg)
  const figures = page.locator('.page-slot .chart img')
  assert.equal(await figures.count(), 2)
  for (const image of await figures.all()) {
    const source = decodeURIComponent(await image.getAttribute('src'))
    assert.match(source, /marker-end="url\(#tip\)"/)
    assert.match(source, /Queue/)
    assert.doesNotMatch(source, /onload|script|example\.invalid/)
    assert.ok(await image.evaluate((img) => img.naturalWidth === 340))
  }
  const renderDiagrams = page.getByRole('switch', { name: 'Render diagrams' })
  await renderDiagrams.click()
  await ready()
  assert.equal(await figures.count(), 0)
  assert.equal(await page.locator('.page-slot .code-box').count(), 2)
  await renderDiagrams.click()
  await ready()
  assert.equal(await figures.count(), 2)
  const artwork =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 140 50"><text x="10" y="36">Consumer</text></svg>'
  await openFile('example.svg', Buffer.from(artwork))
  await page.locator('.doc-title').filter({ hasText: 'example' }).first().waitFor()
  await ready()
  assert.equal(await figures.count(), 1)
  const rich =
    '<article data-message-author-role="assistant"><p>Rendered drawing</p><button>' +
    artwork +
    '</button><pre><code class="language-xml">' +
    artwork.replaceAll('<', '&lt;').replaceAll('>', '&gt;') +
    '</code></pre></article>'
  await openFile('inline.html', Buffer.from(rich))
  await text('Rendered drawing').waitFor()
  await ready()
  assert.equal(await figures.count(), 2)
  const lines = Array.from(
    { length: 112 },
    (_, index) => 'const line' + String(index + 1).padStart(3, '0') + ' = ' + (index + 1) + ';',
  )
  await paste('You: A long example\n\nChatGPT:\n```js\n' + lines.join('\n') + '\n```\n\nTHE END')
  await page.getByRole('textbox', { name: 'Document title' }).fill('My long example')
  await ready()
  assert.ok((await page.locator('.page-slot').count()) >= 3)
  await save('long')
  await page.setViewportSize({ width: 390, height: 844 })
  await page.waitForTimeout(150)
  await shot('mobile')
  await button('PDF settings').click()
  await button('Minimal theme').click()
  await button('View PDF preview').click()
  await ready()
  assert.ok(await page.locator('.page-slot .paper.minimal').count())
  assert.deepEqual(issues, [])
  console.log('Offline browser checks passed.')
} catch (err) {
  await shot('failed')
  console.error((await page.locator('body').innerText()).slice(0, 1100))
  throw err
} finally {
  await browser.close()
}
