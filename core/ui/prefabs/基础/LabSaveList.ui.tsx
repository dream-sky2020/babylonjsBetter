import { useState, type CSSProperties } from 'react';
import type { UiReactComponentProps } from '../../../ui-document/uiDocument.types';
import { basicUiMetadata } from '../metadata';
import './labSaveList.css';

export type LabSaveListRow = {
  id: string;
  name: string;
  map: string | null;
  version: number;
  createdAt: string;
  runTimeMs: number | null;
  saveCount: number | null;
};

export type LabSaveListModel = {
  rows: LabSaveListRow[];
  directory: string;
  directoryReady: boolean;
  canChooseDirectory: boolean;
  selected: string | null;
  busy: boolean;
  message: string;
};

const empty: LabSaveListModel = {
  rows: [], directory: '', directoryReady: false, canChooseDirectory: false, selected: null, busy: false, message: '',
};
const dateFormat = new Intl.DateTimeFormat('zh-CN', { dateStyle: 'medium', timeStyle: 'short' });

function duration(ms: number | null): string {
  if (ms === null || !Number.isFinite(ms) || ms < 0) return '—';
  const seconds = Math.floor(ms / 1000);
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map(value => String(value).padStart(2, '0')).join(':');
}

const savedTime = (date: string) => Number.isFinite(Date.parse(date)) ? dateFormat.format(new Date(date)) : '—';

export default function LabSaveList({ node, runtime, onAction }: UiReactComponentProps) {
  const binding = node.bindings?.model;
  const data = runtime.resolveBinding(binding?.source ?? '', binding?.fallback ?? '');
  let model = empty;
  if (typeof data === 'string') {
    try {
      const parsed = JSON.parse(data) as LabSaveListModel | null;
      if (parsed && Array.isArray(parsed.rows)) {
        model = { ...empty, ...parsed, rows: parsed.rows.filter(row => row && typeof row.id === 'string' && typeof row.name === 'string') };
      }
    } catch { /* An unbound or malformed editor preview shows the empty state. */ }
  }
  const [name, setName] = useState('');
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const props = node.props;
  const styling = {
    '--save-bg': props.fill,
    '--save-border': props.stroke,
    '--save-text': props.textColor,
    '--save-accent': props.accent,
    fontSize: Number(props.fontSize),
    borderRadius: Number(props.cornerRadius),
    borderWidth: Number(props.strokeWidth),
  } as CSSProperties;
  const disabled = model.busy || !onAction;
  const filesDisabled = disabled || !model.directoryReady;
  const selected = model.rows.find(row => row.id === model.selected);
  const pendingDelete = selected && selected.id === deleteId ? selected : undefined;
  return <section data-ui-part="root" className="lab-save-list" style={styling} aria-label="Lab 存档" aria-busy={model.busy}>
    <header data-ui-part="header" className="lab-save-list-heading">
      <div data-ui-part="location"><h2 data-ui-part="title">{String(props.content || 'Lab 存档')}</h2><p data-ui-part="directory" title={model.directory}>{model.directory}</p></div>
      <div data-ui-part="header-actions" className="lab-save-list-actions">
        {model.canChooseDirectory && <button data-ui-part="choose-directory" type="button" data-lab-slot-action="choose-directory" disabled={disabled || Boolean(pendingDelete)}
          onClick={() => onAction?.('choose-directory')}>选择存档目录</button>}
        <button data-ui-part="close" type="button" data-lab-slot-action="close" disabled={disabled} onClick={() => onAction?.('close')}>关闭</button>
      </div>
    </header>
    <div data-ui-part="records" className="lab-save-list-records" aria-label="存档列表">
      {model.rows.length ? <>
        <div data-ui-part="columns" className="lab-save-list-columns" aria-hidden="true"><span data-ui-part="slot-heading">存档</span><span data-ui-part="duration-heading">运行时间</span><span data-ui-part="time-heading">保存时间</span><span data-ui-part="count-heading">次数</span><span data-ui-part="version-heading">版本</span></div>
        {model.rows.map(row => <button data-ui-part="row" data-ui-key={row.id} type="button" key={row.id} className="lab-save-list-row"
          data-lab-slot-id={row.id} title={row.id} aria-pressed={selected?.id === row.id} disabled={disabled || Boolean(pendingDelete)}
          onClick={() => onAction?.(`select:${row.id}`)}>
          <span data-ui-part="slot"><strong data-ui-part="name">{row.name}</strong>{row.map && <small data-ui-part="map">{row.map}</small>}</span>
          <span data-ui-part="duration">{duration(row.runTimeMs)}</span>
          <span data-ui-part="saved-time">{savedTime(row.createdAt)}</span>
          <span data-ui-part="count">{row.saveCount ?? '—'}</span>
          <span data-ui-part="version">v{row.version}</span>
        </button>)}
      </> : <p data-ui-part="empty" className="lab-save-list-empty">{model.busy ? '正在准备存档列表……' : model.directoryReady
        ? '这个目录还没有当前 Lab 的存档。'
        : model.canChooseDirectory ? '先选择或重新授权一个目录，即可查看和保存存档。' : model.directory}</p>}
    </div>
    {pendingDelete ? <div data-ui-part="confirmation" className="lab-save-list-actions lab-save-list-confirmation" role="group" aria-label="确认删除存档">
      <span data-ui-part="confirmation-text">删除「{pendingDelete.name}」？此操作无法撤销。</span>
      <button data-ui-part="cancel-delete" type="button" data-lab-slot-action="delete-cancel" onClick={() => setDeleteId(null)}>取消</button>
      <button data-ui-part="confirm-delete" type="button" data-lab-slot-action="delete-confirm" disabled={filesDisabled} onClick={() => {
        setDeleteId(null);
        onAction?.(`delete:${pendingDelete.id}`);
      }}>确认删除</button>
    </div> : <form data-ui-part="actions" className="lab-save-list-actions" onSubmit={event => { event.preventDefault(); if (!filesDisabled) onAction?.(`create:${name.trim()}`); }}>
      <input data-ui-part="name-input" aria-label="存档名称" placeholder="存档名称（可选）" maxLength={80} value={name}
        disabled={filesDisabled} onChange={event => setName(event.target.value)} />
      <button data-ui-part="create" type="submit" data-lab-slot-action="create" disabled={filesDisabled}>新建存档</button>
      <button data-ui-part="refresh" type="button" data-lab-slot-action="refresh" disabled={filesDisabled} onClick={() => onAction?.('refresh')}>刷新</button>
      <button data-ui-part="overwrite" type="button" data-lab-slot-action="overwrite" disabled={filesDisabled || !selected} onClick={() => onAction?.('overwrite')}>覆盖所选</button>
      <button data-ui-part="load" type="button" data-lab-slot-action="load" disabled={filesDisabled || !selected} onClick={() => onAction?.('load')}>读取所选</button>
      <button data-ui-part="delete" type="button" data-lab-slot-action="delete" disabled={filesDisabled || !selected}
        onClick={() => { if (selected) setDeleteId(selected.id); }}>删除所选</button>
    </form>}
    <p data-ui-part="status" className="lab-save-list-status" data-lab-slot-status role="status">{model.message}</p>
  </section>;
}

const base = basicUiMetadata('label', true);
// eslint-disable-next-line react-refresh/only-export-components
export const ui = {
  ...base, type: 'lab-save-list', label: 'Lab 存档列表', defaultSize: { width: 860, height: 540 },
  bindableFields: [{ key: 'model', label: '存档菜单数据（JSON）', propertyPath: 'content', valueType: 'string' as const }],
};
