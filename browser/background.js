// Only a tab number crosses this worker. Chat content never enters storage.
function openPreview(tabId) {
  const hash = Number.isInteger(tabId) && tabId >= 0 ? '#tab=' + tabId : '#import'
  return chrome.tabs.create({ url: chrome.runtime.getURL('index.html') + hash })
}

chrome.runtime.onMessage.addListener((request, sender, reply) => {
  if (
    request?.type !== 'open-conversation-preview' ||
    sender.id !== chrome.runtime.id ||
    sender.frameId !== 0 ||
    !sender.url?.startsWith('https://chatgpt.com/') ||
    !sender.tab
  )
    return
  openPreview(sender.tab.id).then(
    () => reply(true),
    () => reply(false),
  )
  return true
})

// The toolbar icon also works if ChatGPT moves or obscures its header.
chrome.action.onClicked.addListener(async (tab) => {
  let hasChat = false
  try {
    hasChat = await chrome.tabs.sendMessage(tab.id, { type: 'has-conversation' }, { frameId: 0 })
  } catch {}
  await openPreview(hasChat ? tab.id : null)
})
