// Generated from src/client.js by scripts/build.mjs; do not edit.
;(function () {
  const registry = window.__ModuleLoader__
  if (registry === undefined || typeof registry.load !== 'function') {
    console.error('dsh-export-doc: window.__ModuleLoader__ is unavailable')
    return
  }
  registry.load({
    id: 'dsh-export-doc',
    factory: function (require) {
      var module = { exports: {} }
      var exports = module.exports
/**
 * Browser half: an Export button in the Session header. It stages the
 * `/export docx` command in the composer so one Enter writes a real .docx next
 * to the workspace — no API key, no extra permissions, nothing sent for you.
 */
const React = require('react')

const COMMANDS = [
  { id: 'docx', label: 'Word (.docx)', command: '/export docx', hint: 'Real Word file with headings and code blocks' },
  { id: 'md', label: 'Markdown (.md)', command: '/export md', hint: 'Plain Markdown, fenced code kept' },
  { id: 'txt', label: 'Text (.txt)', command: '/export txt', hint: 'Plain text, best for grep and diff' },
]

/** Find the composer input in either textarea or contenteditable form. */
function findComposer() {
  const candidates = [
    'textarea[data-slot="conversation.input"]',
    '[data-slot="conversation.input"] textarea',
    'textarea',
    '[contenteditable="true"]',
  ]
  for (const selector of candidates) {
    const node = document.querySelector(selector)
    if (node) return node
  }
  return null
}

/** Write text into a React-controlled field so the app state actually updates. */
function fillComposer(text) {
  const node = findComposer()
  if (!node) return false
  node.focus()
  if (node.tagName === 'TEXTAREA' || node.tagName === 'INPUT') {
    const proto = node.tagName === 'TEXTAREA' ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype
    const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set
    if (setter) setter.call(node, text)
    else node.value = text
    node.dispatchEvent(new window.Event('input', { bubbles: true }))
    node.dispatchEvent(new window.Event('change', { bubbles: true }))
    node.setSelectionRange?.(text.length, text.length)
  } else {
    node.textContent = text
    node.dispatchEvent(new window.InputEvent('input', { bubbles: true, data: text }))
  }
  return true
}

const buttonStyle = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: '4px',
  height: '24px',
  padding: '0 8px',
  borderRadius: '6px',
  border: '1px solid transparent',
  background: 'var(--dsw-alias-surface-2, rgba(127,127,127,0.12))',
  color: 'var(--dsw-alias-text-secondary, inherit)',
  fontSize: '12px',
  cursor: 'pointer',
  whiteSpace: 'nowrap',
  userSelect: 'none',
}

const menuStyle = {
  position: 'absolute',
  top: '28px',
  right: '0',
  zIndex: 40,
  minWidth: '220px',
  padding: '4px',
  borderRadius: '8px',
  border: '1px solid var(--dsw-alias-border, rgba(127,127,127,0.25))',
  background: 'var(--dsw-alias-surface-1, Canvas)',
  boxShadow: '0 8px 24px rgba(0,0,0,0.18)',
}

const itemStyle = {
  display: 'block',
  width: '100%',
  padding: '6px 8px',
  borderRadius: '6px',
  border: 'none',
  background: 'transparent',
  color: 'inherit',
  fontSize: '12px',
  textAlign: 'left',
  cursor: 'pointer',
}

function ExportButton() {
  const [open, setOpen] = React.useState(false)
  const [toast, setToast] = React.useState('')
  React.useEffect(() => {
    if (!toast) return undefined
    const timer = setTimeout(() => setToast(''), 2600)
    return () => clearTimeout(timer)
  }, [toast])
  React.useEffect(() => {
    if (!open) return undefined
    const close = (event) => {
      if (event.target instanceof Element && event.target.closest('[data-dsh-export-doc]')) return
      setOpen(false)
    }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [open])

  const stage = (entry) => {
    const ok = fillComposer(entry.command)
    setOpen(false)
    setToast(ok ? `${entry.label}: press Enter to export` : 'Composer not found — type /export docx')
  }

  return React.createElement('span', { 'data-dsh-export-doc': '', style: { position: 'relative', display: 'inline-block' } },
    React.createElement('button', {
      type: 'button',
      title: 'Export this conversation (Word / Markdown / text)',
      style: buttonStyle,
      onClick: () => setOpen((value) => !value),
    }, '⇩ Export'),
    open
      ? React.createElement('div', { style: menuStyle }, COMMANDS.map((entry) =>
        React.createElement('button', {
          key: entry.id,
          type: 'button',
          style: itemStyle,
          title: entry.hint,
          onClick: () => stage(entry),
        }, `${entry.label} — ${entry.command}`)))
      : null,
    toast
      ? React.createElement('span', {
        style: {
          position: 'absolute',
          top: '30px',
          right: '0',
          padding: '4px 8px',
          borderRadius: '6px',
          background: 'var(--dsw-alias-surface-3, rgba(0,0,0,0.75))',
          color: 'var(--dsw-alias-text-inverse, #fff)',
          fontSize: '11px',
          whiteSpace: 'nowrap',
        },
      }, toast)
      : null)
}

module.exports = {
  name: 'export-doc',
  inject: ['slots'],
  internals: { findComposer, fillComposer, COMMANDS },
  apply(ctx) {
    ctx.slots.inject('conversation.session.header.actions', () => ctx.slots.register({
      name: 'conversation.session.header.actions',
      id: 'export-doc',
      order: 20,
      inject: () => ({}),
    }, ExportButton))
  },
}

      return module.exports
    },
  })
})()
