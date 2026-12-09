import { createTerminal } from './terminalIO'
import { createUiContainer } from './uiContainer'

const form = document.querySelector('form')!
const input = document.querySelector<HTMLInputElement>('#command')!
const output = document.querySelector<HTMLDivElement>('#output')!
const button = form.querySelector('button')!
const sidebar = document.querySelector<HTMLElement>('#terminal')!
const toggle = document.querySelector<HTMLButtonElement>('#toggle-terminal')!
const components = createUiContainer(
  document.querySelector<HTMLElement>('#ui-container')!,
  document.querySelector<HTMLElement>('#empty-preview')!,
)

toggle.addEventListener('click', () => {
  sidebar.hidden = !sidebar.hidden
  toggle.setAttribute('aria-expanded', String(!sidebar.hidden))
  toggle.textContent = sidebar.hidden ? '展开命令栏' : '收起命令栏'
  if (!sidebar.hidden) input.focus()
})

const terminal = createTerminal({
  write(text, kind) {
    const line = document.createElement('div')
    line.dataset.kind = kind
    line.textContent = text
    output.append(line)
    output.scrollTop = output.scrollHeight
  },
  clear() {
    output.replaceChildren()
  },
}, components)
output.textContent = '输入 help 查看命令。使用 ↑ 和 ↓ 浏览命令历史。'

const history: string[] = []
let historyIndex = 0
let draft = ''

form.addEventListener('submit', async event => {
  event.preventDefault()
  const line = input.value
  if (button.disabled || !line.trim()) return

  history.push(line)
  historyIndex = history.length
  draft = ''
  input.value = ''
  button.disabled = true
  input.focus()
  try {
    await terminal.submit(line)
  } finally {
    button.disabled = false
  }
})

input.addEventListener('keydown', event => {
  if (event.isComposing || !history.length) return
  if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return
  event.preventDefault()
  if (event.key === 'ArrowUp' && historyIndex === history.length) draft = input.value
  const offset = event.key === 'ArrowUp' ? -1 : 1
  historyIndex = Math.max(0, Math.min(history.length, historyIndex + offset))
  input.value = history[historyIndex] ?? draft
})
