import MarkdownIt from 'markdown-it'
import { katex } from '@mdit/plugin-katex'
import hljs from 'highlight.js/lib/common'
import { isSvgSource, isMermaid, normalizeFigures, svgImage } from './diagrams'
import { layoutPages } from './pagination'

const md = new MarkdownIt({ html: false, breaks: true, linkify: true, typographer: false }).use(katex, {
  trust: false,
  delimiters: 'all',
  mathFence: true,
  maxSize: 20,
  maxExpand: 1000,
})
const esc = md.utils.escapeHtml
const rasterImage = /^data:image\/(?:png|gif|jpeg|jpg|webp);base64,[a-z0-9+/=]+$/i
const defaultLinkOpen = md.renderer.rules.link_open
md.renderer.rules.link_open = (tokens, i, options, env, renderer) => {
  const t = tokens[i]
  if (!/^(https?:\/\/|mailto:)/i.test(t.attrGet('href') || '')) t.attrs = []
  t.attrSet('rel', 'noreferrer noopener')
  t.attrSet('target', '_blank')
  return (defaultLinkOpen || renderer.renderToken.bind(renderer))(tokens, i, options, env, renderer)
}

md.renderer.rules.image = (tokens, i, options, env) => {
  const src = tokens[i].attrGet('src') || ''
  const alt = esc(tokens[i].content || 'Image')
  if (rasterImage.test(src)) return `<img class="attachment" src="${src}" alt="${alt}" />`
  env.warnings.add('External images are not fetched. Embed a local image or use the ZIP export.')
  return `<span class="image-note">[${alt} · image omitted]</span>`
}

function codeBlock(raw, language, highlight, failed = false) {
  const lang = language.toLowerCase().slice(0, 36)
  let code = esc(raw)
  if (highlight && lang && hljs.getLanguage(lang) && raw.length < 200000) {
    try {
      code = hljs.highlight(raw, { language: lang, ignoreIllegals: true }).value
    } catch {
      /* Unknown grammar. Keep the escaped source. */
    }
  }
  const name = {
    js: 'JavaScript',
    javascript: 'JavaScript',
    ts: 'TypeScript',
    typescript: 'TypeScript',
    jsx: 'JSX',
    html: 'HTML',
    css: 'CSS',
    json: 'JSON',
    python: 'Python',
    java: 'Java',
    sql: 'SQL',
    cpp: 'C++',
    xml: 'XML',
    yaml: 'YAML',
    bash: 'Bash',
    sh: 'Shell',
  }[lang]
  const label = typeof name === 'string' ? name : esc(lang ? lang[0].toUpperCase() + lang.slice(1) : 'Code')
  return `<section class="code-box" dir="ltr"><div class="code-lang"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m7 7-5 5 5 5m10-10 5 5-5 5m-3-14-4 18"/></svg>${label}${failed ? ' · source' : ''}</div><pre><code>${code}</code></pre></section>`
}

md.renderer.rules.fence = md.renderer.rules.code_block = (tokens, i, options, env) => {
  const token = tokens[i]
  const language = token.info
    .trim()
    .split(/\s+/)[0]
    .replace(/^language-/, '')
  const raw = token.content.replace(/\n$/, '')
  const svg = isSvgSource(raw)
  const diagram = language.toLowerCase() === 'mermaid' || (!language && isMermaid(raw))
  if (env.settings.diagrams && (svg || diagram)) {
    const index = env.charts.push({ source: raw, svg }) - 1
    return `<figure class="chart" data-index="${index}"></figure>`
  }
  return codeBlock(raw, language, env.settings.highlight)
}

// Production loads the local Mermaid bundle before this module. In development
// Vite provides the same trusted bundle. Imported scripts are never evaluated.
let mermaid,
  sequence = 0
