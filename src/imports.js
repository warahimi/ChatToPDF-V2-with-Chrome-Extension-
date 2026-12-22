import { significantSvg, isSvgSource } from './diagrams'
import DOMPurify from 'dompurify'
import TurndownService from 'turndown'
import { gfm } from 'turndown-plugin-gfm'
import { strFromU8, unzipSync } from 'fflate'
import {
  parseChat,
  serializeChat,
  embeddedData,
  guessTitle,
  conversationsFromJSON,
  messagesFromRecord,
} from './conversation'

const converter = new TurndownService({
  headingStyle: 'atx',
  codeBlockStyle: 'fenced',
  bulletListMarker: '-',
})
converter.use(gfm)
converter.remove(['button', 'script', 'style', 'noscript', 'nav', 'iframe', 'form', 'svg'])
converter.addRule('code-block', {
  filter: 'pre',
  replacement(_, node) {
    const code = node.querySelector('code') || node
    const language =
      (code.className + ' ' + node.className).match(/(?:language|lang)-([\w+#-]+)/)?.[1] ||
      node.getAttribute('data-language') ||
      ''
    const content = code.textContent.replace(/\n$/, '')
    const fence = '`'.repeat(Math.max(3, ...Array.from(content.matchAll(/`+/g), (m) => m[0].length + 1)))
    return '\n\n' + fence + language + '\n' + content + '\n' + fence + '\n\n'
  },
})
converter.addRule('math', {
  filter: (node) => node.classList.contains('katex') && !!node.querySelector('annotation'),
  replacement(_, node) {
    const delimiter = node.closest('.katex-display') ? '$$' : '$'
    return delimiter + node.querySelector('annotation').textContent + delimiter
  },
})

export function fromHTML(raw, plain = '') {
  const first = document.createElement('template')
  first.innerHTML = raw
  // Lift drawings before the HTML sanitizer removes SVG. They travel as
  // text until svgImage creates a strict, isolated representation.
  for (const svg of first.content.querySelectorAll('svg')) {
    if (!svg.parentNode || svg.parentElement?.closest('svg')) continue
    if (!significantSvg(svg)) {
      svg.remove()
      continue
    }
    const pre = document.createElement('pre'),
      code = document.createElement('code')
    code.className = 'language-svg'
    code.textContent = new XMLSerializer().serializeToString(svg)
    pre.append(code)
    const button = svg.closest('button, [role=button]')
    if (button) button.replaceWith(...button.childNodes)
    svg.replaceWith(pre)
  }
  for (const block of first.content.querySelectorAll('pre')) {
    const cm = [...block.querySelectorAll('.cm-line')]
    if (cm.length) {
      const code = document.createElement('code')
      code.className = block.querySelector('code')?.className || ''
      code.textContent = cm.map((node) => node.textContent).join('\n')
      block.replaceChildren(code)
    }
  }
  for (const image of first.content.querySelectorAll('img')) {
    if (!/^data:image\/(?:png|gif|jpe?g|webp);base64,/i.test(image.getAttribute('src') || ''))
      image.replaceWith('[External image omitted]')
  }
  const root = document.createElement('div')
  root.innerHTML = DOMPurify.sanitize(first.innerHTML, {
    USE_PROFILES: { html: true, mathMl: true },
    FORBID_TAGS: ['style', 'iframe', 'form', 'button', 'nav', 'audio', 'video', 'object'],
    FORBID_ATTR: ['style', 'srcset'],
    // No remote images or trackers. Only embedded raster data is supported.
    ALLOW_DATA_ATTR: true,
  })
  root.querySelectorAll('img').forEach((img) => {
    if (!/^data:image\/(?:png|gif|jpe?g|webp);base64,/i.test(img.getAttribute('src') || '')) {
      img.replaceWith('[' + (img.alt || 'External image omitted') + ']')
    }
  })
  root.querySelectorAll('br').forEach((el) => {
    if (el.closest('pre')) el.replaceWith('\n')
  })
  const bubbles = [...root.querySelectorAll('[data-message-author-role], .message:has(.author)')]
  if (bubbles.length) {
    const messages = bubbles.flatMap((el) => {
      const who = (el.dataset.messageAuthorRole || el.querySelector('.author')?.textContent || '')
        .trim()
        .toLowerCase()
      if (!['user', 'you', 'assistant', 'chatgpt'].includes(who)) return []
      el.querySelector('.author')?.remove()
      const body =
        el.children.length === 1 && el.firstElementChild.matches('.markdown,.whitespace-pre-wrap')
          ? el.firstElementChild
          : el
      const text =
        body.classList.contains('whitespace-pre-wrap') && !body.querySelector('pre')
          ? body.textContent.trim()
          : converter.turndown(body).trim()
      return text ? [{ role: /^(you|user)$/.test(who) ? 'user' : 'assistant', text }] : []
    })
    if (messages.length) return serializeChat(messages)
  }
  if (!root.querySelector('p,ol,ul,code,pre,table,blockquote,h1,h2,h3,h4,b,strong,em,.katex') && plain)
    return plain
  const rich = converter.turndown(root)
  if (/<svg\b/i.test(rich) && !/<svg\b/i.test(plain)) return rich
  return plain && parseChat(plain).length > parseChat(rich).length ? plain : rich || plain
}

export function clipboardChat(clipboard) {
  const text = clipboard.getData('text/plain')
  const html = clipboard.getData('text/html')
  // Copy Markdown and code-editor clipboards often include both formats.
  if (html && (!/^\s*(?:```|~~~)/m.test(text) || (/<svg\b/i.test(html) && !/<svg\b/i.test(text)))) {
    const rich = fromHTML(html, text)
    if (/<svg\b/i.test(text) && !/<svg\b/i.test(rich)) return text
    if (!/^\s*(?:```|~~~)/m.test(text) || /<svg\b/i.test(rich)) return rich
  }
  return text
}

const IMAGE = /\.(png|jpe?g|webp|gif)$/i
const JSON_FILE = /(^|\/)conversations(?:[-_]\d+)?\.json$/i
const HTML_FILE = /(^|\/)chat\.html$/i
const MAX = 300 * 1024 * 1024

function unzipMatching(bytes, pattern) {
  // Limit expansion before inflating. Skip account metadata and unselected assets.
  let total = 0
  return unzipSync(bytes, {
    filter(file) {
      if (!pattern.test(file.name)) return false
      total += file.originalSize
      if (total > MAX)
        throw new Error('Conversation data is larger than 300 MB. Extract and open one JSON file at a time.')
      return true
    },
  })
}

function asDataURL(bytes, name) {
  const ext = name.match(IMAGE)?.[1].toLowerCase().replace('jpg', 'jpeg')
  if (!ext) return ''
  let binary = ''
  for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192))
  return 'data:image/' + ext + ';base64,' + btoa(binary)
}

function openRecord(record, archive) {
  const needed = new Set()
  let messages = messagesFromRecord(record, (path) => {
    if (path?.startsWith('data:image/')) return path
    if (path) needed.add(path.split('/').pop())
    return ''
  })
  if (archive && needed.size) {
    let total = 0
    const images = new Map()
    const assets = unzipSync(archive, {
      filter(file) {
        const base = file.name.split('/').pop()
        if (!IMAGE.test(base) || file.originalSize > 15e6 || total + file.originalSize > 50e6) return false
        const key = [...needed].find((id) => id && (base.startsWith(id) || base.includes('-' + id)))
        if (!key) return false
        total += file.originalSize
        images.set(key, file.name)
        return true
      },
    })
    messages = messagesFromRecord(record, (path) => {
      if (path?.startsWith('data:image/')) return path
      const name = images.get(path?.split('/').pop())
      return name ? asDataURL(assets[name], name) : ''
    })
  }
  if (!messages.length) throw new Error('This conversation has no visible text. Choose another chat.')
  return { title: String(record.title || guessTitle(messages[0].text)), messages }
}

function fromRecords(records, archive) {
  const open = (index) => openRecord(records[index], archive)
  if (records.length === 1) return open(0)
  return {
    choices: records.map((r, index) => ({
      index,
      title: String(r.title || 'Untitled conversation'),
      date:
        r.create_time && Number.isFinite(+r.create_time)
          ? new Date(r.create_time * 1000).toLocaleDateString()
          : '',
    })),
    open,
  }
}

export function pastedSource(raw, title = '') {
  const text = raw.trim()
  if (!text) throw new Error('Paste a conversation first.')
  if (/^[\[{]/.test(text)) {
    try {
      return fromRecords(conversationsFromJSON(JSON.parse(text)))
    } catch {
      /* A pasted JSON code example can also be ordinary chat text. */
    }
  }
  const messages = parseChat(raw)
  if (!messages.length) throw new Error('Add some text after the speaker names.')
  return { title: title.trim() || guessTitle(text), messages }
}

export async function openFile(file) {
  const ext = file.name.split('.').pop().toLowerCase()
  const title = file.name.replace(/\.[^.]+$/, '')
  if (file.size > (ext === 'zip' ? 900e6 : MAX)) {
    throw new Error(
      'This file is too large to open in memory. Extract a smaller conversations JSON file or paste a single chat.',
    )
  }
  let raw
  if (ext === 'zip') {
    const archive = new Uint8Array(await file.arrayBuffer())
    const part = unzipMatching(archive, JSON_FILE)
    if (Object.keys(part).length) {
      return fromRecords(
        Object.values(part).flatMap((entry) => conversationsFromJSON(JSON.parse(strFromU8(entry)))),
        archive,
      )
    }
    const html = Object.values(unzipMatching(archive, HTML_FILE))[0]
    if (!html)
      throw new Error(
        'The ZIP must contain conversations.json, a numbered conversations JSON file, or chat.html.',
      )
    raw = strFromU8(html)
    const records = embeddedData(raw)
    if (records) return fromRecords(conversationsFromJSON(records), archive)
  } else {
    if (!['txt', 'md', 'markdown', 'json', 'html', 'htm', 'svg'].includes(ext)) {
      throw new Error('Choose a .zip, .json, .html, .md, .svg or .txt file.')
    }
    raw = (await file.text()).replace(/^\uFEFF/, '')
  }
  if (ext === 'svg' && !isSvgSource(raw)) throw new Error('Choose a complete SVG drawing.')
  if (ext === 'json') return fromRecords(conversationsFromJSON(JSON.parse(raw)))
  if (['html', 'htm', 'zip'].includes(ext)) {
    const records = embeddedData(raw)
    if (records) return fromRecords(conversationsFromJSON(records))
    raw = fromHTML(raw)
  }
  return pastedSource(raw, title)
}
