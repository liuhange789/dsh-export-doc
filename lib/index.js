/**
 * dsh-export-doc — export a DSH conversation to Word (.docx), Markdown or plain
 * text. The host half reads the session log, renders the document and writes it
 * next to the workspace; the client half adds an Export button in the chat.
 */
import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { createLogger, registerCommand, registerTool, workspacePath } from './kit/host.js'
import { readSessionEvents, resolveSession } from './kit/sessionlog.js'
import {
  collectMessages,
  deriveTitle,
  fileStem,
  toDocx,
  toMarkdown,
  toPlainText,
} from './core/export.js'

export const name = 'dsh-export-doc'
export const inject = ['commands', 'tools']

const FORMATS = ['md', 'docx', 'txt']
const EXT = { md: '.md', docx: '.docx', txt: '.txt' }

function parseFormats(raw) {
  const value = String(raw ?? 'md').trim().toLowerCase()
  if (!value || value === 'all') return [...FORMATS]
  if (value === 'markdown') return ['md']
  if (value === 'word') return ['docx']
  if (value === 'text') return ['txt']
  const list = value.split(/[,+\s]+/).filter(Boolean)
  const unknown = list.filter((item) => !FORMATS.includes(item))
  if (unknown.length > 0) throw new Error(`Unknown format "${unknown[0]}". Use md, docx, txt or all.`)
  return [...new Set(list)]
}

function outDir(exec, requested) {
  const base = workspacePath(exec)
  const dir = requested ? (path.isAbsolute(requested) ? requested : path.join(base, requested)) : path.join(base, 'exports')
  return dir
}

async function prepare(args, exec) {
  const session = await resolveSession(args.sessionId ?? '', process.env)
  if (!session) throw new Error('No session log found under $DSH_HOME/sessions. Start a conversation first, or pass a sessionId.')
  const events = await readSessionEvents(session.file)
  const messages = collectMessages(events, {
    since: args.since,
    until: args.until,
    limit: args.limit,
    selection: args.selection,
  })
  if (messages.length === 0) throw new Error(`Session ${session.id} has no matching user/assistant messages to export.`)
  const title = String(args.title ?? '').trim() || deriveTitle(messages, session.id)
  const meta = { title, sessionId: session.id, workspace: session.workspace, exportedAt: Date.now() }
  return { session, messages, meta, dir: outDir(exec, args.outDir) }
}

async function writeOne(dir, stem, format, messages, meta) {
  const file = path.join(dir, `${stem}${EXT[format]}`)
  let data
  if (format === 'docx') data = toDocx(messages, meta)
  else if (format === 'txt') data = Buffer.from(toPlainText(messages, meta), 'utf8')
  else data = Buffer.from(toMarkdown(messages, meta), 'utf8')
  await mkdir(dir, { recursive: true })
  await writeFile(file, data)
  return { file, bytes: data.length }
}

