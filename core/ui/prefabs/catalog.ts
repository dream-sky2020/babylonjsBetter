import type { ComponentType } from 'react';
import type { UiReactComponentProps } from '../../ui-document/uiDocument.types';
import type { UiPrefabMetadata } from './metadata';

export type UiPrefab = { source: string; definition: UiPrefabMetadata & { component: ComponentType<UiReactComponentProps> } };
type PrefabModule = { default: ComponentType<UiReactComponentProps>; ui: UiPrefabMetadata };
// Folder paths, not category metadata or a hand-written list, define the add-menu hierarchy.
const modules = import.meta.glob<PrefabModule>('./**/*.ui.tsx', { eager: true });
const types = new Set<string>();
export const reactUiPrefabs: UiPrefab[] = [];
for (const [source, module] of Object.entries(modules).sort(([a], [b]) => a.localeCompare(b))) {
  const { ui, default: component } = module;
  if (!component || typeof ui?.type !== 'string' || !ui.type.trim() || !ui.label ||
      !Array.isArray(ui.fields) || typeof ui.createDefaultProps !== 'function' || typeof ui.normalizeProps !== 'function') {
    console.warn(`已跳过 UI 预制件，缺少默认 React 组件或 ui 元数据无效：${source}`);
    continue;
  }
  if (types.has(ui.type)) {
    console.warn(`UI 预制件类型重复（${ui.type}），已跳过：${source}`);
    continue;
  }
  types.add(ui.type);
  reactUiPrefabs.push({ source: source.replace(/^\.\//, ''), definition: { ...ui, component } });
}
