import { jsPDF } from 'jspdf'
import textFont from './fonts/DejaVuSans.ttf?inline'
import documentCSS from './document.css?inline'
import mathCSS from 'katex/dist/katex.min.css?inline'
import { safeName } from './conversation'

// Keep a single set of styles for all output paths. During local development
// Vite serves fonts at local URLs. SVG images must have those bytes embedded.
async function embedLocalFonts(css) {
  if (!import.meta.env.DEV) return css
  const urls = new Set([...css.matchAll(/url\(["']?([^"')]+)["']?\)/g)].map((match) => match[1]))
  for (const url of urls) {
    if (/^data:/.test(url) || new URL(url, location.href).origin !== location.origin) continue
    const blob = await (await fetch(url)).blob()
    const data = await new Promise((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(reader.result)
      reader.onerror = reject
      reader.readAsDataURL(blob)
    })
    css = css.replaceAll(url, data)
  }
  return css
}
const ready = Promise.all([embedLocalFonts(documentCSS), embedLocalFonts(mathCSS)])
export async function installStyles() {
  const [doc, math] = await ready
  const style = document.createElement('style')
  style.textContent = math + '\n' + doc
  document.head.append(style)
}

// Build a detached, unscaled page for measurement and export. View zoom has
// no effect on paper size, borders, links, pagination or the search layer.
function exportPage(layout, index) {
  const { settings, spec, pages } = layout
  const page = document.createElement('div')
  page.className = 'paper ' + settings.theme
  page.style.cssText = spec.css
  page.innerHTML = pages[index]
  if (settings.numbers) {
    const label = document.createElement('span')
    label.className = 'page-number'
    label.textContent = index + 1 + ' / ' + pages.length
    page.append(label)
  }
  return page
}

