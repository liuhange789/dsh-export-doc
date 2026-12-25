# 对话导出 —— 把 DeepSeek Harness 对话变成真正的 Word 文件

零配置、零密钥、离线可用、无第三方依赖。

对话是这个工具里最值钱的东西，但以前只能留在里面。这个插件把它们写成你能直接发出去的文件：
**真正的 .docx**（不是把 HTML 改后缀）、干净的 **Markdown**、或纯 **文本**。

- 会话头一个 **⇩ 导出** 按钮：选 Word / Markdown / 文本，回车即出文件
- **真 OOXML**：含 `[Content_Types].xml`、`word/document.xml`、`word/styles.xml`，
  Word、WPS、LibreOffice 打开都不弹"修复"
- **内容不丢**：标题、有序/无序列表、引用、表格、围栏代码块（等宽 + 浅灰底）全部保留
- **想导哪段导哪段**：整个会话、最近 N 条、按序号挑选、或按时间段（`since` / `until`）
- **文件找得到**：`<工作区>/exports/YYYYMMDD-HHMM-<标题>.docx`

DSH ≥ 0.2.2-rc.5 · 任意模型 · 可离线

## 安装

```bash
dsh plugin --profile web add dsh-export-doc
```

## 怎么用

点会话头的 **⇩ 导出**，选格式。命令会填进输入框，回车即导出：

```text
/export              → 默认 Word
/export docx
/export md,txt
/export last 20      → 只导最近 20 条
/export all 周报 12-25 → 三种格式全出，自定义标题
```

也可以直接让模型调用工具：

```text
把这段对话导出成 Word
先用 export_preview 看看体积，再 export_session format=docx limit=40
```

```text
Exported 42 message(s) from `session-8f3c…`:

- DOCX: /work/demo/exports/20261225-1430-周报.docx (38 412 bytes)
- MD:   /work/demo/exports/20261225-1430-周报.md (21 884 bytes)
```

## 工具与命令

| 入口 | 名称 | 作用 |
| --- | --- | --- |
| 工具 | `export_session` | 写 `md` / `docx` / `txt` / `all`；支持 `sessionId`、`title`、`outDir`、`limit`、`selection`、`since`、`until` |
| 工具 | `export_preview` | 先看消息条数、角色分布、三种格式体积和开头几行，不写文件 |
| 命令 | `/export` | `[md\|docx\|txt\|all] [last N] [标题]` |

## Word 里的效果

| 对话里的 Markdown | .docx 里 |
| --- | --- |
| `# 标题` / `## 标题` | 标题 1 / 标题 2（带大纲级别，可生成目录） |
| `- 项`、`1. 项` | 带缩进的列表段落 |
| `> 引用` | 灰色斜体引用 |
| ` ```js … ``` ` | Consolas 等宽 + 浅灰底 |
| `**加粗**` | 加粗 run，行内强调不丢 |

每条消息单独成节，抬头是 `User · 2026-12-25 14:30` / `Assistant · …`，打印出来就是一份按时间顺序的谈话记录。

## 边界（说清楚）

- 只导 **用户与助手的文本**；工具调用、推理过程、系统事件按设计跳过（那不是对话内容）。
- 内嵌图片与附件不打包，只保留文字占位。
- 纸张为 A4、一英寸页边距；需要 Letter 请改 `word/sectPr`。

## 许可

MIT © liuhange
