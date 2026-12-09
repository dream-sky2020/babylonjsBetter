import { useId, useState } from 'react'
import { appendDataPointer, dataPointerLabel, isDialogueDataFieldDisplay, parseDialogueDataJson, readDataPointer } from '@/core/dialogue-map/dialogueDataText'
import type { DialogueDataField, DialogueDataFieldDisplay } from '@/core/dialogue-map/dialogueMap.types'

type FieldChoice = { path: string; format: 'value' | 'list' }

function leafPaths(value: unknown, path = ''): string[] {
  return value !== null && typeof value === 'object'
    ? Object.entries(value).flatMap(([key, item]) => leafPaths(item, appendDataPointer(path, key)))
    : value === undefined ? [] : [path]
}

function FieldTree({ value, path, fields, onToggle }: {
  value: unknown
  path: string
  fields: DialogueDataField[]
  onToggle(choice: FieldChoice, checked: boolean): void
}) {
  const name = dataPointerLabel(path)
  const isContainer = value !== null && typeof value === 'object'
  const isList = Array.isArray(value)
  const checked = fields.some(field => field.path === path)
  const checkbox = (format: FieldChoice['format'], label: string) => (
    <label className="checkbox-field">
      <input type="checkbox" checked={checked} aria-label={`${label} ${path || '/'}`}
        onChange={event => onToggle({ path, format }, event.currentTarget.checked)} />
      {label}
    </label>
  )

  if (!isContainer) return checkbox('value', name)
  return (
    <details className="data-fields__branch" open={path === '' ? true : undefined}>
      <summary>{name}{isList ? ` [${value.length}]` : ''}</summary>
      <div>
        {isList && checkbox('list', '显示为列表')}
        {Object.entries(value).map(([key, item]) => {
          const childPath = appendDataPointer(path, key)
          return <FieldTree key={childPath} value={item} path={childPath} fields={fields} onToggle={onToggle} />
        })}
      </div>
    </details>
  )
}

type DataFieldsEditorProps = {
  value: unknown
  display: DialogueDataFieldDisplay
  onChange(display: DialogueDataFieldDisplay): void
}

export function DialogueDataFieldsEditor({ value, display = { mode: 'all', fields: [] }, onChange }:
  Omit<DataFieldsEditorProps, 'display'> & { display?: DialogueDataFieldDisplay }) {
  const committed = JSON.stringify(display, null, 2)
  const [draft, setDraft] = useState<{ committed: string; text: string; error?: string }>()
  const [treeOpen, setTreeOpen] = useState(false)
  const errorId = useId()
  const activeDraft = draft?.committed === committed ? draft : undefined

  function editText(text: string) {
    const parsed = parseDialogueDataJson(text)
    if (!isDialogueDataFieldDisplay(parsed.value)) {
      setDraft({
        committed, text,
        error: parsed.error ?? '显示配置需要有效的 mode、fields、字段路径和格式。',
      })
      return
    }
    const next = JSON.stringify(parsed.value, null, 2)
    setDraft({ committed: next, text })
    if (next !== committed) onChange(parsed.value)
  }

  return <div className="data-fields">
    <label className="field"><span>显示配置</span>
      <textarea className="data-fields__json" value={activeDraft?.text ?? committed}
        spellCheck={false} aria-invalid={Boolean(activeDraft?.error)}
        aria-describedby={activeDraft?.error ? errorId : undefined}
        onChange={event => editText(event.currentTarget.value)} />
    </label>
    {activeDraft?.error && <div id={errorId} className="diagnostic--warning" role="status">
      {activeDraft.error} 卡片继续使用上一次有效的配置。
    </div>}
    <details className="data-fields__branch" onToggle={event => setTreeOpen(event.currentTarget.open)}>
      <summary>使用字段树</summary>
      {treeOpen && <DataFieldsTreeEditor value={value} display={display} onChange={onChange} />}
    </details>
  </div>
}