async function pageImage(page, { width, height }) {
  const [doc, math] = await ready
  const css = (page.querySelector('.katex') ? math : '') + '\n' + doc
  const markup = new XMLSerializer().serializeToString(page)
  const container = document.createElement('style')
  container.textContent = css
  const style = new XMLSerializer().serializeToString(container)
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><foreignObject x="0" y="0" width="100%" height="100%"><div xmlns="http://www.w3.org/1999/xhtml">${style}${markup}</div></foreignObject></svg>`
  const image = new Image()
  image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg)
  await image.decode()
  const canvas = document.createElement('canvas')
  const scale = 2.5
  canvas.width = Math.round(width * scale)
  canvas.height = Math.round(height * scale)
  const ctx = canvas.getContext('2d', { alpha: false })
  ctx.fillStyle = 'white'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height)
  // Lossless for text and diagrams. Photos are significantly smaller as JPEG.
  const format = page.querySelector('.attachment') ? 'image/jpeg' : 'image/png'
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, format, 0.96))
  canvas.width = canvas.height = 0
  if (!blob) throw new Error('Page conversion failed. Try Print instead.')
  return { bytes: new Uint8Array(await blob.arrayBuffer()), format: format.slice(6).toUpperCase() }
}

function lineRanges(textNode, emit) {
  // A single text node can wrap or span several pages. Find its visual
  // lines with a binary search over offsets instead of guessing by length.
  const range = document.createRange()
  const text = textNode.data
  let start = 0
  while (start < text.length) {
    const nl = text.indexOf('\n', start)
    const limit = nl === -1 ? text.length : nl
    if (limit === start) {
      start++
      continue
    }
    range.setStart(textNode, start)
    range.setEnd(textNode, start + 1)
    const top = range.getBoundingClientRect().top
    let low = start + 1,
      high = limit
    while (low < high) {
      const end = Math.ceil((low + high) / 2)
      range.setStart(textNode, end - 1)
      range.setEnd(textNode, end)
      if (range.getBoundingClientRect().top < top + 3) low = end
      else high = end - 1
    }
    range.setStart(textNode, start)
    range.setEnd(textNode, low)
    const val = text.slice(start, low)
    if (val.trim()) emit(val, range.getBoundingClientRect())
    start = low === limit ? low + 1 : low
  }
}

function addSearchAndLinks(pdf, page, fontLoaded) {
  const box = page.getBoundingClientRect()
  const clip = page.querySelector('.page-window').getBoundingClientRect()
  const sx = pdf.internal.pageSize.width / box.width
  const sy = pdf.internal.pageSize.height / box.height
  const visible = (r) => r.top + r.height / 2 >= clip.top && r.bottom - r.height / 2 < clip.bottom
  const walker = document.createTreeWalker(page, NodeFilter.SHOW_TEXT)
  while (walker.nextNode()) {
    const node = walker.currentNode,
      el = node.parentElement
    if (!node.data.trim() || el.closest('svg, .katex-mathml, .page-number')) continue
    const parent = el.getBoundingClientRect()
    if (parent.bottom < clip.top || parent.top >= clip.bottom) continue
    const size = parseFloat(getComputedStyle(el).fontSize) * sy
    lineRanges(node, (line, rect) => {
      if (!visible(rect) || !rect.width) return
      const unicode = /[^\x20-\x7e]/.test(line)
      if (unicode && !fontLoaded.value) {
        pdf.addFileToVFS('DejaVuSans.ttf', textFont.split(',')[1])
        pdf.addFont('DejaVuSans.ttf', 'DejaVu', 'normal')
        fontLoaded.value = true
      }
      pdf.setFont(unicode ? 'DejaVu' : el.closest('code') ? 'courier' : 'helvetica', 'normal')
      pdf.setFontSize(size)
      const w = pdf.getTextWidth(line)
      if (!w || !Number.isFinite(w)) return
      const x = (rect.left - box.left) * sx
      const y = (rect.bottom - rect.height * 0.21 - box.top) * sy
      pdf.text(line, x, y, { renderingMode: 'invisible', horizontalScale: (rect.width * sx) / w })
    })
  }
  for (const link of page.querySelectorAll('a[href]')) {
    if (!/^(https?:\/\/|mailto:)/i.test(link.href)) continue
    for (const r of link.getClientRects()) {
      if (visible(r))
        pdf.link((r.x - box.x) * sx, (r.y - box.y) * sy, r.width * sx, r.height * sy, { url: link.href })
    }
  }
}

export async function download(layout, onProgress, signal) {
  const { spec, pages, name } = layout
  const size = [(spec.wMM * 72) / 25.4, (spec.hMM * 72) / 25.4]
  const pdf = new jsPDF({ unit: 'pt', format: size, compress: true, putOnlyUsedFonts: true, precision: 4 })
  pdf.setProperties({ title: name, creator: 'ChatToPDF' })
  const host = document.createElement('div')
  host.style.cssText = 'position:fixed;left:-20000px;top:0;pointer-events:none'
  host.setAttribute('aria-hidden', 'true')
  document.body.append(host)
  const fontLoaded = { value: false }
  try {
    for (let i = 0; i < pages.length; i++) {
      signal.throwIfAborted()
      onProgress(i + 1)
      const page = exportPage(layout, i)
      host.replaceChildren(page)
      await Promise.all([...page.querySelectorAll('img')].map((img) => img.decode()))
      await document.fonts.ready
      if (i) pdf.addPage(size)
      const { bytes, format } = await pageImage(page, spec)
      pdf.addImage(bytes, format, 0, 0, size[0], size[1], undefined, 'FAST')
      addSearchAndLinks(pdf, page, fontLoaded)
      await new Promise((resolve) => setTimeout(resolve, 0))
    }
    signal.throwIfAborted()
    const file = pdf.output('blob')
    const url = URL.createObjectURL(file)
    const link = document.createElement('a')
    link.href = url
    link.download = safeName(name)
    document.body.append(link)
    link.click()
    link.remove()
    setTimeout(() => URL.revokeObjectURL(url), 60000)
  } finally {
    host.remove()
  }
}

export async function printLayout(layout) {
  const { wMM, hMM, width, height } = layout.spec
  const host = document.createElement('div')
  host.id = 'printed-pages'
  const style = document.createElement('style')
  style.textContent = `@media print {
    @page { size: ${wMM}mm ${hMM}mm; margin:0; }
    html,body { display:block !important; width:auto; height:auto; overflow:visible; background:white; }
    body > :not(#printed-pages) { display:none !important; }
    #printed-pages { display:block !important; }
    #printed-pages > .paper { break-after:page; break-inside:avoid; zoom:${Math.min((wMM * 96) / 25.4 / width, (hMM * 96) / 25.4 / height) - 0.0005}; }
    #printed-pages > .paper:last-child { break-after:auto; }
  }`
  const oldTitle = document.title
  const cleanup = () => {
    document.title = oldTitle
    style.remove()
    host.remove()
  }
  document.title = safeName(layout.name).slice(0, -4)
  document.head.append(style)
  host.append(...layout.pages.map((_, i) => exportPage(layout, i)))
  document.body.append(host)
  await Promise.all([...host.querySelectorAll('img')].map((img) => img.decode().catch(() => {})))
  await document.fonts.ready
  window.addEventListener('afterprint', cleanup, { once: true })
  window.print()
}
