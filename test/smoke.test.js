import test from 'node:test'
import assert from 'node:assert/strict'
import { readZip, zipText } from '../src/kit/zip.js'
import {
  collectMessages,
  deriveTitle,
  fileStem,
  markdownToDocx,
  toMarkdown,
  toPlainText,
} from '../src/core/export.js'
import { apply, name } from '../src/index.js'

const EVENTS = [
  { type: 'session/created', time: 1766000000000, data: {} },
  { type: 'user/message', time: 1766000001000, data: { message: { role: 'user', content: '导出这段对话' } } },
  { type: 'assistant/reasoning', time: 1766000002000, data: { text: 'hidden' } },
  { type: 'assistant/message', time: 1766000003000, data: { message: { role: 'assistant', content: [{ type: 'text', text: '# 结论\n\n- **加粗**要点\n\n```js\nconst a = 1\n```' }] } } },
  { type: 'user/message', time: 1766000004000, data: { message: { role: 'user', content: '再补一句' } } },
]

test('collectMessages keeps user/assistant text and drops other events', () => {
  const messages = collectMessages(EVENTS)
  assert.equal(messages.length, 3)
  assert.deepEqual(messages.map((m) => m.role), ['user', 'assistant', 'user'])
  assert.ok(messages[1].text.includes('const a = 1'))
})

test('collectMessages honours limit and selection', () => {
  assert.equal(collectMessages(EVENTS, { limit: 1 }).length, 1)
  const picked = collectMessages(EVENTS, { selection: [2] })
  assert.equal(picked.length, 1)
  assert.ok(picked[0].text.startsWith('# 结论'))
})

test('markdown and text renderers keep code fences', () => {
  const messages = collectMessages(EVENTS)
  const meta = { title: 'T', sessionId: 'session-1', exportedAt: 1766000000000 }
  const md = toMarkdown(messages, meta)
  assert.ok(md.startsWith('# T'))
  assert.ok(md.includes('```js'))
  assert.ok(md.includes('## Assistant'))
  const txt = toPlainText(messages, meta)
  assert.ok(txt.includes('[USER '))
  assert.ok(txt.includes('Session: session-1'))
})

test('docx output is a readable OOXML package', () => {
  const messages = collectMessages(EVENTS)
  const buffer = markdownToDocx(toMarkdown(messages, { title: '导出', exportedAt: 1766000000000 }))
  assert.equal(buffer.subarray(0, 2).toString('latin1'), 'PK')
  const entries = readZip(buffer)
  for (const part of ['[Content_Types].xml', '_rels/.rels', 'word/document.xml', 'word/styles.xml']) {
    assert.ok(entries.has(part), `missing ${part}`)
  }
  const xml = zipText(entries, 'word/document.xml')
  assert.ok(xml.includes('<w:body>'))
  assert.ok(xml.includes('导出'))
  assert.ok(xml.includes('Heading1'))
  assert.ok(xml.includes('Consolas'))
})

test('fileStem is filesystem safe and timestamped', () => {
  const stem = fileStem('Hello: World / 测试?', new Date(2026, 11, 25, 14, 30).getTime())
  assert.equal(stem, '20261225-1430-hello-world-测试')
})

test('deriveTitle falls back to the session id', () => {
  assert.equal(deriveTitle([], 'session-9'), 'session-9')
  assert.equal(deriveTitle([{ role: 'user', text: '  hi  ' }]), 'hi')
})

test('apply registers tools and the /export command', async () => {
  const tools = []
  const commands = []
  const ctx = {
    tools: { register: (def) => (tools.push(def), () => {}) },
    commands: { register: (def) => (commands.push(def), () => {}) },
  }
  const dispose = apply(ctx)
  assert.equal(name, 'dsh-export-doc')
  assert.deepEqual(tools.map((t) => t.name), ['export_session', 'export_preview'])
  assert.deepEqual(commands.map((c) => c.name), ['export'])
  const bad = await commands[0].handler({ rawInput: 'pdf' })
  assert.equal(bad.kind, 'error')
  assert.ok(bad.text.includes('Unsupported format'))
  dispose()
})
