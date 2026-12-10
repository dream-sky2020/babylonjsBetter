import {
  cloneDialogueEditorDocument,
  createDialogueEditorNode,
  dialogueLineId,
  isDialogueDataRenderMode,
  type DialogueDataFieldDisplay,
  type DialogueDataRenderMode,
  type DialogueEditorDocument,
  type DialogueEditorNode,
  type DialogueNodeKind,
} from '@/core/dialogue-map'
import { isDialogueDataFieldDisplay, migrateDialogueDataDisplay } from '@/core/dialogue-map/dialogueDataText'
import { deleteDialogueNodes } from '../dialogue-map-canvas-lab/dialogueGraphEditing'
import { commitDialogueHistory, createDialogueHistory, resolveDialoguePresetKey, type DialogueHistory } from '../dialogue-map-canvas-lab/dialogueHistory'

type Position = DialogueEditorNode['position']
type CardData = { title: string; text: string; position: Position; renderMode: DialogueDataRenderMode; displayTemplate: string; fieldDisplay: DialogueDataFieldDisplay }
type NewCard = Partial<CardData> & { kind?: DialogueNodeKind; eventMode?: 'send' | 'wait' }

let nextSlot = 3

function setCardData(node: DialogueEditorNode, changes: Partial<CardData>) {
  if (changes.position) {
    const { x, y } = changes.position
    if (!Number.isFinite(x) || !Number.isFinite(y)) throw new Error('卡片坐标必须是有限数字。')
    node.position = { x, y }
  }
  if (changes.title !== undefined) node.title = changes.title
  if (changes.renderMode !== undefined) {
    if (node.kind !== 'data' || !isDialogueDataRenderMode(changes.renderMode)) throw new Error('仅文本数据卡支持纯文本、JSON 或 TOML 渲染模式。')
    node.renderMode = changes.renderMode
  }
  if (changes.fieldDisplay !== undefined) {
    if (node.kind !== 'data' || !isDialogueDataFieldDisplay(changes.fieldDisplay)) throw new Error('文本数据卡的字段显示配置无效。')
    node.displayTemplate = migrateDialogueDataDisplay(changes.fieldDisplay)
    node.display.dataLayout = changes.fieldDisplay.layout
  }
  if (changes.displayTemplate !== undefined) {
    if (node.kind !== 'data' || typeof changes.displayTemplate !== 'string') throw new Error('文本数据卡的显示模板必须是字符串。')
    node.displayTemplate = changes.displayTemplate
  }
  if (changes.text !== undefined) {
    if (node.kind === 'data') {
      node.text = changes.text
      return
    }
    if (node.kind !== 'choice') throw new Error('text 用于文本数据卡或选项卡。')
    const lineId = node.lineOrder[0] ?? dialogueLineId(node.id)
    const line = node.lines.get(lineId)
    node.lines.set(lineId, { id: lineId, speaker: line?.speaker ?? '', text: changes.text })
    if (!node.lineOrder.length) node.lineOrder.push(lineId)
  }
}

function createCard(id: string, data: NewCard) {
  const position = { x: 48 + (nextSlot % 3) * 312, y: 48 + Math.floor(nextSlot / 3) * 192 }
  const node = createDialogueEditorNode(id, position, data.kind, data.eventMode)
  node.title = id
  node.display.showSpeakerList = false
  setCardData(node, data)
  nextSlot += 1
  return node
}

let workspace = { history: createDialogueHistory(), selectedKey: '' }
const listeners = new Set<() => void>()

export function getCardWorkspace() {
  return workspace
}

export function selectCardPreset(selectedKey: string) {
  if (selectedKey === workspace.selectedKey) return
  workspace = { ...workspace, selectedKey }
  listeners.forEach(listener => listener())
}

export function subscribeToCards(listener: () => void) {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

export function setCardHistory(update: DialogueHistory | ((current: DialogueHistory) => DialogueHistory)) {
  const next = typeof update === 'function' ? update(workspace.history) : update
  if (next === workspace.history) return
  workspace = { ...workspace, history: next }
  listeners.forEach(listener => listener())
}

function activeDocument() {
  const { history, selectedKey } = workspace
  return history.present[resolveDialoguePresetKey(history.present, selectedKey)]
}

function updateDocument(mutate: (draft: DialogueEditorDocument) => void) {
  const current = activeDocument()
  if (!current) throw new Error('请先打开 Card Console 预设。')
  const draft = cloneDialogueEditorDocument(current)
  mutate(draft)
  setCardHistory(history => commitDialogueHistory(history, { ...history.present, [draft.presetKey]: draft }))
}

function getNode(id: string) {
  const node = activeDocument()?.graph.nodes.get(id)
  if (!node) throw new Error(`找不到卡片：${id}`)
  return node
}

export const cards = {
  add(id: string, data: NewCard = {}) {
    if (!id.trim()) throw new Error('请输入卡片 ID。')
    updateDocument(draft => {
      if (draft.graph.nodes.has(id)) throw new Error(`卡片已存在：${id}`)
      draft.graph.nodes.set(id, createCard(id, data))
    })
  },
  update(id: string, data: Partial<CardData>) {
    updateDocument(draft => {
      const node = draft.graph.nodes.get(id)
      if (!node) throw new Error(`找不到卡片：${id}`)
      setCardData(node, data)
    })
  },
  move(id: string, x: number, y: number) {
    cards.update(id, { position: { x, y } })
  },
  remove(id: string) {
    if (!activeDocument()?.graph.nodes.has(id)) return
    updateDocument(draft => deleteDialogueNodes(draft, [id]))
  },
  get(id: string) {
    return structuredClone(getNode(id))
  },
  list() {
    return [...(activeDocument()?.graph.nodes.values() ?? [])].map(node => ({
      id: node.id, title: node.title, text: node.kind === 'data' ? node.text : node.lines.get(node.lineOrder[0])?.text ?? '', position: { ...node.position },
    }))
  },
}
