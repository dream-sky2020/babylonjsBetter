import type { CSSProperties, ReactNode } from 'react';
import type { UiReactComponentProps } from '../../../ui-document/uiDocument.types';
import type { UiPrefabMetadata } from '../metadata';
import './hud.css';

export type Props = UiReactComponentProps;
type Setting = [string, string | number];
export function prefab(type: string, label: string, width: number, height: number, settings: Record<string, Setting>): UiPrefabMetadata {
  const entries = Object.entries(settings);
  const defaults = { accent: '#435469', fill: '#20242a', ...Object.fromEntries(entries.map(([k, [,value]]) => [k, value])) };
  return {
    type: 'combat-' + type, label, category: '战斗', version: 1, defaultSize: { width, height },
    fields: [
      ...entries.map(([path, [name, value]]) => ({ path, label: name, group: '内容', control: typeof value === 'number' ? 'number' as const : 'text' as const })),
      { path: 'accent', label: '强调色', control: 'color', group: '外观' },
      { path: 'fill', label: '底色', control: 'color', group: '外观' },
    ],
    bindableFields: entries.map(([key, [name, value]]) => ({ key, propertyPath: key, label: name, valueType: typeof value === 'number' ? 'number' : 'string' })),
    createDefaultProps: () => ({ ...defaults }),
    normalizeProps(raw) {
      const obj = (raw ?? {}) as Record<string, unknown>;
      return Object.fromEntries(Object.entries(defaults).map(([key, value]) =>
        [key, typeof obj[key] === typeof value ? obj[key] : value]));
    },
  };
}
export function read({ node, runtime }: Props) {
  return (key: string) => {
    const b = node.bindings?.[key];
    return runtime.resolveBinding(b?.source ?? '', b?.fallback ?? node.props[key]) ?? node.props[key];
  };
}
export function Frame({ view, children, kind }: { view: Props; children: ReactNode; kind: string }) {
  return <div className={'cb-hud cb-' + kind} data-ui-part="root" style={{ '--selection': view.node.props.accent, '--ink': view.node.props.fill } as CSSProperties}>
    <div data-ui-part="content" className="cb-inner">{children}</div>
  </div>;
}
export function Meter({ value, max, color, resource }: { resource: 'health' | 'grease'; value: number; max: number; color: string }) {
  return <div data-ui-part="meter" data-ui-key={resource} className="cb-meter"><i data-ui-part="fill" style={{ width: Math.min(100, Math.max(0, value / Math.max(1,max) * 100)) + '%', background: color }} /></div>;
}
