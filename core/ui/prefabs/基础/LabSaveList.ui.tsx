import { type CSSProperties } from 'react';
import type { UiReactComponentProps } from '../../../ui-document/uiDocument.types';
import { basicUiMetadata } from '../metadata';
import './labSaveList.css';

import {savePresentation} from '../../../../config/uiPreviewPresets/scripts/save/save.logic.ts'
export type {LabSaveListModel,LabSaveListRow} from '../../../../config/uiPreviewPresets/scripts/save/save.logic.ts'
export default function LabSaveList({ node, runtime, onAction }: UiReactComponentProps) {
  const {model,name,disabled,filesDisabled,selectionDisabled,requiresSelectionDisabled,pendingDelete,emptyText}=savePresentation({node,runtime},!!onAction)
  const props=node.props;
  const styling = {
    '--save-bg': props.fill,
    '--save-border': props.stroke,
    '--save-text': props.textColor,
    '--save-accent': props.accent,
    fontSize: Number(props.fontSize),
    borderRadius: Number(props.cornerRadius),
    borderWidth: Number(props.strokeWidth),
  } as CSSProperties;
  return <section data-ui-part="root" className="lab-save-list" style={styling} aria-label="Lab 存档" aria-busy={model.busy}>
    <header data-ui-part="header" className="lab-save-list-heading">
      <div data-ui-part="location"><h2 data-ui-part="title">{String(props.content || 'Lab 存档')}</h2><p data-ui-part="directory" title={model.directory}>{model.directory}</p></div>
      <div data-ui-part="header-actions" className="lab-save-list-actions">
        {model.canChooseDirectory && <button data-ui-part="choose-directory" type="button" data-lab-slot-action="choose-directory" disabled={selectionDisabled}
          onClick={() => onAction?.('choose-directory')}>选择存档目录</button>}
        <button data-ui-part="close" type="button" data-lab-slot-action="close" disabled={disabled} onClick={() => onAction?.('close')}>关闭</button>
      </div>
    </header>
    <div data-ui-part="records" className="lab-save-list-records" aria-label="存档列表">
      {model.rows.length ? <>
        <div data-ui-part="columns" className="lab-save-list-columns" aria-hidden="true"><span data-ui-part="slot-heading">存档</span><span data-ui-part="duration-heading">运行时间</span><span data-ui-part="time-heading">保存时间</span><span data-ui-part="count-heading">次数</span><span data-ui-part="version-heading">版本</span></div>
        {model.rows.map(row => <button data-ui-part="row" data-ui-key={row.id} type="button" key={row.id} className="lab-save-list-row"
          data-lab-slot-id={row.id} title={row.id} aria-pressed={row.selected} disabled={selectionDisabled}
          onClick={() => onAction?.(row.action)}>
          <span data-ui-part="slot"><strong data-ui-part="name">{row.name}</strong>{row.map && <small data-ui-part="map">{row.map}</small>}</span>
          <span data-ui-part="duration">{row.duration}</span>
          <span data-ui-part="saved-time">{row.savedTime}</span>
          <span data-ui-part="count">{row.count}</span>
          <span data-ui-part="version">v{row.version}</span>
        </button>)}
      </> : <p data-ui-part="empty" className="lab-save-list-empty">{emptyText}</p>}
    </div>
    {pendingDelete ? <div data-ui-part="confirmation" className="lab-save-list-actions lab-save-list-confirmation" role="group" aria-label="确认删除存档">
      <span data-ui-part="confirmation-text">删除「{pendingDelete.name}」？此操作无法撤销。</span>
      <button data-ui-part="cancel-delete" type="button" data-lab-slot-action="delete-cancel" onClick={() => onAction?.('save.cancelDelete')}>取消</button>
      <button data-ui-part="confirm-delete" type="button" data-lab-slot-action="delete-confirm" disabled={filesDisabled} onClick={() => onAction?.('save.confirmDelete')}>确认删除</button>
    </div> : <form data-ui-part="actions" className="lab-save-list-actions" onSubmit={event => { event.preventDefault(); onAction?.('save.create'); }}>
      <input data-ui-part="name-input" aria-label="存档名称" placeholder="存档名称（可选）" maxLength={80} value={name}
        disabled={filesDisabled} onChange={event => onAction?.('save.input',event.target.value)} />
      <button data-ui-part="create" type="submit" data-lab-slot-action="create" disabled={filesDisabled}>新建存档</button>
      <button data-ui-part="refresh" type="button" data-lab-slot-action="refresh" disabled={filesDisabled} onClick={() => onAction?.('refresh')}>刷新</button>
      <button data-ui-part="overwrite" type="button" data-lab-slot-action="overwrite" disabled={requiresSelectionDisabled} onClick={() => onAction?.('overwrite')}>覆盖所选</button>
      <button data-ui-part="load" type="button" data-lab-slot-action="load" disabled={requiresSelectionDisabled} onClick={() => onAction?.('load')}>读取所选</button>
      <button data-ui-part="delete" type="button" data-lab-slot-action="delete" disabled={requiresSelectionDisabled}
        onClick={() => onAction?.('save.beginDelete')}>删除所选</button>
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
