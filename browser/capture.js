// Runs only in the top frame of chatgpt.com. The content script has no
// cookie, authentication, history, clipboard or network permissions.
;(() => {
  if (globalThis.__chatToPdfReady) return
  globalThis.__chatToPdfReady = true
  const roleSelector = '[data-message-author-role="user"],[data-message-author-role="assistant"]'
  const turnSelector = 'article[data-turn],section[data-turn],[data-testid^="conversation-turn-"]'
  const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
  const root = () => document.querySelector('main') || document.body

  function roleOf(node) {
    const role = node.getAttribute('data-message-author-role') || node.getAttribute('data-turn')
    if (['user', 'assistant'].includes(role)) return role
    const label = node.querySelector('h5,h6,.sr-only')?.textContent || ''
    if (/you said/i.test(label)) return 'user'
    if (/chatgpt said/i.test(label) || node.querySelector('.markdown')) return 'assistant'
    return null
  }
  function listTurns() {
    const turns = []
    for (const node of root().querySelectorAll(roleSelector + ',' + turnSelector)) {
      if (
        node.closest('aside,nav,form,dialog,[hidden],[aria-hidden=true]') ||
        node.parentElement?.closest(roleSelector)
      )
        continue
      if (!node.hasAttribute('data-message-author-role') && node.querySelector(roleSelector)) continue
      if (!node.hasAttribute('data-message-author-role') && node.parentElement?.closest(turnSelector))
        continue
      const role = roleOf(node)
      if (!role || getComputedStyle(node).display === 'none') continue
      turns.push({ node, role })
    }
    return turns
  }
  function isBusy() {
    return !!document.querySelector(
      '[data-testid="stop-button"],[data-testid="stop-generation-button"],[data-is-streaming=true]',
    )
  }
  let host, button
  const label = 'Convert chat to PDF'
  function place() {
    if (!chrome.runtime?.id) {
      host?.remove()
      return
    }
    const heading = document.querySelector(
      '#page-header, header[data-testid="page-header"],main header,body > header',
    )
    const share = heading?.querySelector('button[data-testid*="share"],button[aria-label*="Share"]')
    const target = share?.parentElement
    if (!host) {
      host = document.createElement('div')
      host.id = 'chat-to-pdf-control'
      const shadow = host.attachShadow({ mode: 'closed' })
      const style = document.createElement('style')
      style.textContent = `:host{display:flex!important;flex:none;margin-inline:6px;align-items:center}
        :host([floating]){position:fixed!important;z-index:1000;right:17px;bottom:99px;margin:0}
        :host([hidden]){display:none!important}
        button{display:flex;align-items:center;justify-content:center;gap:7px;border-radius:22px;background:#087e69;color:#fff;border:1px solid #036b59;box-shadow:0 1px 5px #0f39351e;white-space:nowrap;padding:9px 15px;cursor:pointer;font:550 13px/17px -apple-system,BlinkMacSystemFont,"Segoe UI",Arial,sans-serif}
        button:hover{background:#056652}button:focus-visible{outline:3px solid #72d9c5;outline-offset:2px}
        button:disabled{opacity:.8;cursor:wait}
        @media(max-width:740px){button{width:38px;height:38px;padding:8px}span{display:none}:host([floating]){bottom:115px;right:10px}}`
      button = document.createElement('button')
      button.type = 'button'
      button.title = label
      button.setAttribute('aria-label', label)
      const ns = 'http://www.w3.org/2000/svg'
      const icon = document.createElementNS(ns, 'svg')
      for (const [k, v] of Object.entries({
        width: 16,
        height: 16,
        viewBox: '0 0 24 24',
        fill: 'none',
        stroke: 'currentColor',
        'stroke-width': 1.9,
        'stroke-linejoin': 'round',
        'stroke-linecap': 'round',
      }))
        icon.setAttribute(k, v)
      const path = document.createElementNS(ns, 'path')
      path.setAttribute(
        'd',
        'M13 2H5a1 1 0 0 0-1 1v18a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1V9l-7-7Zm0 0v7h7m-8 2v7m-3-3 3 3 3-3',
      )
      icon.append(path)
      const span = document.createElement('span')
      span.textContent = label
      button.append(icon, span)
      button.addEventListener('click', async (event) => {
        if (!event.isTrusted) return
        button.disabled = true
        span.textContent = 'Opening preview…'
        try {
          if (!(await chrome.runtime.sendMessage({ type: 'open-conversation-preview' }))) throw Error()
        } catch {
          span.textContent = 'Refresh this tab to retry'
        }
        await delay(1600)
        button.disabled = false
        span.textContent = label
      })
      shadow.append(style, button)
    }
    const container = target?.closest('button') ? null : target
    if (
      container &&
      container !== heading &&
      container.getBoundingClientRect().width > 0 &&
      window.innerWidth >= 940
    ) {
      host.removeAttribute('floating')
      if (host.parentNode !== container) container.insertBefore(host, share)
    } else if (target === heading && window.innerWidth >= 940) {
      host.removeAttribute('floating')
      if (host.parentNode !== heading) heading.insertBefore(host, share)
    } else {
      host.setAttribute('floating', '')
      if (host.parentNode !== document.body) document.body.append(host)
    }
    host.hidden = !root()?.querySelector(roleSelector + ',' + turnSelector)
  }
  let job
  const observer = new MutationObserver(() => {
    if (job) return
    job = setTimeout(() => {
      job = null
      place()
    }, 260)
  })
  observer.observe(document.documentElement, { childList: true, subtree: true })
  window.addEventListener('resize', place)
  place()

  // Images are copied only from already-loaded pixels. A cross-origin or
  // protected surface stays private and is reported explicitly in the preview.
  async function localImage(node) {
    if (node.localName === 'img') {
      if (node.currentSrc?.startsWith('data:image/') && !node.currentSrc.includes('svg'))
        return node.currentSrc
      if (!node.complete || !node.naturalWidth)
        await Promise.race([node.decode().catch(() => {}), delay(2200)])
    }
    const w = node.naturalWidth || node.width,
      h = node.naturalHeight || node.height
    if (!w || !h) return ''
    const scale = Math.min(1, 2200 / Math.max(w, h))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(w * scale))
    canvas.height = Math.max(1, Math.round(h * scale))
    const ctx = canvas.getContext('2d')
    ctx.drawImage(node, 0, 0, canvas.width, canvas.height)
    return canvas.toDataURL(node.localName === 'canvas' || w * h < 600000 ? 'image/png' : 'image/jpeg', 0.94)
  }

  // Preserve class-driven colors on charts. Raw currentColor drawings get
  // the document text color during rendering, even in ChatGPT dark mode.
  function copySvg(source, copy) {
    const vb = source.viewBox?.baseVal
    const box = source.getBoundingClientRect()
    if (
      source.closest('nav,.katex,.lucide,[data-icon]') ||
      (!source.querySelector('text,foreignObject') && Math.max(vb?.width || 0, box.width) < 58)
    ) {
      copy.remove()
      return
    }
    if (!vb?.width && box.width > 0 && box.height > 0)
      copy.setAttribute('viewBox', `0 0 ${box.width} ${box.height}`)
    if (source.querySelector('[class], [style*="var("]')) {
      const all = source.querySelectorAll('path,text,rect,g,line,ellipse,circle,tspan,polyline,polygon')
      const dest = copy.querySelectorAll('path,text,rect,g,line,ellipse,circle,tspan,polyline,polygon')
      for (let i = 0; i < Math.min(all.length, 8000); i++) {
        const a = all[i],
          b = dest[i],
          s = getComputedStyle(a)
        if (!b) continue
        for (const key of [
          'fill',
          'stroke',
          'stroke-width',
          'stroke-dasharray',
          'font-size',
          'font-weight',
          'text-anchor',
          'opacity',
          'marker-end',
          'marker-start',
        ]) {
          if (b.hasAttribute(key) && !b.getAttribute(key).includes('var(')) continue
          let v = s.getPropertyValue(key).trim()
          if (!v || v === 'normal' || v === 'none' || v.includes('://')) continue
          if (
            key === 'fill' &&
            ['text', 'tspan'].includes(a.localName) &&
            /^rgb\(2[3-5]\d, 2[3-5]\d, 2[3-5]\d\)$/.test(v)
          )
            v = '#263445'
          if (b.style.getPropertyValue(key).includes('var(')) b.style.removeProperty(key)
          b.setAttribute(key, v)
        }
      }
    }
  }

  async function copyTurn({ node, role }, stats) {
    const copy = node.cloneNode(true)
    const originals = node.querySelectorAll('svg,img,canvas,iframe')
    const clones = copy.querySelectorAll('svg,img,canvas,iframe')
    for (let i = 0; i < originals.length; i++) {
      const a = originals[i],
        b = clones[i]
      if (!copy.contains(b) || a.parentElement.closest('svg')) continue
      if (a.localName === 'svg') {
        copySvg(a, b)
        continue
      }
      if (
        a.closest('nav,.sr-only') ||
        (a.localName === 'img' && a.naturalWidth > 0 && a.naturalWidth < 40 && a.naturalHeight < 40)
      ) {
        b.remove()
        continue
      }
      const alt = (a.getAttribute('alt') || a.title || 'Image').slice(0, 140)
      const data = a.localName === 'iframe' ? '' : await localImage(a).catch(() => '')
      if (!data || data.length + stats.imageSize > 26000000) {
        stats.missing++
        b.replaceWith(document.createTextNode('[Figure unavailable · ' + alt + ']'))
      } else {
        stats.imageSize += data.length
        const img = document.createElement('img')
        img.setAttribute('src', data)
        img.setAttribute('alt', alt)
        b.replaceWith(img)
      }
    }
    for (const el of copy.querySelectorAll(
      'script,style,link,form,nav,noscript,template,textarea,.sr-only,[hidden],[inert],[data-testid*="copy-turn"],[data-testid*="good-response"],[data-testid*="bad-response"]',
    ))
      el.remove()
    for (const el of copy.querySelectorAll('button,[role=button]')) {
      if (el.querySelector('img,pre,table,svg')) el.replaceWith(...el.childNodes)
      else el.remove()
    }
    for (const pre of copy.querySelectorAll('pre')) {
      const info = pre.querySelector('code')?.className || ''
      const header =
        pre.querySelector('[data-language]')?.dataset.language ||
        pre.querySelector('div')?.firstElementChild?.textContent?.trim()
      if (!info.includes('language-') && header && /^[a-z0-9+#.-]{1,25}$/i.test(header))
        pre.setAttribute('data-language', header.toLowerCase())
    }
    if (role === 'user') {
      const wrapper = copy.querySelector('.whitespace-pre-wrap')
      if (wrapper && !wrapper.querySelector('pre,img,svg')) {
        const chunks = wrapper.textContent.split('\n')
        wrapper.replaceChildren()
        chunks.forEach((item, i) => {
          if (i) wrapper.append(document.createElement('br'))
          wrapper.append(document.createTextNode(item))
        })
      }
    }
    return { role, html: copy.innerHTML }
  }
  async function capture(request) {
    if (request.path && location.pathname.replace(/\/$/, '') !== request.path) return { status: 'waiting' }
    if (isBusy()) return { status: 'streaming' }
    const initial = location.href
    let turns = listTurns()
    if (!turns.length) return { status: 'waiting' }
    const stamp = () => root().textContent.length
    const length = stamp()
    await delay(380)
    if (location.href !== initial) return { status: 'changed' }
    if (isBusy() || stamp() !== length) return { status: 'waiting' }
    turns = listTurns()
    const stats = { imageSize: 0, missing: 0 }
    const messages = []
    for (const turn of turns) {
      if (location.href !== initial) return { status: 'changed' }
      const item = await copyTurn(turn, stats)
      if (item.html.trim()) messages.push(item)
    }
    if (!messages.length) return { status: 'waiting' }
    if (location.href !== initial) return { status: 'changed' }
    const title = document.title
      .replace(/\s*[-|–]\s*ChatGPT$/i, '')
      .replace(/^ChatGPT\s*[-|–]\s*/i, '')
      .trim()
    const indexes = [...root().querySelectorAll('[data-testid^=conversation-turn-]')]
      .map((el) => Number(el.dataset.testid.split('-').at(-1)))
      .filter(Number.isFinite)
    return {
      status: 'ok',
      title,
      messages,
      missing: stats.missing,
      partial:
        indexes.length > 0 &&
        (Math.min(...indexes) > 1 || Math.max(...indexes) - Math.min(...indexes) + 1 > indexes.length),
    }
  }
  chrome.runtime.onMessage.addListener((request, sender, reply) => {
    if (sender.id !== chrome.runtime.id) return
    if (request.type === 'has-conversation') {
      reply(!!root().querySelector(roleSelector + ',' + turnSelector))
      return
    }
    if (
      request.type !== 'capture-conversation' ||
      !sender.url?.startsWith(chrome.runtime.getURL('index.html'))
    )
      return
    capture(request).then(reply, () => reply({ status: 'error' }))
    return true
  })
})()
