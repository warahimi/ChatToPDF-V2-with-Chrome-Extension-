// A copied figure may be an actual SVG, escaped XML, or a Markdown fence.
// Never insert imported SVG in the document. Convert a restricted static
// drawing to an isolated image. Script, animation and network URLs stay out.
const xmlSpace = 'http://www.w3.org/2000/svg'
const svgTags = new Set(
  (
    'svg g defs title desc path circle ellipse rect polyline polygon line text tspan textPath ' +
    'marker clipPath mask pattern linearGradient radialGradient stop symbol use image filter feDropShadow ' +
    'feGaussianBlur feOffset feBlend feMerge feMergeNode feFlood feColorMatrix feComposite'
  ).split(' '),
)
const attributes = new Set(
  (
    'id viewBox width height x y x1 x2 y1 y2 dx dy rx ry r cx cy d points transform ' +
    'refX refY markerHeight markerWidth markerUnits orient preserveAspectRatio offset gradientUnits ' +
    'gradientTransform spreadMethod fx fy fr patternUnits patternContentUnits patternTransform clipPathUnits ' +
    'maskUnits maskContentUnits filterUnits primitiveUnits stdDeviation in in2 result values operator mode ' +
    'startOffset textLength lengthAdjust rotate'
  ).split(' '),
)
const paints = new Set(
  (
    'fill stroke stroke-width stroke-linecap stroke-linejoin stroke-dasharray stroke-dashoffset ' +
    'stroke-miterlimit stroke-opacity fill-rule fill-opacity color opacity font-family font-size font-style font-weight ' +
    'text-anchor dominant-baseline alignment-baseline baseline-shift letter-spacing word-spacing direction ' +
    'marker-start marker-end marker-mid clip-path clip-rule mask vector-effect stop-color stop-opacity ' +
    'flood-color flood-opacity paint-order filter visibility display'
  ).split(' '),
)
const localLink = /^#[\w.:-]+$/
const allowedPaint = (value) =>
  !/[\\<>;{}@]|\/\*|(?:javascript|data|https?):|(?:expression|attr|image|var)\s*\(/i.test(value) &&
  (!/url\s*\(/i.test(value) || /^url\(\s*["']?#[\w.:-]+["']?\s*\)$/i.test(value))

function unwrap(source) {
  let value = source
    .trim()
    .replace(/^(?:(?:copy code|svg|xml|code)\s*\n\s*)+(?=(?:<|&lt;)svg\b)/i, '')
    .replace(/^<\?xml[^>]*>\s*/i, '')
  if (/^&lt;svg\b/i.test(value)) {
    value = value
      .replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>')
      .replace(/&quot;/gi, '"')
      .replace(/&#(?:39|x27);/gi, "'")
      .replace(/&amp;/gi, '&')
  }
  return value
}
export function isSvgSource(source) {
  return /^<svg(?:\s|>)[\s\S]*<\/svg\s*>$/i.test(unwrap(source))
}
export function isMermaid(source) {
  return /^(?:(?:%%[^\n]*)\s*)*(?:(?:graph|flowchart)\s+(?:TD|TB|LR|RL|BT)\b|(?:sequenceDiagram|classDiagram|stateDiagram(?:-v2)?|erDiagram|mindmap|journey|gantt|pie|timeline|quadrantChart|xychart-beta|gitGraph|sankey-beta|architecture-beta|block-beta|packet-beta)\b)/i.test(
    source.trim(),
  )
}

// Split only top-level figure blocks, leaving application source containing
// strings such as "const literal = '<svg ...>'" unchanged.
export function normalizeFigures(text) {
  if (
    !/(?:<|&lt;)svg\b|mermaid|flowchart |(?:sequence|class|state|er)Diagram|graph (?:TD|TB|LR|RL|BT)/i.test(
      text,
    )
  )
    return text
  const lines = text.split('\n')
  const out = []
  let fence = ''
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i],
      token = line.match(/^\s*(`{3,}|~{3,})/)
    if (fence) {
      if (token && token[1].startsWith(fence) && token[1] === line.trim()) fence = ''
      out.push(line)
      continue
    }
    if (token) {
      fence = token[1]
      out.push(line)
      continue
    }
    const trimmed = line.trim()
    let end = i,
      kind = ''
    if (
      /^(?:<\?xml[^>]*>\s*)?(?:<|&lt;)svg\b/i.test(trimmed) ||
      (/^<\?xml[^>]*>$/.test(trimmed) && /^\s*<svg\b/i.test(lines[i + 1] || ''))
    ) {
      while (end < lines.length && !/<\/svg\s*>|&lt;\/svg\s*&gt;/i.test(lines[end])) end++
      if (end < lines.length && isSvgSource(lines.slice(i, end + 1).join('\n'))) kind = 'svg'
    } else if (
      isMermaid(trimmed) &&
      /^(?:flowchart |graph |sequenceDiagram$|classDiagram$|erDiagram$|stateDiagram(?:-v2)?$)/i.test(trimmed)
    ) {
      while (
        end + 1 < lines.length &&
        lines[end + 1].trim() &&
        !/^(?:#{1,6}\s|`{3}|~{3})/.test(lines[end + 1])
      )
        end++
      if (end > i || /-->|==>/.test(trimmed)) kind = 'mermaid'
    }
    if (!kind) {
      out.push(line)
      continue
    }
    while (out.length && !out.at(-1).trim()) out.pop()
    if (/^(?:code|svg|xml|mermaid|copy code)$/i.test(out.at(-1)?.trim() || '')) out.pop()
    const source = lines
      .slice(i, end + 1)
      .join('\n')
      .trim()
    if (source.includes('```')) {
      out.push(source)
      i = end
      continue
    }
    out.push('', '```' + kind, source, '```', '')
    i = end
  }
  return out.join('\n')
}

export function significantSvg(svg) {
  if (svg.closest('nav, .katex, [data-icon], .lucide')) return false
  const bounds = (svg.getAttribute('viewBox') || '')
    .trim()
    .split(/[\s,]+/)
    .map(Number)
  const width = parseFloat(svg.getAttribute('width')) || 0
  const height = parseFloat(svg.getAttribute('height')) || 0
  return (
    !!svg.querySelector('text,foreignObject') ||
    (bounds[2] >= 60 && bounds[3] >= 24) ||
    width >= 80 ||
    height >= 80
  )
}

export function svgImage(source) {
  let raw = unwrap(source)
  if (!isSvgSource(raw) || raw.length > 5_000_000 || /<!DOCTYPE|<!ENTITY|<\?/i.test(raw))
    throw Error('Invalid SVG')
  // Restore wrapping sometimes inserted when pasting markup from a PDF.
  raw = raw
    .replace(/\b(fill|stroke|font|text|marker|clip|stop|dominant|alignment)-\s+(?=[a-z-]+=)/gi, '$1-')
    .replace(/&nbsp;/g, '&#160;')
    .replace(/&(?!amp;|lt;|gt;|apos;|quot;|#(?:x[0-9a-f]+|\d+);)/gi, '&amp;')
  const xml = new DOMParser().parseFromString(raw, 'image/svg+xml')
  const root = xml.documentElement
  if (root.localName !== 'svg' || xml.querySelector('parsererror'))
    throw Error('SVG markup could not be read')
  if (root.querySelectorAll('*').length > 20000) throw Error('SVG too large')
  // Carry over simple class-based styling from standalone diagrams without
  // copying arbitrary stylesheets or selectors into the preview.
  const rules = []
  for (const sheet of root.querySelectorAll('style')) {
    for (const match of sheet.textContent.matchAll(/([^{}]+)\{([^{}]+)\}/g)) {
      for (const sel of match[1].split(',')) {
        if (rules.length < 500 && /^(?:[\w-]+)?[.#]?[\w-]+$/.test(sel.trim()))
          rules.push([sel.trim(), match[2]])
      }
    }
  }
  function clean(node, depth = 0) {
    if (depth > 80 || node.nodeType !== 1) return null
    if (node.localName === 'foreignObject') {
      // Convert an HTML diagram label into text. No foreign markup survives.
      const label = document.createElementNS(xmlSpace, 'text')
      const v = (k) => parseFloat(node.getAttribute(k)) || 0
      label.setAttribute('x', String(v('x') + v('width') / 2))
      label.setAttribute('y', String(v('y') + v('height') / 2))
      label.setAttribute('text-anchor', 'middle')
      label.setAttribute('dominant-baseline', 'central')
      label.setAttribute('fill', '#23364a')
      label.setAttribute('font-size', String(Math.min(16, v('height') * 0.68 || 14)))
      label.textContent = node.textContent.trim()
      return label
    }
    const tag = node.localName === 'a' ? 'g' : node.localName
    if (!svgTags.has(tag)) return null
    const el = document.createElementNS(xmlSpace, tag)
    for (const { name, value } of node.attributes) {
      if (attributes.has(name) || (paints.has(name) && allowedPaint(value))) el.setAttribute(name, value)
      if (['href', 'xlink:href'].includes(name)) {
        if (['use', 'textPath', 'linearGradient', 'radialGradient'].includes(tag) && localLink.test(value))
          el.setAttribute('href', value)
        if (tag === 'image' && /^data:image\/(?:png|gif|jpeg|webp);base64,[a-z0-9+/=]+$/i.test(value))
          el.setAttribute('href', value)
      }
    }
    const declarations = rules
      .filter(
        ([sel]) =>
          sel === tag ||
          sel === '#' + node.id ||
          (sel.includes('.') &&
            node.classList.contains(sel.split('.')[1]) &&
            (sel[0] === '.' || sel.split('.')[0] === tag)),
      )
      .map((r) => r[1])
    declarations.push(node.getAttribute('style') || '')
    for (const decl of declarations.join(';').split(';')) {
      const colon = decl.indexOf(':')
      if (colon < 0) continue
      const key = decl.slice(0, colon).trim(),
        val = decl
          .slice(colon + 1)
          .replace(/!important/g, '')
          .trim()
      if (paints.has(key) && allowedPaint(val)) el.setAttribute(key, val)
    }
    for (const child of node.childNodes) {
      if (child.nodeType === 3 || child.nodeType === 4) {
        el.append(document.createTextNode(child.data))
        continue
      }
      const copy = clean(child, depth + 1)
      if (copy) el.append(copy)
    }
    return el
  }
  const svg = clean(root)
  if (!svg.querySelector('path,circle,rect,text,ellipse,line,image,polygon,polyline,use'))
    throw Error('No drawing')
  if (!svg.hasAttribute('viewBox')) {
    const w = parseFloat(svg.getAttribute('width')) || 640,
      h = parseFloat(svg.getAttribute('height')) || 320
    svg.setAttribute('viewBox', `0 0 ${w} ${h}`)
  }
  const box = svg
    .getAttribute('viewBox')
    .trim()
    .split(/[\s,]+/)
    .map(Number)
  if (box.length !== 4 || !box.every(Number.isFinite) || box[2] <= 0 || box[3] <= 0)
    throw Error('Invalid bounds')
  svg.setAttribute('width', String(box[2]))
  svg.setAttribute('height', String(box[3]))
  if (!svg.getAttribute('font-family')) svg.setAttribute('font-family', 'Arial, sans-serif')
  if (!svg.getAttribute('color')) svg.setAttribute('color', '#1e2d40')
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(svg))
}
