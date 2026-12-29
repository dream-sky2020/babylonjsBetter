import {itemAction,type UiItemScope} from './uiRuntimeView';
import { UiButton } from './UiControls';
import { useUiNavigation } from './uiNavigation';
import { isFlow, planFlow } from './uiAutoLayout';
import { visualTransform } from './uiVisualTransform';
import { UiLabel, UiPanel, panelRadius } from './UiVisuals';
import { nodeCssRules } from './uiNodeCss.ts';
import React, { type ComponentType, type CSSProperties } from 'react';
import type { UiDefinitionRegistry } from './uiDefinition.registry.ts';
import { resolveUiNodeLayout } from './uiDocument.layout.ts';
import { snapUiPixel } from './uiDocument.presentation.ts';
import type { UiDocument, UiRenderRuntime, UiReactComponentProps } from './uiDocument.types.ts';

export type { UiReactComponentProps } from './uiDocument.types.ts';
export type UiReactComponents = Record<string, ComponentType<UiReactComponentProps>>;

/** The same React tree renders in edit, preview, and game hosts. Never falls back to bitmap drawing. */
export const UiDocumentView = ({ itemScopes,hiddenVisuals, document, registry, components = uiBasicReactComponents, onAction, style, runtimeContext, passthrough = false, mode = 'runtime', pixelRatio }: {
  itemScopes?:ReadonlyMap<string,UiItemScope>;
  hiddenVisuals?:ReadonlySet<string>;
  document: UiDocument;
  registry: UiDefinitionRegistry;
  components?: UiReactComponents;
  onAction?: (action: string, value?: string, item?:UiItemScope) => void;
  style?: CSSProperties;
  runtimeContext?: Record<string, unknown>;
  passthrough?: boolean;
  mode?: UiRenderRuntime['mode'];
  pixelRatio?: number;
}) => {
  const root = React.useRef<HTMLDivElement>(null);
  useUiNavigation(root, document, mode);
  const scope = React.useId();
  const [, requestRender] = React.useReducer(value => value + 1, 0);
  const runtime: UiRenderRuntime = {
    scope, mode, canvasSize: document.canvas, pixelRatio, assets: { getImage: () => undefined }, requestRender,
    resolveBinding: (path, fallback) => path ? (runtimeContext ?? document.previewContext)?.[path] ?? fallback : fallback,
  };
  const skinScope = React.useMemo(() => Array.from(scope, ch => ch.codePointAt(0)!.toString(36)).join('-'), [scope]);
  const skins = new Map<string,string>();
  const rules: string[] = [];
  const ordered = (ids: string[]) => [...ids].sort((a, b) => document.nodes[a].layout.zIndex - document.nodes[b].layout.zIndex);
  const renderNode = (id: string, parentX = 0, parentY = 0): React.ReactNode => {
    const resolved = resolveUiNodeLayout(document, id); if (!resolved?.visible) return null;
    const node = pixelRatio === undefined ? resolved : { ...resolved, layout: {
      ...resolved.layout,
      x: snapUiPixel(resolved.layout.x, pixelRatio), y: snapUiPixel(resolved.layout.y, pixelRatio),
      width: snapUiPixel(resolved.layout.width, pixelRatio), height: snapUiPixel(resolved.layout.height, pixelRatio),
    } };
    const source = document.nodes[id]; const { x, y, width, height, zIndex } = node.layout;
    const definition = registry.get(node.type);
    const componentNode = definition ? { ...node, props: definition.normalizeProps(node.props) } : node;
    const item=itemScopes?.get(id);
    const dispatch:UiReactComponentProps['onAction']=item?(action,value)=>onAction?.(itemAction(action,item),value,item):onAction;
    const Component = definition?.component ?? components[node.type];
    const { transform, transformOrigin } = visualTransform(source);
    const isControl = definition?.fields.some(field => field.path === 'interactable');
    const container = node.type === 'group' || node.type === 'panel';
    const viewport = container && !(mode === 'edit' && source.props.editOverflow)
      ? String(source.props.viewport ?? (source.props.clipChildren ? 'clip' : 'visible')) : 'visible';
    const scroll = mode !== 'edit' && viewport.startsWith('scroll');
    const extent = scroll && isFlow(source) ? planFlow(document,source,node.layout).extent : undefined;
    let skin: string | undefined;
    if (source.cssText) {
      const key = node.type + '\0' + source.cssText;
      skin = skins.get(key);
      if (!skin) {
        // React's scope distinguishes simultaneous previews of the same preset.
        skin = skinScope + '_' + skins.size;
        skins.set(key,skin);
        rules.push(nodeCssRules(source.cssText,skin,node.type));
      }
    }
    const children = ordered(source.childIds).map(childId => renderNode(childId,x,y));
    return <div key={id} data-ui-node={id} data-dialogue-layout-box={node.type==='dialogue-box'?'':undefined} style={{ position: 'absolute', left: x - parentX, top: y - parentY, width, height, zIndex, transform, transformOrigin, opacity: source.opacity, isolation: 'isolate', pointerEvents: 'none' }}>
      <div data-ui-visual={id} data-ui-skin={skin} style={{ display:hiddenVisuals?.has(id)?"none":undefined, position: 'absolute', inset: 0, pointerEvents: (node.type === 'group' && !(mode === 'edit' && (isFlow(source) || viewport !== 'visible'))) || (passthrough && !isControl && node.type !== 'button') || (source.props.clickThrough && mode !== 'edit') ? 'none' : 'auto' }}>
        {Component ? <Component key={document.presetKey + (isControl ? mode : '')} node={componentNode} runtime={runtime} onAction={mode === 'edit' ? undefined : dispatch} /> : <div data-ui-part="root" data-ui-missing={node.type} style={{ width: '100%', height: '100%', padding: 8, overflow: 'hidden', color: '#fecaca', border: '1px dashed #f87171', background: '#7f1d1d' }}>未注册 React 组件：{node.type}</div>}
      </div>
      {viewport === 'visible' ? children : <div data-ui-viewport={viewport} key={mode}
        style={{ position:'absolute', inset:0, pointerEvents:scroll ? 'auto':'none', overscrollBehavior:'contain',
          overflowX:scroll && viewport !== 'scrollY' ? 'auto':'hidden',
          overflowY:scroll && viewport !== 'scrollX' ? 'auto':'hidden',
          borderRadius:node.type === 'panel' ? panelRadius(componentNode.props) : undefined }}
        onWheel={scroll ? event => {
          event.stopPropagation();
          if (viewport === 'scrollX' && !event.deltaX && !event.shiftKey) event.currentTarget.scrollLeft += event.deltaY;
        } : undefined}>
        {extent && <div aria-hidden style={{ position:'absolute', width:extent.width, height:extent.height, pointerEvents:'none' }} />}
        {children}
      </div>}
    </div>;
  };
  return <div ref={root} data-ui-document={document.presetKey} style={{ position: 'relative', flexShrink: 0, width: document.canvas.width, height: document.canvas.height, overflow: 'hidden', background: `linear-gradient(${document.canvas.backgroundTop}, ${document.canvas.backgroundBottom})`, ...style }}>
    {ordered(document.rootIds).map(id => renderNode(id))}
    {rules.length > 0 && <style>{rules.join('\n')}</style>}
  </div>;
};

