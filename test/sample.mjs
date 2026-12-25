import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { toDocx, toMarkdown } from '../src/core/export.js'

const messages = [
  { role: 'user', text: '帮我把今天的周报整理成文档，包含进度、问题和下周计划。', ts: Date.now() - 3600_000 },
  {
    role: 'assistant',
    text: [
      '# 本周周报（12/22 - 12/26）',
      '',
      '## 一、完成情况',
      '',
      '- **插件发布**：10 个新插件全部上架 npm，仓库与 awesome 列表同步',
      '- 会话导出能力补齐，客户端按钮可用',
      '1. 文档链路打通',
      '2. 下载量汇总表完成',
      '',
      '## 二、遇到的问题',
      '',
      '> 下载统计接口有 Cloudflare 限流，需要退避重试。',
      '',
      '```js',
      "const sleep = (ms) => new Promise((r) => setTimeout(r, ms))",
      'await sleep(600)',
      '```',
      '',
      '## 三、下周计划',
      '',
      '- 继续跟踪收录审核',
      '- 补齐 README 截图',
    ].join('\n'),
    ts: Date.now() - 3000_000,
  },
]

const meta = { title: '周报导出样张', sessionId: 'session-demo', exportedAt: Date.now() }
const dir = path.join(process.cwd(), 'exports')
await mkdir(dir, { recursive: true })
const docx = toDocx(messages, meta)
await writeFile(path.join(dir, 'sample.docx'), docx)
await writeFile(path.join(dir, 'sample.md'), toMarkdown(messages, meta), 'utf8')
console.log(`sample.docx ${docx.length} bytes`)