function DataFieldsTreeEditor({ value, display, onChange }: DataFieldsEditorProps) {
  const { fields, mode } = display
  const setFields = (next: DialogueDataField[]) => onChange({ mode, fields: next })
  const replace = (index: number, field: DialogueDataField) => setFields(fields.map((entry, i) => i === index ? field : entry))
  const reorder = (index: number, offset: number) => {
    const next = [...fields]
    const [field] = next.splice(index, 1)
    next.splice(index + offset, 0, field)
    setFields(next)
  }
  const toggle = (choice: FieldChoice, checked: boolean) =>
    setFields(checked ? [...fields, choice.format === 'list'
      ? { ...choice, format: 'list', itemPaths: [] }
      : { ...choice, format: 'value' }] : fields.filter(field => field.path !== choice.path))

  const pathOptions = mode === 'selected' ? leafPaths(value) : []
  return (
    <div className="data-fields">
      <label className="field"><span>字段显示</span>
        <select value={mode} onChange={event => onChange({ fields, mode: event.currentTarget.value === 'selected' ? 'selected' : 'all' })}>
          <option value="all">显示全部字段</option>
          <option value="selected">仅显示勾选字段</option>
        </select>
      </label>
      {mode === 'selected' && <>
        {value !== undefined && <FieldTree value={value} path="" fields={fields} onToggle={toggle} />}
        {fields.length === 0 && <p>勾选字段后会显示在卡片上。</p>}
        {fields.map((field, index) => {
          const fieldValue = readDataPointer(value, field.path)
          const maxMissing = field.format === 'ratio' && field.maxPath !== undefined && readDataPointer(value, field.maxPath) === undefined
          const itemPaths = field.format === 'list' && Array.isArray(fieldValue)
            ? [...new Set([...field.itemPaths, ...fieldValue.flatMap(item => leafPaths(item))])]
            : field.format === 'list' ? field.itemPaths : []
          const path = field.path || '（根）'
          return <div className="data-fields__entry" key={field.path}>
            <div className="data-fields__entry-heading"><code>{path}</code>
              <button type="button" aria-label={`上移 ${path}`} disabled={index === 0} onClick={() => reorder(index, -1)}>↑</button>
              <button type="button" aria-label={`下移 ${path}`} disabled={index === fields.length - 1} onClick={() => reorder(index, 1)}>↓</button>
              <button type="button" aria-label={`移除 ${path}`} onClick={() => setFields(fields.filter((_, i) => index !== i))}>移除</button>
            </div>
            {fieldValue === undefined && <div className="diagnostic--warning">路径未找到</div>}
            <label className="field"><span>显示标签</span>
              <input value={field.label ?? ''} placeholder={dataPointerLabel(field.path)} onChange={event => replace(index, { ...field, label: event.currentTarget.value })} />
            </label>
            {field.format === 'list' ? <>
              <span>每项显示</span>
              {itemPaths.map(itemPath => <label className="checkbox-field" key={itemPath}>
                <input type="checkbox" checked={field.itemPaths.includes(itemPath)}
                  onChange={event => replace(index, { ...field, itemPaths: event.currentTarget.checked
                    ? [...field.itemPaths, itemPath] : field.itemPaths.filter(path => path !== itemPath) })} />
                {itemPath || '项目值'}
              </label>)}
              {itemPaths.length === 0 && <p>数组有数据后可选择每项的字段。</p>}
            </> : <>
              <label className="field"><span>显示方式</span>
                <select value={field.format} onChange={event => replace(index, {
                  path: field.path, label: field.label, format: event.currentTarget.value === 'ratio' ? 'ratio' : 'value',
                })}>
                  <option value="value">原值</option>
                  <option value="ratio">当前值 / 上限</option>
                </select>
              </label>
              {field.format === 'ratio' && <label className="field"><span>上限字段</span>
                <select value={field.maxPath ?? '-'} onChange={event => replace(index, { ...field, maxPath: event.currentTarget.value === '-' ? undefined : event.currentTarget.value })}>
                  <option value="-">选择字段</option>
                  {maxMissing && <option value={field.maxPath}>{field.maxPath}（路径未找到）</option>}
                  {pathOptions.map(path => <option key={path} value={path}>{path || '根数据'}</option>)}
                </select>
              </label>}
            </>}
          </div>
        })}
      </>}
    </div>
  )
}