const BasicUiComponent = ({ node, runtime, onAction }: UiReactComponentProps) => {
  const p = node.props;
  const bound = (key: string, fallback: unknown) => runtime.resolveBinding(node.bindings?.[key]?.source ?? '', node.bindings?.[key]?.fallback ?? fallback);
  const content = String(bound('text', p.content ?? ''));
  if (node.type === 'label') return <UiLabel props={p} text={content} />;
  if (node.type === 'panel') return <UiPanel node={node} runtime={runtime} fill={String(bound('fill', p.fill))} />;
  const style: CSSProperties = {
    boxSizing: 'border-box', width: '100%', height: '100%', margin: 0,
    backgroundColor: String(bound('fill', p.fill)),
    color: String(p.textColor), border: `${Number(p.strokeWidth)}px solid ${p.stroke}`,
    borderRadius: Number(p.cornerRadius), font: `${node.type === 'button' ? 600 : 500} ${Number(p.fontSize)}px "Microsoft YaHei",sans-serif`,
    display: 'flex', alignItems: 'center', justifyContent: node.type === 'button' ? 'center' : 'space-between', padding: node.type === 'resource-bar' ? '0 12px 8px' : '0 4px',
    position: 'relative', overflow: 'hidden', cursor: node.type === 'button' ? 'pointer' : undefined,
  };
  if (node.type === 'button') return <UiButton node={node} runtime={runtime} style={style} onAction={onAction} content={content} />;

  if (node.type === 'resource-bar') {
    const value = Number(bound('value', p.value)); const maximum = Number(bound('maximum', p.maximum));
    const ratio = Number.isFinite(value) && Number.isFinite(maximum) && maximum > 0 ? Math.max(0, Math.min(1, value / maximum)) : 0;
    return <div data-ui-part="root" style={style} role="progressbar" aria-label={content} aria-valuemin={0} aria-valuemax={Number.isFinite(maximum) ? Math.max(0, maximum) : 0} aria-valuenow={Number.isFinite(value) ? Math.max(0, Math.min(value, maximum || 0)) : 0}>
      <span data-ui-part="label">{content}</span><span data-ui-part="value">{Number.isFinite(value) ? value : 0} / {Number.isFinite(maximum) ? maximum : 0}</span>
      <div data-ui-part="fill" style={{ position: 'absolute', left: 0, bottom: 0, height: 8, width: `${ratio * 100}%`, background: String(p.accent) }} />
    </div>;
  }
  return <div data-ui-part="root" style={style}>{content}</div>;
};

// This registry is the public default component configuration, shared with custom hosts.
// eslint-disable-next-line react-refresh/only-export-components
export const uiBasicReactComponents: UiReactComponents = Object.fromEntries(['panel', 'label', 'button', 'resource-bar'].map(type => [type, BasicUiComponent]));
