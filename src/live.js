import { fromHTML } from './imports'
import { guessTitle } from './conversation'

export const inExtension =
  !!globalThis.chrome?.runtime?.id &&
  !!globalThis.chrome?.tabs?.sendMessage &&
  chrome.runtime.getURL('index.html') === location.origin + '/index.html'

export function chatUrl(input) {
  try {
    const url = new URL(input.trim())
    if (url.origin !== 'https://chatgpt.com' || url.username || url.password) return null
    const path = url.pathname.replace(/\/$/, '')
    if (!/^\/(?:g\/[A-Za-z0-9_-]+\/)?(?:c|share)\/[A-Za-z0-9_-]+$/.test(path)) return null
    return url.origin + path
  } catch {
    return null
  }
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms))
async function untilReady(tabId, path, onStatus, signal) {
  let streaming = false
  const end = Date.now() + 60000
  while (Date.now() < end) {
    signal.throwIfAborted()
    let response
    try {
      response = await chrome.tabs.sendMessage(tabId, { type: 'capture-conversation', path }, { frameId: 0 })
    } catch {
      // A link may still be loading or waiting for the user to sign in.
      const tab = await chrome.tabs.get(tabId).catch(() => null)
      if (!tab) throw new Error('The conversation tab was closed. Reopen it and click Convert chat to PDF.')
    }
    if (response?.status === 'ok') return response
    if (response?.status === 'changed')
      throw new Error('The conversation changed. Run Convert chat to PDF again.')
    if (response?.status === 'error')
      throw new Error('Could not read the page. Open the full conversation or paste your chat here.')
    streaming = response?.status === 'streaming'
    onStatus(streaming ? 'Waiting for the reply to finish…' : 'Waiting for the chat to load…')
    await wait(850)
  }
  throw new Error(
    streaming
      ? 'The reply is still being written. Try again after it finishes.'
      : 'No conversation was available. Check that you are signed in and can see the messages, then click Convert chat to PDF again.',
  )
}

export async function importFromBrowser({ sourceId, url }, onStatus, signal) {
  if (!inExtension) throw new Error('Open the conversation in Chrome and use the ChatToPDF extension.')
  const previewTab = await chrome.tabs.getCurrent()
  let id = sourceId
  const urlToOpen = url ? chatUrl(url) : ''
  if (url && !urlToOpen) throw new Error('Enter a ChatGPT conversation or shared chat link.')
  if (urlToOpen) {
    const tab = await chrome.tabs.create({ url: urlToOpen, active: true })
    id = tab.id
  }
  if (!Number.isInteger(id) || id <= 0) throw new Error('Open the conversation and use Convert chat to PDF.')
  let captured
  try {
    captured = await untilReady(id, urlToOpen ? new URL(urlToOpen).pathname : '', onStatus, signal)
  } finally {
    // Only return focus if this is still the conversation tab we opened.
    if (urlToOpen && previewTab && !signal.aborted) {
      const current = await chrome.tabs.get(id).catch(() => null)
      if (current?.active) await chrome.tabs.update(previewTab.id, { active: true }).catch(() => {})
    }
  }
  signal.throwIfAborted()
  onStatus('Formatting your conversation…')
  const messages = []
  for (const item of captured.messages) {
    if (!['user', 'assistant'].includes(item.role)) continue
    const text = fromHTML(item.html)
    if (text.trim()) messages.push({ role: item.role, text })
  }
  if (!messages.length)
    throw new Error('No readable messages found. Paste the chat text or import its JSON export.')
  const title = captured.title && captured.title !== 'ChatGPT' ? captured.title : guessTitle(messages[0].text)
  const warnings = []
  if (captured.missing)
    warnings.push(
      'Some figures were unavailable to this browser. Use Edit chat → Add image for any missing figures.',
    )
  if (captured.partial)
    warnings.push(
      'This page appears to contain only part of the conversation. Load earlier messages or use a JSON export for the full history.',
    )
  return { title, messages, live: true, warnings }
}
