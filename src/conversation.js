// Parsers are independent of React and the DOM, so raw exports can be tested in Node.
const rolePattern =
  /^\s{0,3}(?:#{1,6}\s+)?(?:\*\*)?(you(?: said)?|user|me|assistant|chatgpt(?: said)?|ai)\s*(?:(?:\*\*)?\s*[:：]\s*(?:\*\*)?\s*(.*)|(?:\*\*)?\s*)$/i

export function parseChat(source) {
  const text = source.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')
  const messages = []
  let role = 'assistant',
    lines = [],
    fence = '',
    found = false
  function flush() {
    const value = lines.join('\n').replace(/^\n+|\s+$/g, '')
    if (value.trim()) messages.push({ role, text: value })
    lines = []
  }

  for (const line of text.split('\n')) {
    const marker = line.match(/^ {0,3}(`{3,}|~{3,})/)
    if (fence) {
      if (marker && marker[1].startsWith(fence) && marker[1] === line.trim()) fence = ''
    } else if (marker) {
      fence = marker[1]
    } else {
      const label = line.match(rolePattern)
      if (label) {
        if (!found && /^# [^\n]+$/.test(lines.join('\n').trim())) lines = []
        flush()
        found = true
        role = /^(?:you|user|me)/i.test(label[1]) ? 'user' : 'assistant'
        if (label[2]) lines.push(label[2])
        continue
      }
    }
    lines.push(line)
  }
  flush()
  return messages
}

export function serializeChat(messages) {
  return messages.map((m) => (m.role === 'user' ? 'You' : 'ChatGPT') + ':\n' + m.text).join('\n\n')
}

export function guessTitle(text) {
  const heading = text.trim().match(/^#\s+(.+)$/m)?.[1]
  if (heading && heading.trim().length <= 150) return heading.trim()
  const body = heading || parseChat(text)[0]?.text || ''
  const line =
    body
      .replace(/!\[.*?\]\(.*?\)/g, '')
      .split('\n')
      .find((s) => s.trim() && !/^[`~]{3}/.test(s.trim())) || ''
  const cleaned = line
    .replace(/[*`#_>]/g, '')
    .trim()
    .replace(/[?.!]$/, '')
  if (/^(?:<svg\b|&lt;svg|flowchart |graph (?:TD|LR)\b)/i.test(cleaned)) return 'ChatGPT diagram'
  return cleaned.length > 56
    ? cleaned.slice(0, 55).replace(/\s+\S*$/, '') + '…'
    : cleaned || 'ChatGPT conversation'
}

export function safeName(title) {
  const name = title
    .replace(/\.pdf$/i, '')
    .replace(/[\x00-\x1f<>:"/\\|?*]/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 110)
    .replace(/\.+$/, '')
  return (
    (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i.test(name) ? '_' : '') + (name || 'Conversation') + '.pdf'
  )
}

export function conversationsFromJSON(json) {
  const data = json?.conversations ?? json
  const list = Array.isArray(data) ? (data[0]?.role || data[0]?.author ? [{ messages: data }] : data) : [data]
  const records = list.filter((c) => c && (c.mapping || Array.isArray(c.messages)))
  if (!records.length)
    throw new Error(
      'No conversations found. Choose a ChatGPT conversations JSON file with messages or a mapping.',
    )
  return records
}

// Follow the chosen leaf back to its root. Sorting every node by time would
// interleave regenerated answers and edited versions of the user's questions.
function branch(record) {
  if (!record.mapping) return record.messages
  const nodes = record.mapping
  let id = record.current_node
  if (!nodes[id]) {
    const leaves = Object.keys(nodes).filter((key) => !nodes[key]?.children?.length)
    id = leaves
      .sort((a, b) => (nodes[a]?.message?.create_time || 0) - (nodes[b]?.message?.create_time || 0))
      .pop()
    if (!id || !nodes[id]?.parent) return Object.values(nodes).map((n) => n?.message)
  }
  const result = [],
    seen = new Set()
  while (id && nodes[id] && !seen.has(id)) {
    seen.add(id)
    result.push(nodes[id].message)
    id = nodes[id].parent
  }
  return result.reverse()
}

export function messagesFromRecord(record, imageFor = () => '') {
  return branch(record).flatMap((message) => {
    const role = message?.author?.role || message?.role
    if (
      !['user', 'assistant'].includes(role) ||
      message.metadata?.is_visually_hidden_from_conversation ||
      ['analysis', 'commentary'].includes(message.channel) ||
      (message.recipient && message.recipient !== 'all')
    )
      return []
    const content = message.content ?? message.text
    if (['thoughts', 'reasoning_recap', 'model_editable_context'].includes(content?.content_type)) return []
    const parts = Array.isArray(content) ? content : (content?.parts ?? [content])
    if (!Array.isArray(parts)) return []
    let text = parts
      .map((p) => {
        if (typeof p === 'string') return p
        if (p?.asset_pointer || p?.type === 'image_url') {
          const data = imageFor(p.asset_pointer || p.image_url?.url)
          return data ? '![Attached image](' + data + ')' : ' *[Image unavailable in this export]* '
        }
        return typeof p?.text === 'string' ? p.text : ''
      })
      .join('\n\n')
      .trim()
    if (!text) return []
    if (content?.content_type === 'code') text = '```' + (content.language || '') + '\n' + text + '\n```'
    return [{ role, text }]
  })
}

// Older chat.html exports carry JSON inside a script. Read the array as
// data only. Never run imported scripts, even when parsing fails.
export function embeddedData(html) {
  const match = /\b(?:var|let|const)\s+jsonData\s*=\s*(?=\[)/.exec(html)
  if (!match) return null
  const start = match.index + match[0].length
  let quoted = false,
    depth = 0
  for (let i = start; i < html.length; i++) {
    const c = html[i]
    if (quoted && c === '\\') i++
    else if (c === '"') quoted = !quoted
    else if (!quoted && c === '[') depth++
    else if (!quoted && c === ']' && --depth === 0) return JSON.parse(html.slice(start, i + 1))
  }
  throw new Error('Incomplete conversation data in this HTML file. Try conversations.json instead.')
}
