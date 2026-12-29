import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
} from 'react';
import {
  defaultUiPreviewWorkspace,
  normalizeUiPreviewWorkspace,
  uiPreviewWorkspaceKey,
  type UiPreviewWorkspace,
} from './uiPreviewWorkspace';
import './ui-preview-workbench.css';
import { useScriptWorkspace, type ScriptOptions } from './ScriptPanel';

const inspectorTabs = { node: '节点属性', document: '文档设置', view: '视图设置' } as const;

export type UiPreviewIssue = { nodeId: string; message: string };

export function UiPreviewWorkbench({
  scripts,
  selectRoot,
  workspace,
  onWorkspaceChange,
  documentBar,
  objects,
  inspector,
  inspectorKey,
  documentSettings,
  viewSettings,
  previewStatus,
  status,
  issues,
  onIssueSelect,
  children,
}: {
  scripts: ScriptOptions;
  selectRoot: () => void;
  workspace: UiPreviewWorkspace;
  onWorkspaceChange: Dispatch<SetStateAction<UiPreviewWorkspace>>;
  documentBar: ReactNode;
  objects: ReactNode;
  inspector: ReactNode;
  inspectorKey: string;
  documentSettings: ReactNode;
  viewSettings: ReactNode;
  previewStatus?: ReactNode;
  status: ReactNode;
  issues: UiPreviewIssue[];
  onIssueSelect(issue: UiPreviewIssue): void;
  children: (transport: ReactNode) => ReactNode;
}) {
  const [tab, setTab] = useState<keyof typeof inspectorTabs>('node');
  const activeTab = tab;
  const showNode = () => {
    setTab('node');
    onWorkspaceChange((w) => ({
      ...w,
      rightOpen: true,
      ...(window.innerWidth < 1050 ? { leftOpen: false } : {}),
    }));
  };
  const { transport, inspect, dock, tools } = useScriptWorkspace(scripts, issues, (issue) => {
    if (issue.nodeId) {
      showNode();
      onIssueSelect(issue);
    }
  });
  useEffect(() => {
    if (scripts.selected || scripts.running) setTab('node');
  }, [inspectorKey, scripts.running, scripts.selected?.id]);
  const inspectorHost = useRef<HTMLDivElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const drag = useRef<{ side: 'left' | 'right'; x: number; width: number } | null>(null);
  useEffect(() => {
    try {
      localStorage.setItem(uiPreviewWorkspaceKey, JSON.stringify(workspace));
    } catch {
      /* Keep session preferences when storage is unavailable. */
    }
  }, [workspace]);
  useEffect(() => {
    if (inspectorHost.current) inspectorHost.current.scrollTop = 0;
  }, [inspectorKey, activeTab]);
  const toggle = (side: 'left' | 'right') =>
    onWorkspaceChange((current) => ({
      ...current,
      [`${side}Open`]: !current[`${side}Open`],
      ...(window.innerWidth < 1050 ? { [side === 'left' ? 'rightOpen' : 'leftOpen']: false } : {}),
    }));
  const setWidth = (side: 'left' | 'right', width: number) =>
    onWorkspaceChange((current) => normalizeUiPreviewWorkspace({ ...current, [side]: width }, window.innerWidth));
  const splitter = (side: 'left' | 'right') => (
    <div
      className={`ui-workbench-splitter ${side}`}
      role="separator"
      aria-label={side === 'left' ? '调整对象面板宽度' : '调整属性面板宽度'}
      aria-orientation="vertical"
      aria-valuemin={220}
      aria-valuemax={side === 'left' ? 480 : 560}
      aria-valuenow={workspace[side]}
      tabIndex={0}
      onDoubleClick={() => setWidth(side, side === 'left' ? 280 : 340)}
      onKeyDown={(event) => {
        if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
          event.preventDefault();
          setWidth(side, workspace[side] + (event.key === 'ArrowRight' ? 16 : -16) * (side === 'left' ? 1 : -1));
        }
      }}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        drag.current = { side, x: event.clientX, width: workspace[side] };
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerMove={(event) => {
        if (!drag.current || !event.currentTarget.hasPointerCapture(event.pointerId)) return;
        const delta = (event.clientX - drag.current.x) * (side === 'left' ? 1 : -1);
        const available =
          (root.current?.clientWidth ?? window.innerWidth) - workspace[side === 'left' ? 'right' : 'left'] - 380;
        setWidth(side, Math.min(Math.max(220, available), drag.current.width + delta));
      }}
      onPointerUp={(event) => {
        drag.current = null;
        if (event.currentTarget.hasPointerCapture(event.pointerId))
          event.currentTarget.releasePointerCapture(event.pointerId);
      }}
      onPointerCancel={() => {
        drag.current = null;
      }}
    />
  );
  return (
    <div
      ref={root}
      className="preview-lab ui-workbench"
      data-left-open={workspace.leftOpen}
      data-right-open={workspace.rightOpen}
      style={
        { '--ui-left-width': `${workspace.left}px`, '--ui-right-width': `${workspace.right}px` } as CSSProperties
      }
    >
      <header className="ui-workbench-header">
        <h1>React UI Layout Lab</h1>
        <div className="ui-document-switch">{documentBar}</div>
        <nav aria-label="工作台面板">
          <button aria-pressed={workspace.leftOpen} onClick={() => toggle('left')}>
            对象层级
          </button>
          <button aria-pressed={workspace.rightOpen} onClick={() => toggle('right')}>
            属性
          </button>
          <button onClick={() => onWorkspaceChange(defaultUiPreviewWorkspace(window.innerWidth))}>恢复布局</button>
        </nav>
      </header>
      <div className="ui-workbench-body">
        <aside className="preview-sidebar" aria-label="对象与组件浏览">
          <nav className="ui-browser-tabs" aria-label="浏览分类">
            <strong>对象层级</strong>
            <button aria-label="收起对象面板" onClick={() => toggle('left')}>
              ‹
            </button>
          </nav>
          <div className="ui-browser-page">
            <button
              className="preset-root"
              aria-pressed={!scripts.selected}
              onClick={() => {
                selectRoot();
                showNode();
              }}
            >
              <b>◇</b>
              <span>{scripts.doc.name}</span>
              <small>预设</small>
            </button>
            {objects}
          </div>
        </aside>
        {splitter('left')}
        {children(transport)}
        {splitter('right')}
        <div ref={inspectorHost} className="ui-inspector-host" aria-label="属性与设置">
          <nav className="ui-inspector-tabs" aria-label="属性分类">
            {(Object.keys(inspectorTabs) as (keyof typeof inspectorTabs)[]).map((key) => (
              <button type="button" key={key} aria-pressed={activeTab === key} onClick={() => setTab(key)}>
                {inspectorTabs[key]}
              </button>
            ))}
          </nav>
          {activeTab === 'node' ? (
            <>
              {inspector && !scripts.multi && (
                <button
                  className="script-anchor"
                  onClick={() =>
                    inspectorHost.current?.querySelector('.script-inspector')?.scrollIntoView({ block: 'start' })
                  }
                >
                  脚本与组件逻辑 ↓
                </button>
              )}
              {inspector}
              {!scripts.multi && inspect(false)}
            </>
          ) : (
            <div id={`ui-workbench-${activeTab}-settings`} className="ui-settings-panel" key={activeTab}>
              {activeTab === 'document' ? (
                <>
                  {documentSettings}
                  {inspect(true)}
                </>
              ) : (
                viewSettings
              )}
            </div>
          )}
        </div>
        {(workspace.leftOpen || workspace.rightOpen) && (
          <button
            className="ui-panel-backdrop"
            aria-label="关闭侧栏"
            onClick={() => onWorkspaceChange((current) => ({ ...current, leftOpen: false, rightOpen: false }))}
          />
        )}
      </div>
      {previewStatus && <div className="ui-preview-session">{previewStatus}</div>}
      {dock}
      <footer className="ui-workbench-status">
        {tools}
        <span role="status">{status}</span>
      </footer>
    </div>
  );
}