const cache = new Map()
async function chartSource(raw) {
  if (cache.has(raw)) return cache.get(raw)
  if (!mermaid) {
    if (import.meta.env.DEV && !window.mermaid) {
      const script = document.createElement('script')
      script.textContent = (await import('mermaid/dist/mermaid.min.js?raw')).default
      document.head.append(script)
      script.remove()
    }
    mermaid = window.mermaid
    mermaid.initialize({
      startOnLoad: false,
      securityLevel: 'strict',
      suppressErrorRendering: true,
      theme: 'base',
      // Mermaid's default translucent background lets arrows cross edge text.
      themeCSS:
        '.edgeLabel rect.background {opacity:1!important;fill:#fff!important;} .edgeLabel text {font-size:14px!important;fill:#435269!important;}',
      htmlLabels: false,
      maxTextSize: 60000,
      maxEdges: 700,
      fontFamily: 'Arial, sans-serif',
      themeVariables: {
        primaryColor: '#e1f6f0',
        primaryTextColor: '#133a36',
        primaryBorderColor: '#50ad9b',
        lineColor: '#5d7086',
        background: '#ffffff',
        edgeLabelBackground: '#ffffff',
        secondaryColor: '#edf3ff',
        tertiaryColor: '#f1eeff',
        fontSize: '17px',
      },
      flowchart: {
        htmlLabels: false,
        useMaxWidth: false,
        curve: 'linear',
        nodeSpacing: 38,
        rankSpacing: 70,
        padding: 18,
      },
    })
  }
  const source = raw
    .trim()
    .replace(/^---\s*\n[\s\S]*?\n---[ \t]*\n/, '')
    .replace(/%%\{[\s\S]*?\}%%/g, '')
    .replace(/^\s*click\s.*$/gim, '')
  if (/@import|url\s*\(|<script\b|<style\b|%%\{/i.test(source)) throw new Error('Unsupported styling')
  const holder = document.createElement('div')
  holder.className = 'diagram-scratch'
  document.body.append(holder)
  try {
    const { svg } = await mermaid.render('diagram' + ++sequence, source, holder)
    // An image is isolated from the app DOM and keeps its vector paths for print.
    const data = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg)
    if (cache.size >= 40) cache.delete(cache.keys().next().value)
    cache.set(raw, data)
    return data
  } finally {
    holder.remove()
  }
}
export function clearDiagramCache() {
  cache.clear()
}

const userIcon =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><circle cx="12" cy="8" r="3.6"/><path d="M5 20v-1.3a5 5 0 0 1 5-5h4a5 5 0 0 1 5 5V20"/></svg>'
const assistantIcon = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linejoin="round">${Array.from({ length: 6 }, (_, i) => `<path transform="rotate(${i * 60} 12 12)" d="M9 13.73V7.97l5.1-2.94a5 5 0 0 1 7.15 6.22"/>`).join('')}</svg>`

export async function renderChat(chat, settings, spec, stale) {
  const paper = document.createElement('div')
  paper.className = 'paper measurement ' + settings.theme
  paper.style.cssText = spec.css
  const env = { charts: [], warnings: new Set(chat.warnings || []), settings }
  let first = true
  let content = settings.title
    ? `<h1 class="doc-title" dir="auto">${esc(chat.title.trim() || 'Conversation')}</h1>`
    : ''
  const visible = chat.messages.filter((m) => settings.prompts || m.role === 'assistant')
  if (!visible.length)
    throw new Error('This chat only has user messages. Turn on “Your messages” to include them.')
  for (const { role, text } of visible) {
    const user = role === 'user'
    let body = text
    if (
      first &&
      settings.title &&
      !user &&
      text
        .trimStart()
        .match(/^# +(.+)$/m)?.[1]
        ?.trim() === chat.title.trim()
    ) {
      body = text.trimStart().replace(/^# [^\n]*\n+/, '')
    }
    first = false
    content += `<article class="turn ${user ? 'person' : 'bot'}"><div class="speaker"><span class="avatar">${user ? userIcon : assistantIcon}</span>${user ? 'You' : 'ChatGPT'}</div><div class="prose-chat">${md.render(normalizeFigures(body), env)}</div></article>`
    if (/\[(?:Image unavailable in this export|Figure unavailable|External image omitted)/.test(text))
      env.warnings.add('One or more original attachments are unavailable.')
  }
  paper.innerHTML = `<div class="flow">${content}</div>`
  document.body.append(paper)
  try {
    for (const node of paper.querySelectorAll('.prose-chat :is(p,h1,h2,h3,h4,h5,h6,li,td,th,blockquote)'))
      node.dir = 'auto'
    await document.fonts.ready
    for (const figure of paper.querySelectorAll('.chart')) {
      const { source, svg } = env.charts[Number(figure.dataset.index)]
      if (stale()) return
      try {
        const img = new Image()
        img.alt = svg ? 'SVG diagram' : 'Mermaid diagram'
        img.src = svg ? svgImage(source) : await chartSource(source)
        figure.append(img)
        await img.decode()
      } catch {
        figure.outerHTML = codeBlock(source, svg ? 'SVG' : 'Mermaid', false, true)
        env.warnings.add('A diagram could not render. Its source is included so nothing is lost.')
      }
    }
    await Promise.all(
      [...paper.querySelectorAll('.attachment')].map(async (img) => {
        try {
          await img.decode()
        } catch {
          img.replaceWith('[' + (img.alt || 'Image') + ' unavailable]')
          env.warnings.add('An embedded image could not be read.')
        }
      }),
    )
    await document.fonts.ready
    if (stale()) return
    for (const math of paper.querySelectorAll('.katex')) {
      const width = math.closest('td, th, li, p, h1, h2, h3, blockquote')?.clientWidth || spec.inner
      const size = math.getBoundingClientRect().width
      if (size > width && width > 0) math.style.fontSize = (width / size) * 1.18 + 'em'
    }
    const pages = layoutPages(paper.querySelector('.flow'), spec)
    return { pages, warnings: [...env.warnings] }
  } finally {
    paper.remove()
  }
}
