import {backgroundStyle,type CanvasBackground} from './CanvasBackground';
import {runtimeView} from '@/core/ui-document/uiRuntimeView';
import { useState, useRef, useEffect } from 'react';
import { UiDocumentView } from '@/core/ui-document/UiDocumentView';
import { resolveUiPresentation, type UiDisplayMode } from '@/core/ui-document/uiDocument.presentation';
import type { UiDocument } from '@/core/ui-document';
import type { UiDefinitionRegistry } from '@/core/ui-document/uiDefinition.registry';
import { WindowPanel } from './Library';
export const sizes = [
  '1280x720',
  '1920x1080',
  '2560x1440',
  '1920x1200',
  '2560x1080',
  '3440x1440',
  '1280x960',
  '490x677',
  '960x720',
  '1600x900',
];
type Data = Record<string, unknown>;
type FrameProps = {
  background:CanvasBackground;
  doc: UiDocument;
  registry: UiDefinitionRegistry;
  mode: UiDisplayMode;
  selected: string;
  select(id: string): void;
};
function Frame({ background,size, doc, registry, mode, selected, select }: FrameProps & { size: string }) {
  const [width, height] = size.split('x').map(Number);
  const ref = useRef<HTMLDivElement>(null),
    [scale, resize] = useState(0.2),
    [warnings, warn] = useState<string[]>([]);
  const projected=runtimeView(doc,doc.previewContext??{},true);
  const p = resolveUiPresentation(projected.document, { width, height }, { displayMode: mode });
  useEffect(() => {
    const el = ref.current!;
    const observer = new ResizeObserver(() => resize(Math.min(el.clientWidth / width, 350 / height)));
    observer.observe(el);
    return () => observer.disconnect();
  }, [width, height]);
  useEffect(() => {
    const el = ref.current!;
    function check() {
      const area = el.querySelector('.compare-frame')!.getBoundingClientRect(),
        issues: string[] = [];
      el.querySelectorAll<HTMLElement>('[data-ui-node]').forEach((n) => {
        const r = n.getBoundingClientRect(),
          id = n.dataset.uiNode!;
        n.style.outline = (projected.items.get(id)?.sourceId??id) === selected ? 2 / scale + 'px solid #ffcc62' : '';
        const clip = n.parentElement?.closest('[data-ui-viewport]')?.getBoundingClientRect() ?? area;
        const visual = n.firstElementChild as HTMLElement | null;
        if (
          (visual && (visual.scrollWidth > visual.clientWidth + 1 || visual.scrollHeight > visual.clientHeight + 1)) ||
          r.left < clip.left - 1 ||
          r.top < clip.top - 1 ||
          r.right > clip.right + 1 ||
          r.bottom > clip.bottom + 1 ||
          r.left < area.left - 1 ||
          r.top < area.top - 1 ||
          r.right > area.right + 1 ||
          r.bottom > area.bottom + 1
        )
          issues.push(projected.document.nodes[id]?.name);
      });
      warn(issues);
    }
    check();
  }, [size, doc, scale, selected, mode]);
  return (
    <section ref={ref}>
      <strong>
        {width} × {height}
      </strong>
      <div
        className="compare-frame"
        style={{ ...backgroundStyle(background,scale),width: width * scale, height: height * scale }}
        onPointerDownCapture={(e) => {
          const id = (e.target as Element).closest<HTMLElement>('[data-ui-node]')?.dataset.uiNode;
          if (id) select(projected.items.get(id)?.sourceId??id);
        }}
        onClickCapture={(e) => {
          e.stopPropagation();
          e.preventDefault();
        }}
      >
        <UiDocumentView
          document={p.document}
          registry={registry}
          mode="preview"
          pixelRatio={p.pixelRatio}
          style={{
            ...(background.mode==='default'?{}:{background:'transparent'}),
            position: 'absolute',
            left: p.left * scale,
            top: p.top * scale,
            transformOrigin: 'top left',
            transform: 'scale(' + scale * p.scale + ')',
          }}
        />
      </div>
      <small title={warnings.join('、')}>
        {warnings.length ? '越界或裁剪 ' + warnings.length + ' · ' + warnings.slice(0, 3).join('、') : '未发现视口越界'}
      </small>
    </section>
  );
}
const examples: Record<string, unknown> = {
  极长文本: '超长角色名称与物品描述'.repeat(8),
  短文本: '剑',
  空字符串: '',
  多语言: '中文 테스트 こんにちは Français العربية',
  零值: 0,
  大数值: 999999999,
  空列表: [],
  大量列表: Array.from({ length: 80 }, (_, i) => ({id:'test-'+i,name:'测试项 '+(i+1),count:i+1,enabled:true})),
  缺图: '',
};
export function Compare({
  background,
  doc,
  registry,
  close,
  mode,
  selected,
  select,
  context,
  overrides,
  apply,
}: FrameProps & { close(): void; context?: Data; overrides: Data; apply(data: Data): void }) {
  const [views, set] = useState(['1920x1080', '2560x1080', '1280x960']),
    [w, width] = useState(1440),
    [h, height] = useState(900);
  const [fit, match] = useState(mode),
    [error, fail] = useState(''),
    [draft, edit] = useState(JSON.stringify(overrides, null, 2));
  const [data, update] = useState(overrides);
  const merged = { ...doc.previewContext, ...context, ...data };
  const sources = [
    ...new Set([
      ...Object.values(doc.nodes).flatMap((n) => Object.values(n.bindings ?? {}).map((b) => b.source)),
      ...Object.values(doc.nodes).map(n=>String(n.props.listSource??'')),
      ...Object.keys(merged),
    ]),
  ].filter(k=>k&&!k.startsWith('$'));
  const [path, pick] = useState(sources[0] ?? '');
  const [sample, setSample] = useState('');
  const preview = structuredClone(doc);
  preview.previewContext = merged;
  if (sample)
    for (const n of Object.values(preview.nodes)) {
      const value = examples[sample];
      if (sample === '缺图' && (n.type === 'image' || n.props.src)) {
        n.props.src = '';
        delete n.bindings?.src;
      } else if (typeof value === 'string' && sample !== '缺图' && ['label', 'button'].includes(n.type)) {
        n.props.content = value;
        delete n.bindings?.content;
        delete n.bindings?.text;
      } else if (typeof value === 'number' && 'value' in n.props) {
        n.props.value = value;
        delete n.bindings?.value;
      }
    }
  const commit = (s: string) => {
    edit(s);
    try {
      const v = JSON.parse(s);
      if (!v || typeof v !== 'object' || Array.isArray(v)) throw Error('请输入对象');
      update(v);
      fail('');
    } catch (e) {
      fail(String(e));
    }
  };
  return (
    <WindowPanel title="多分辨率 · 模拟数据" close={close}>
      <div className="tools-bar">
        {[...new Set([...sizes, ...views])].map((v) => (
          <button
            key={v}
            aria-pressed={views.includes(v)}
            onClick={() => set(views.includes(v) ? views.filter((i) => i !== v) : [...views, v])}
          >
            {v === 'custom' ? '动态尺寸' : v}
          </button>
        ))}
      </div>
      <div className="tools-bar">
        <select value={fit} onChange={(e) => match(e.target.value as UiDisplayMode)}>
          <option value="viewport">随视口布局</option>
          <option value="fit">整体适应</option>
        </select>
        <input type="number" aria-label="预览宽" value={w} onChange={(e) => width(+e.target.value)} />×
        <input type="number" aria-label="预览高" value={h} onChange={(e) => height(+e.target.value)} />
        <input
          type="range"
          min="320"
          max="3840"
          aria-label="连续调整预览宽度"
          value={w}
          onChange={(e) => {
            width(+e.target.value);
            set((v) => (v.includes('custom') ? v : [...v, 'custom']));
          }}
        />
        <input
          type="range"
          min="180"
          max="2160"
          aria-label="连续调整预览高度"
          value={h}
          onChange={(e) => {
            height(+e.target.value);
            set((v) => (v.includes('custom') ? v : [...v, 'custom']));
          }}
        />
        <button
          disabled={w < 100 || h < 100 || w > 8192 || h > 8192}
          onClick={() => set([...new Set([...views, w + 'x' + h])])}
        >
          添加尺寸
        </button>
        <select value={sample} onChange={(e) => setSample(e.target.value)}>
          <option value="">原始内容</option>
          {Object.keys(examples)
            .filter((k) => !Array.isArray(examples[k]))
            .map((k) => (
              <option key={k}>{k}</option>
            ))}
        </select>
        <span>同步选择 · {doc.nodes[selected]?.name ?? '点击预览节点'}</span>
      </div>
      <details>
        <summary>模拟数据 · 绑定覆盖（仅本次会话）</summary>
        <div className="tools-bar">
          <select aria-label="绑定源" value={path} onChange={(e) => pick(e.target.value)}>
            {sources.map((k) => (
              <option key={k}>{k}</option>
            ))}
          </select>
          <select
            value=""
            disabled={!path}
            onChange={(e) => commit(JSON.stringify({ ...data, [path]: examples[e.target.value] }, null, 2))}
          >
            <option value="" disabled>
              填入测试值…
            </option>
            {Object.keys(examples).map((k) => (
              <option key={k}>{k}</option>
            ))}
          </select>
          <button
            disabled={!!error}
            onClick={() => {
              apply(data);
              close();
            }}
          >
            应用到主预览
          </button>
          <button
            onClick={() => {
              commit('{}');
              apply({});
              setSample('');
            }}
          >
            清空模拟
          </button>
        </div>
        <small>当前值 · {JSON.stringify(merged[path])?.slice(0, 180)}　可直接输入绑定路径与值</small>
        <textarea
          aria-label="模拟数据 JSON"
          style={{ width: '100%' }}
          rows={4}
          value={draft}
          onChange={(e) => commit(e.target.value)}
        />
        {error && <p role="alert">{error}</p>}
      </details>
      <div className="compare-grid">
        {views.map((size) => (
          <Frame
            key={size}
            size={size === 'custom' ? Math.min(8192, Math.max(100, w)) + 'x' + Math.min(8192, Math.max(100, h)) : size}
            {...{ background,registry, selected, select }}
            doc={preview}
            mode={fit}
          />
        ))}
      </div>
    </WindowPanel>
  );
}