export function apply(ctx) {
  const log = createLogger(ctx, name)
  const disposers = []

  disposers.push(
    registerTool(ctx, {
      name: 'export_session',
      description:
        'Export a DeepSeek Harness conversation to a real Word (.docx), Markdown (.md) or plain-text (.txt) file. Preserves headings, lists, tables and fenced code blocks. Defaults to the most recent session and to Word + Markdown in <workspace>/exports. No API key, offline.',
      parameters: {
        type: 'object',
        additionalProperties: false,
        properties: {
          format: { type: 'string', description: 'md | docx | txt | all (default md; "all" writes all three)' },
          sessionId: { type: 'string', description: 'Session id or a unique prefix; omit for the most recent session' },
          title: { type: 'string', description: 'Document title (default: first user message)' },
          outDir: { type: 'string', description: 'Output directory, absolute or relative to the workspace (default "exports")' },
          limit: { type: 'number', description: 'Export only the last N messages' },
          selection: { type: 'array', items: { type: 'number' }, description: '1-based message indexes to export (overrides limit)' },
          since: { type: 'number', description: 'Only messages at/after this epoch-ms timestamp' },
          until: { type: 'number', description: 'Only messages at/before this epoch-ms timestamp' },
        },
      },
      async execute(args, exec) {
        const formats = parseFormats(args.format)
        const { session, messages, meta, dir } = await prepare(args, exec)
        const stem = fileStem(meta.title, meta.exportedAt)
        const written = []
        for (const format of formats) written.push({ format, ...(await writeOne(dir, stem, format, messages, meta)) })
        log.info(`export_session ${session.id} → ${written.length} file(s)`)
        const lines = [`Exported ${messages.length} message(s) from \`${session.id}\`:`, '']
        for (const item of written) lines.push(`- ${item.format.toUpperCase()}: \`${item.file}\` (${item.bytes} bytes)`)
        lines.push('', 'Open the .docx in Word, WPS or LibreOffice; the .md keeps fenced code blocks intact.')
        return lines.join('\n')
      },
    }),
  )

  disposers.push(
    registerTool(ctx, {
      name: 'export_preview',
      description:
        'Preview an export before writing it: message count, role split, estimated sizes for Word/Markdown/plain text and the first lines. Writes nothing.',
      parameters: {
        type: 'object',
        additionalProperties: false,
        properties: {
          sessionId: { type: 'string', description: 'Session id or prefix; omit for the most recent session' },
          limit: { type: 'number', description: 'Only the last N messages' },
          chars: { type: 'number', description: 'Characters of body to preview (default 600, max 4000)' },
        },
      },
      async execute(args, exec) {
        const { session, messages, meta } = await prepare(args, exec)
        const md = toMarkdown(messages, meta)
        const txt = toPlainText(messages, meta)
        const docx = toDocx(messages, meta)
        const users = messages.filter((m) => m.role === 'user').length
        const chars = Math.max(80, Math.min(4000, Number(args.chars ?? 600)))
        return [
          `## Export preview · \`${session.id}\``,
          '',
          `- Title: ${meta.title}`,
          `- Messages: ${messages.length} (${users} user / ${messages.length - users} assistant)`,
          `- Markdown: ${md.length} chars`,
          `- Plain text: ${txt.length} chars`,
          `- Word: ${docx.length} bytes`,
          '',
          '```markdown',
          md.slice(0, chars),
          '```',
        ].join('\n')
      },
    }),
  )

  disposers.push(
    registerCommand(ctx, {
      name: 'export',
      description: 'Export this conversation: /export | /export docx | /export md,txt | /export last 20 | /export all <title>',
      input: '[md|docx|txt|all] [last N] [title]',
      handler: async (raw, invocation) => {
        const inv = typeof raw === 'string' ? invocation ?? {} : raw ?? {}
        const input = String(typeof raw === 'string' ? raw : raw?.rawInput ?? '').trim()
        const args = {}
        let rest = input
        const formatMatch = /^(md|docx|txt|all|markdown|word|text)\b\s*/i.exec(rest)
        if (formatMatch) {
          args.format = formatMatch[1]
          rest = rest.slice(formatMatch[0].length)
        }
        const unsupported = /^(pdf|doc|ppt|pptx|xlsx|csv|html|json|rtf|odt)\b/i.exec(rest)
        if (unsupported) {
          throw new Error(`Unsupported format "${unsupported[1]}": this plugin writes md, docx or txt only.`)
        }
        const lastMatch = /^last\s+(\d+)\s*/i.exec(rest)
        if (lastMatch) {
          args.limit = Number(lastMatch[1])
          rest = rest.slice(lastMatch[0].length)
        }
        const title = rest.trim()
        if (title) args.title = title
        if (!args.format) args.format = 'docx'
        const formats = parseFormats(args.format)
        const { session, messages, meta, dir } = await prepare(args, inv)
        const stem = fileStem(meta.title, meta.exportedAt)
        const written = []
        for (const format of formats) written.push({ format, ...(await writeOne(dir, stem, format, messages, meta)) })
        return [
          `Exported ${messages.length} message(s) from \`${session.id}\`:`,
          ...written.map((item) => `- ${item.format.toUpperCase()}: ${item.file} (${item.bytes} bytes)`),
        ].join('\n')
      },
    }),
  )

  return () => {
    for (const dispose of disposers) {
      try {
        dispose?.()
      } catch {
        // best effort
      }
    }
  }
}
