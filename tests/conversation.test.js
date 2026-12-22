import assert from 'node:assert/strict'
import test from 'node:test'
import {
  parseChat,
  serializeChat,
  conversationsFromJSON,
  messagesFromRecord,
  safeName,
  embeddedData,
} from '../src/conversation.js'
import { pageCuts, pageSpec, defaults } from '../src/pagination.js'
import { sample } from '../src/sample.js'

test('labels in fenced code survive parsing and editing', () => {
  const source =
    '## You said:\nHello\n\n**ChatGPT said:**\n```text\nUser: code\nAssistant: still code\n```\n\n**You:** thanks!'
  const messages = parseChat(source)
  assert.deepEqual(
    messages.map((m) => m.role),
    ['user', 'assistant', 'user'],
  )
  assert.match(messages[1].text, /User: code/)
  assert.equal(messages[2].text, 'thanks!')
  assert.deepEqual(parseChat(serializeChat(sample.messages)), sample.messages)
})
test('unlabeled text and Persian input', () => {
  assert.deepEqual(parseChat('سلام دنیا'), [{ role: 'assistant', text: 'سلام دنیا' }])
  assert.equal(parseChat('ChatGPT:\nسلام\n\nYou: thanks')[0].text, 'سلام')
})
test('include the visible selected branch only and ignore internal messages', () => {
  const node = (parent, role, text, rest = {}) => ({
    parent,
    message: { author: { role }, content: { parts: [text] }, ...rest },
  })
  const record = {
    title: 'test',
    current_node: 'tail',
    mapping: {
      root: node(null, 'system', 'internal'),
      first: node('root', 'user', 'question'),
      alternate: node('first', 'assistant', 'not chosen'),
      hidden: node('first', 'assistant', 'not visible', {
        metadata: { is_visually_hidden_from_conversation: true },
      }),
      thought: node('hidden', 'assistant', 'private', { channel: 'analysis' }),
      reply: node('thought', 'assistant', 'answer'),
      tail: node('reply', 'tool', 'ignored'),
    },
  }
  assert.deepEqual(messagesFromRecord(record), [
    { role: 'user', text: 'question' },
    { role: 'assistant', text: 'answer' },
  ])
  assert.throws(() => conversationsFromJSON({ foo: 1 }))
  assert.equal(conversationsFromJSON([{ role: 'user', content: 'hello' }])[0].messages.length, 1)
})
test('images, JSON in old HTML and plain message arrays', () => {
  const record = {
    title: 'example ] [ " ]',
    messages: [
      { role: 'user', content: { parts: ['Hey', { asset_pointer: 'file-service://img' }] } },
      { role: 'assistant', content: 'Hi' },
    ],
  }
  assert.deepEqual(embeddedData('<script>var jsonData = ' + JSON.stringify([record]) + ';throw 1</script>'), [
    record,
  ])
  assert.match(messagesFromRecord(record)[0].text, /Image unavailable/)
  assert.match(messagesFromRecord(record, () => 'embedded')[0].text, /!\[Attached image\]\(embedded\)/)
  assert.equal(messagesFromRecord(record)[1].text, 'Hi')
})
test('file names are safe on Windows', () => {
  assert.equal(safeName('API: GET / POST? .pdf'), 'API- GET - POST-.pdf')
  assert.equal(safeName('CON'), '_CON.pdf')
  assert.equal(safeName(' '), 'Conversation.pdf')
})
test('avoid cutting through lines and wrap to measured page sizes', () => {
  assert.deepEqual(
    pageCuts(286, 100, [
      { top: 92, bottom: 108 },
      { top: 182, bottom: 196 },
    ]),
    [0, 92, 182, 282, 286],
  )
  const s = pageSpec(defaults)
  assert.deepEqual([s.wMM, s.hMM], [210, 297])
  assert.equal(s.inner + 2 * s.inset, s.width)
  const cuts = pageCuts(845, 300, [
    { top: 0, bottom: 810, soft: true },
    { top: 295, bottom: 315 },
  ])
  assert.deepEqual(cuts, [0, 295, 595, 845])
})
