/**
 * Session → document renderers. One extractor turns DSH session events into an
 * ordered message list; three renderers turn that list into Markdown, plain text
 * or a real .docx (OOXML) buffer. Everything is synchronous and dependency-free.
 */
import { buildZip } from './zipwrite.js'

/** Flatten any message payload shape into plain text. */
export function textOf(message) {
  if (typeof message === 'string') return message
  if (Array.isArray(message)) return message.map(textOf).filter(Boolean).join('\n')
  if (message && typeof message === 'object') {
    if (typeof message.text === 'string') return message.text
    if (typeof message.content === 'string') return message.content
    if (message.content) return textOf(message.content)
    if (message.message?.content) return textOf(message.message.content)
  }
  return ''
}

/** Normalize a timestamp in seconds, milliseconds or ISO form to epoch ms. */
export function normalizeTime(raw) {
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw < 1e12 ? raw * 1000 : raw
  if (typeof raw === 'string') {
    const parsed = Date.parse(raw)
    return Number.isNaN(parsed) ? 0 : parsed
  }
  return 0
}

/**
 * Extract the conversation from a session's event log. Tool calls, reasoning and
 * system events are dropped: an export should read like the chat the user saw.
 */
export function collectMessages(events, options = {}) {
  const messages = []
  for (const event of events ?? []) {
    const type = String(event?.type ?? '')
    const role = type === 'user/message' ? 'user' : type === 'assistant/message' ? 'assistant' : null
    if (role === null) continue
    const data = event?.data ?? {}
    const text = textOf(data.message ?? data.text ?? data).trim()
    if (!text) continue
    messages.push({ role, text, ts: normalizeTime(event?.time ?? data?.time ?? event?.timestamp) })
  }
  const since = Number(options.since ?? 0) || 0
  const until = Number(options.until ?? 0) || 0
  const filtered = messages.filter((m) => (!since || m.ts >= since) && (!until || m.ts <= until))
  const sel = options.selection
  if (Array.isArray(sel) && sel.length > 0) {
    const wanted = new Set(sel.map((n) => Number(n) - 1))
    return filtered.filter((_, index) => wanted.has(index))
  }
  const limit = Number(options.limit ?? 0) || 0
  return limit > 0 ? filtered.slice(-limit) : filtered
}

/** One-line conversation title, derived from the first user message. */
export function deriveTitle(messages, fallback = 'conversation') {
  const first = (messages ?? []).find((m) => m.role === 'user' && m.text.trim())
  const raw = (first?.text ?? '').replace(/\s+/g, ' ').trim()
  if (!raw) return fallback
  return raw.length > 60 ? `${raw.slice(0, 60)}…` : raw
}

