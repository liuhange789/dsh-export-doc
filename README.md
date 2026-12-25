# Export Doc — turn a DeepSeek Harness chat into a real Word file

No config. No API key. Offline. Zero dependencies.

Your conversations are the most valuable thing in the Harness, and they were
stuck inside it. This plugin writes them out as files you can actually send:
a **real .docx** (not HTML renamed), clean **Markdown**, or plain **text**.

- **One button** in the Session header: pick Word / Markdown / text, press Enter
- **Real OOXML**: `[Content_Types].xml`, `word/document.xml`, `word/styles.xml` —
  opens in Word, WPS and LibreOffice without a repair prompt
- **Nothing is lost**: headings, bullet and numbered lists, blockquotes, tables
  and fenced code blocks (monospace, shaded) survive the trip
- **Pick what you export**: whole session, last N messages, a 1-based message
  selection, or a time window (`since` / `until`)
- **Files you can find again**: `<workspace>/exports/YYYYMMDD-HHMM-<title>.docx`

DSH ≥ 0.2.2-rc.5 · any model · works offline

## Install

```bash
dsh plugin --profile web add dsh-export-doc
```

## Use it

Click **⇩ Export** in the Session header and choose a format. The command is
staged in the composer; one Enter exports:

```text
/export              → Word (default)
/export docx
/export md,txt
/export last 20      → only the last 20 messages
/export all 周报 12-25 → all three formats, custom title
```

Or let the model call the tool:

```text
export this conversation as Word
export_preview first, then export_session format=docx limit=40
```

```text
Exported 42 message(s) from `session-8f3c…`:

- DOCX: /work/demo/exports/20261225-1430-周报.docx (38 412 bytes)
- MD:   /work/demo/exports/20261225-1430-周报.md (21 884 bytes)
```

## Tools and commands

| Surface | Name | What it does |
| --- | --- | --- |
| Tool | `export_session` | Write `md` / `docx` / `txt` / `all`; `sessionId`, `title`, `outDir`, `limit`, `selection`, `since`, `until` |
| Tool | `export_preview` | Message count, role split, byte sizes and the first lines — writes nothing |
| Command | `/export` | `[md\|docx\|txt\|all] [last N] [title]` |

## What the Word file looks like

| Markdown in the chat | In the .docx |
| --- | --- |
| `# Title` / `## Title` | Heading 1 / Heading 2 with outline levels |
| `- item`, `1. item` | Indented list paragraphs with bullet / number |
| `> quote` | Italic grey quote |
| ` ```js … ``` ` | Consolas runs on a light grey shade |
| `**bold**` | Bold run (inline emphasis preserved) |

Sections are split per message with a `User · 2026-12-25 14:30` / `Assistant · …`
heading, so the transcript reads in order in a printed document.

## Limits, honestly

- Exports **user and assistant text only** — tool calls, reasoning tokens and
  system events are skipped on purpose (they are not the conversation).
- Inline images and attachments are not embedded; their text placeholders stay.
- A1 paper size is A4 with 1-inch margins; edit `word/sectPr` if you need Letter.

## License

MIT © liuhange