/** Filesystem-safe, timestamped file stem such as `20261225-1430-hello-world`. */
export function fileStem(title, at = Date.now()) {
  const d = new Date(at)
  const pad = (n) => String(n).padStart(2, '0')
  const stamp = `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}`
  const slug = String(title ?? '')
    .toLowerCase()
    .replace(/[^\w\u4e00-\u9fa5]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
  return slug ? `${stamp}-${slug}` : stamp
}

function stamp(ms) {
  if (!ms) return ''
  const d = new Date(ms)
  const pad = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

/** Render the conversation as Markdown, preserving fenced code blocks. */
export function toMarkdown(messages, meta = {}) {
  const lines = []
  const title = meta.title ?? deriveTitle(messages)
  lines.push(`# ${title}`, '')
  const facts = []
  if (meta.sessionId) facts.push(`- Session: \`${meta.sessionId}\``)
  if (meta.workspace) facts.push(`- Workspace: \`${meta.workspace}\``)
  facts.push(`- Messages: ${messages.length}`)
  facts.push(`- Exported: ${stamp(meta.exportedAt ?? Date.now())}`)
  lines.push(...facts, '', '---', '')
  for (const message of messages) {
    lines.push(`## ${message.role === 'user' ? 'User' : 'Assistant'}${message.ts ? ` · ${stamp(message.ts)}` : ''}`, '')
    lines.push(message.text, '')
  }
  return lines.join('\n')
}

/** Render the conversation as plain text with a simple role prefix. */
export function toPlainText(messages, meta = {}) {
  const out = []
  const title = meta.title ?? deriveTitle(messages)
  out.push(title, '='.repeat(Math.min(72, Math.max(3, title.length))), '')
  if (meta.sessionId) out.push(`Session: ${meta.sessionId}`)
  out.push(`Messages: ${messages.length}`, `Exported: ${stamp(meta.exportedAt ?? Date.now())}`, '')
  for (const message of messages) {
    out.push(`[${message.role === 'user' ? 'USER' : 'ASSISTANT'}${message.ts ? ` ${stamp(message.ts)}` : ''}]`)
    out.push(message.text, '')
  }
  return out.join('\n')
}

/* ------------------------------- docx ---------------------------------- */

function escapeXml(text) {
  return String(text)
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

/** Split `**bold**` runs so emphasis survives without a Markdown parser. */
function inlineRuns(text, base = {}) {
  const runs = []
  const pattern = /\*\*([^*]+)\*\*/g
  let last = 0
  let match
  while ((match = pattern.exec(text)) !== null) {
    if (match.index > last) runs.push({ text: text.slice(last, match.index), bold: false })
    runs.push({ text: match[1], bold: true })
    last = match.index + match[0].length
  }
  if (last < text.length) runs.push({ text: text.slice(last), bold: false })
  if (runs.length === 0) runs.push({ text: '', bold: false })
  return runs.map((run) => runParagraphText(run.text, { ...base, bold: run.bold && base.bold !== false }))
}

function runParagraphText(text, style = {}) {
  const props = []
  if (style.bold) props.push('<w:b/>')
  if (style.mono) props.push('<w:rFonts w:ascii="Consolas" w:hAnsi="Consolas" w:eastAsia="Consolas"/>')
  if (style.size) props.push(`<w:sz w:val="${style.size}"/><w:szCs w:val="${style.size}"/>`)
  if (style.color) props.push(`<w:color w:val="${style.color}"/>`)
  const rPr = props.length ? `<w:rPr>${props.join('')}</w:rPr>` : ''
  const pieces = String(text).split('\n')
  const body = pieces
    .map((piece, index) => `${index > 0 ? '<w:br/>' : ''}<w:t xml:space="preserve">${escapeXml(piece)}</w:t>`)
    .join('')
  return `<w:r>${rPr}${body}</w:r>`
}

function paragraph(text, options = {}) {
  const pPr = []
  if (options.style) pPr.push(`<w:pStyle w:val="${options.style}"/>`)
  if (options.indent) pPr.push(`<w:ind w:left="${options.indent}" w:hanging="${options.hanging ?? 0}"/>`)
  if (options.spacing) pPr.push(`<w:spacing w:before="${options.spacing[0]}" w:after="${options.spacing[1]}"/>`)
  if (options.shade) pPr.push(`<w:shd w:val="clear" w:color="auto" w:fill="${options.shade}"/>`)
  const props = pPr.length ? `<w:pPr>${pPr.join('')}</w:pPr>` : ''
  return `<w:p>${props}${text}</w:p>`
}

function tableCell(text, options = {}) {
  const width = options.width
  const props = [
    `<w:tcW w:w="${width}" w:type="dxa"/>`,
    '<w:tcMar><w:top w:w="40" w:type="dxa"/><w:bottom w:w="40" w:type="dxa"/><w:left w:w="80" w:type="dxa"/><w:right w:w="80" w:type="dxa"/></w:tcMar>',
  ]
  if (options.shade) props.push(`<w:shd w:val="clear" w:color="auto" w:fill="${options.shade}"/>`)
  return `<w:tc><w:tcPr>${props.join('')}</w:tcPr>${paragraph(inlineRuns(text, { bold: options.bold }).join(''), { spacing: [0, 0] })}</w:tc>`
}

/** Render a Markdown pipe table as a bordered Word table. */
function tableXml(rows) {
  const columns = Math.max(...rows.map((row) => row.length))
  const width = Math.floor(9000 / columns)
  const border = ['top', 'left', 'bottom', 'right', 'insideH', 'insideV']
    .map((side) => `<w:${side} w:val="single" w:sz="4" w:space="0" w:color="BFBFBF"/>`)
    .join('')
  const body = rows.map((row, rowIndex) => {
    const cells = []
    for (let index = 0; index < columns; index += 1) {
      cells.push(tableCell(row[index] ?? '', {
        width,
        bold: rowIndex === 0,
        shade: rowIndex === 0 ? 'F2F2F2' : undefined,
      }))
    }
    return `<w:tr>${cells.join('')}</w:tr>`
  }).join('')
  return `<w:tbl><w:tblPr><w:tblW w:w="0" w:type="auto"/><w:tblBorders>${border}</w:tblBorders><w:tblLayout w:type="fixed"/></w:tblPr>${body}</w:tbl>${paragraph('')}`
}

/** Split a `| a | b |` line into trimmed cells. */
function tableCells(line) {
  return line.replace(/^\s*\|/, '').replace(/\|\s*$/, '').split('|').map((cell) => cell.trim())
}

/**
 * Convert Markdown body lines into WordprocessingML paragraphs: headings, fenced
 * code blocks (monospace, shaded), pipe tables, lists and blockquotes.
 */
export function markdownToParagraphs(markdown) {
  const out = []
  const lines = String(markdown ?? '').split('\n')
  let inFence = false
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index]
    if (/^\s*```/.test(line)) {
      inFence = !inFence
      continue
    }
    if (inFence) {
      out.push(paragraph(runParagraphText(line === '' ? ' ' : line, { mono: true, size: 18 }), {
        style: 'Code',
        shade: 'F2F2F2',
        indent: 240,
      }))
      continue
    }
    if (/^\s*\|.*\|\s*$/.test(line) && /^\s*\|[\s:|-]+\|\s*$/.test(lines[index + 1] ?? '')) {
      const rows = [tableCells(line)]
      index += 2
      while (index < lines.length && /^\s*\|.*\|\s*$/.test(lines[index])) {
        rows.push(tableCells(lines[index]))
        index += 1
      }
      index -= 1
      out.push(tableXml(rows))
      continue
    }
    if (!line.trim()) continue
    const heading = /^(#{1,6})\s+(.*)$/.exec(line)
    if (heading) {
      const level = Math.min(3, heading[1].length)
      out.push(paragraph(inlineRuns(heading[2], { bold: true, size: [0, 36, 30, 26][level] }).join(''), {
        style: `Heading${level}`,
      }))
      continue
    }
    if (/^---+\s*$/.test(line)) {
      out.push(paragraph(''))
      continue
    }
    const quote = /^>\s?(.*)$/.exec(line)
    if (quote) {
      out.push(paragraph(
        quote[1] ? inlineRuns(quote[1], { color: '595959' }).join('') : '',
        { style: 'Quote', indent: 360 },
      ))
      continue
    }
    const bullet = /^(\s*)[-*+]\s+(.*)$/.exec(line)
    if (bullet) {
      out.push(paragraph(`<w:r><w:t xml:space="preserve">• </w:t></w:r>${inlineRuns(bullet[2]).join('')}`, {
        style: 'ListParagraph',
        indent: 360 + bullet[1].length * 180,
        hanging: 180,
      }))
      continue
    }
    const numbered = /^(\s*)(\d+)[.)]\s+(.*)$/.exec(line)
    if (numbered) {
      out.push(paragraph(
        `<w:r><w:t xml:space="preserve">${numbered[2]}. </w:t></w:r>${inlineRuns(numbered[3]).join('')}`,
        { style: 'ListParagraph', indent: 360 + numbered[1].length * 180, hanging: 220 },
      ))
      continue
    }
    out.push(paragraph(inlineRuns(line).join('')))
  }
  return out.join('')
}

const CONTENT_TYPES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>`

const ROOT_RELS = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`

const DOC_RELS = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`

const STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:eastAsia="Microsoft YaHei" w:cs="Calibri"/><w:sz w:val="22"/><w:szCs w:val="22"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="288" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style><w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:pPr><w:outlineLvl w:val="0"/><w:spacing w:before="280" w:after="140"/></w:pPr><w:rPr><w:b/><w:sz w:val="36"/><w:szCs w:val="36"/></w:rPr></w:style><w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:basedOn w:val="Normal"/><w:pPr><w:outlineLvl w:val="1"/><w:spacing w:before="240" w:after="120"/></w:pPr><w:rPr><w:b/><w:sz w:val="30"/><w:szCs w:val="30"/></w:rPr></w:style><w:style w:type="paragraph" w:styleId="Heading3"><w:name w:val="heading 3"/><w:basedOn w:val="Normal"/><w:pPr><w:outlineLvl w:val="2"/><w:spacing w:before="200" w:after="100"/></w:pPr><w:rPr><w:b/><w:sz w:val="26"/><w:szCs w:val="26"/></w:rPr></w:style><w:style w:type="paragraph" w:styleId="Code"><w:name w:val="Code"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:after="0" w:line="240" w:lineRule="auto"/></w:pPr><w:rPr><w:rFonts w:ascii="Consolas" w:hAnsi="Consolas" w:eastAsia="Consolas"/><w:sz w:val="18"/></w:rPr></w:style><w:style w:type="paragraph" w:styleId="Quote"><w:name w:val="Quote"/><w:basedOn w:val="Normal"/><w:rPr><w:i/><w:color w:val="595959"/></w:rPr></w:style><w:style w:type="paragraph" w:styleId="ListParagraph"><w:name w:val="List Paragraph"/><w:basedOn w:val="Normal"/></w:style></w:styles>`

/** Build a complete .docx buffer from a Markdown document. */
export function markdownToDocx(markdown) {
  const body = markdownToParagraphs(markdown)
  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="851" w:footer="992" w:gutter="0"/></w:sectPr></w:body></w:document>`
  return buildZip([
    { name: '[Content_Types].xml', data: CONTENT_TYPES },
    { name: '_rels/.rels', data: ROOT_RELS },
    { name: 'word/document.xml', data: documentXml },
    { name: 'word/_rels/document.xml.rels', data: DOC_RELS },
    { name: 'word/styles.xml', data: STYLES },
  ])
}

/** Render the conversation straight to a .docx buffer. */
export function toDocx(messages, meta = {}) {
  return markdownToDocx(toMarkdown(messages, meta))
}
