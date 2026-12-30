import { openCommandMenuFromElement, type CommandMenuEntry } from '@/core/ui/menu';
import { createSystemDescription } from './systemManifest';
import type { LabModule } from './labKit.types';
import { LabSettingsStore, type SettingDefinition } from './settings/LabSettingsStore';
import { LabPanelSettings } from './settings/LabPanelSettings';
import type { LabConfig } from './config/LabConfig';
import { LabConfigBinding } from './config/LabConfigBinding';
export { controlSetting } from './settings/LabSettingsStore';
export type { SettingDefinition, SettingValue } from './settings/LabSettingsStore';

export type LabPanel = {
  root: HTMLElement;
  content: HTMLDivElement;
};

export type LabPanelOptions = {
  defaultCollapsed?: boolean;
  category?: 'modules' | 'diagnostics';
};

type LabUiPreferences = {
  version: 1;
  panels: Record<string, { collapsed: boolean }>;
  switches: Record<string, boolean>;
};
type LabUiWorkspace = {
  diagnostics: HTMLElement;
  header?: HTMLElement;
  reveal(category: 'modules' | 'diagnostics'): void;
  openSource?(moduleId: string): void;
  lockSettingsInput?(): () => void;
};

export type LabSwitchOptions = {
  /** 仅用于显示类 UI 偏好；key 在当前 Lab 页面内必须稳定且唯一。 */
  preference?: Readonly<{ ui: LabUi; key: string }>;
};

export type LabBooleanPreference = Readonly<{
  value: boolean;
  set(value: boolean): void;
}>;

type PanelEntry = LabPanel & {
  id: string;
  title: string;
  collapseButton: HTMLButtonElement;
  defaultCollapsed: boolean;
};

const createDefaultPreferences = (): LabUiPreferences => ({ version: 1, panels: {}, switches: {} });

export class LabUi {
  /** A bound facade keeps delayed panel creation associated with its owner. */
  scope(module: LabModule): LabUi {
    return new Proxy(this, {
      get: (target, key) => {
        if (key === 'addPanel') return (id: string, title: string, options?: LabPanelOptions) => {
          const panel = target.addPanel(id, title, { ...options, category: options?.category ?? 'modules' });
          const description = createSystemDescription(module.id, module.dependencies ?? [], module.manifest);
          const help = document.createElement('div'); help.className = 'lab-panel-help';
          help.addEventListener('click', event => event.stopPropagation());
          const trigger = document.createElement('button'); trigger.type = 'button'; trigger.className = 'lab-panel-help-trigger';
          trigger.textContent = '说明'; trigger.title = `系统说明 · ${module.id}`;
          trigger.setAttribute('aria-expanded', 'false');
          const body = document.createElement('div'); body.className = 'lab-panel-help-body'; body.popover = 'auto';
          body.id = `lab-panel-help-${id}`; body.setAttribute('aria-label', trigger.title);
          trigger.setAttribute('aria-controls', body.id);
          for (const [label, value] of [['面板名称', title], ['模块名称', module.id]]) {
            const line = document.createElement('p');
            line.textContent = `${label}：${value}`;
            body.append(line);
          }
          body.append(...Array.from(description.children).filter(child => child.tagName !== 'SUMMARY'));
          trigger.addEventListener('click', () => {
            if (body.matches(':popover-open')) { body.hidePopover(); return; }
            body.showPopover();
            const anchor = trigger.getBoundingClientRect(), popup = body.getBoundingClientRect();
            body.style.left = `${Math.max(8, Math.min(anchor.right - popup.width, window.innerWidth - popup.width - 8))}px`;
            body.style.top = `${Math.max(8, Math.min(anchor.bottom + 5, window.innerHeight - popup.height - 8))}px`;
          });
          body.addEventListener('toggle', () => trigger.setAttribute('aria-expanded', String(body.matches(':popover-open'))));
          const openSource = target.workspace?.openSource;
          if (openSource) {
            const source = document.createElement('button');
            source.type = 'button';
            source.className = 'lab-panel-help-trigger';
            source.textContent = '源码';
            source.title = '查看系统源码 · ' + module.id;
            source.onclick = () => openSource(module.id);
            help.append(source);
          }
          help.append(trigger, body);
          panel.root.querySelector('.lab-card-header')!.append(help);
          panel.root.dataset.systemOwner = module.id;
          return panel;
        };
        const value = Reflect.get(target, key);
        return typeof value === 'function' ? value.bind(target) : value;
      },
    });
  }
  private readonly panels = new Map<string, PanelEntry>();
  private readonly boundBooleanPreferenceKeys = new Set<string>();
  private readonly storageKey: string;
  private preferences: LabUiPreferences;
  private settingsStore?: LabSettingsStore;
  private readonly panelSettings = new Map<string, LabPanelSettings>();
  private readonly configBindings = new Map<string, LabConfigBinding>();
  private config?: LabConfig;
  private readonly workspace?: LabUiWorkspace;
  private readonly layoutToolbar: HTMLDivElement;

  readonly sidebar: HTMLElement;
  readonly status: HTMLDivElement;

  constructor(sidebar: HTMLElement, status: HTMLDivElement,
    workspace?: LabUiWorkspace) {
    this.workspace = workspace;
    this.sidebar = sidebar;
    this.status = status;
    const path = typeof location === 'undefined' ? 'unknown' : location.pathname;
    this.storageKey = `babylonjsBetter:lab-ui:${path}`;
    this.preferences = this.readPreferences();
    this.layoutToolbar = this.createLayoutToolbar();
    this.sidebar.append(this.layoutToolbar);
  }

  addPanel(id: string, title: string, options: LabPanelOptions = {}): LabPanel {
    if (this.panels.has(id)) {
      throw new Error(`Lab 面板 ID 重复：“${id}”。`);
    }
    const root = document.createElement('section');
    root.className = 'lab-card';
    root.dataset.labPanel = id;
    const header = document.createElement('div');
    header.className = 'lab-card-header';
    const heading = document.createElement('h2');
    heading.textContent = title;
    const collapseButton = document.createElement('button');
    collapseButton.type = 'button';
    collapseButton.className = 'lab-card-collapse';
    collapseButton.setAttribute('aria-label', `收起“${title}”面板`);
    collapseButton.setAttribute('aria-expanded', 'true');
    collapseButton.title = '收起';
    const chevron = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    chevron.setAttribute('viewBox', '0 0 16 16');
    chevron.setAttribute('aria-hidden', 'true');
    const chevronPath = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    chevronPath.setAttribute('d', 'm5 3 5 5-5 5');
    chevron.append(chevronPath);
    collapseButton.append(chevron);
    const content = document.createElement('div');
    content.className = 'lab-panel-content';
    const contentId = `lab-panel-content-${id}`;
    content.id = contentId;
    collapseButton.setAttribute('aria-controls', contentId);
    const entry: PanelEntry = {
      id,
      title,
      root,
      content,
      collapseButton,
      defaultCollapsed: options.defaultCollapsed ?? (id === 'system-camera'),
    };
    header.addEventListener('click', () => {
      const collapsed = !root.classList.contains('is-collapsed');
      this.setPanelCollapsed(entry, collapsed, true);
      if (collapsed && root.parentElement === this.sidebar && this.sidebar.matches('.lab-controls .lab-panels')) {
        const toolbarBottom = this.layoutToolbar.getBoundingClientRect().bottom;
        const titleTop = header.getBoundingClientRect().top;
        if (titleTop < toolbarBottom) this.sidebar.scrollTop += titleTop - toolbarBottom;
      }
    });
    header.append(heading, collapseButton);
    root.append(header, content);
    this.panels.set(id, entry);
    const saved = this.preferences.panels[id];
    this.setPanelCollapsed(entry, saved?.collapsed ?? entry.defaultCollapsed, false);
    const category = options.category ?? (id.startsWith('system-') && id !== 'system-camera' ? 'diagnostics' : 'modules');
    root.dataset.labCategory = category;
    (category === 'diagnostics' && this.workspace ? this.workspace.diagnostics : this.sidebar).append(root);
    return { root, content };
  }

  setStatus(message: string, error = false): void {
    this.status.textContent = message;
    this.status.dataset.error = String(error);
  }

  addHeaderAction(button: HTMLButtonElement): () => void {
    this.workspace?.header?.append(button);
    return () => button.remove();
  }

  registerSettings(panelId: string, definitions: readonly SettingDefinition[], apply: () => void): { capture(key: string): void; dispose(): void } {
    const panel = this.panels.get(panelId);
    if (!panel || this.panelSettings.has(panelId)) throw new Error(`设置面板不存在或重复注册：${panelId}`);
    if (this.config) {
      if (this.configBindings.has(panelId)) throw new Error(`重复的配置面板：${panelId}`);
      const binding = new LabConfigBinding(this.config, panelId, definitions, apply);
      this.configBindings.set(panelId, binding);
      return { capture: key => binding.captureValue(key), dispose: () => { binding.dispose(); this.configBindings.delete(panelId); } };
    }
    if (!this.settingsStore) {
      let storage: Storage | undefined;
      try { storage = localStorage; } catch { /* Some browser contexts disallow storage. */ }
      this.settingsStore = new LabSettingsStore(storage, `babylonjsBetter:lab-settings:${typeof location === 'undefined' ? 'unknown' : location.pathname}`,
        () => this.setStatus('无法在本机记住设置，请检查浏览器存储空间或权限。当前设置仍然有效。', true));
    }
    const handle = new LabPanelSettings(panelId, panel.root, definitions, this.settingsStore, apply, this.preferences.switches, this.workspace?.lockSettingsInput);
    this.panelSettings.set(panelId, handle);
    return { capture: key => handle.captureValue(key), dispose: () => { handle.dispose(); this.panelSettings.delete(panelId); } };
  }

  /** Apply local overrides once, after initial LabState and before scene start. */
  restoreRememberedSettings(): void { this.panelSettings.forEach(handle => handle.restore()); }

  useConfig(config: LabConfig): void { this.config = config; }
  restoreConfig(): void { this.configBindings.forEach(binding => binding.restore()); }
  captureConfig(strict = false): void { this.configBindings.forEach(binding => binding.captureAll(strict)); }
  validateConfig(): void { this.configBindings.forEach(binding => binding.validateControls()); }
  importRememberedConfig(): number {
    let storage: Storage | undefined;
    try { storage = localStorage; } catch { throw new Error('无法读取本机设置。'); }
    const store = new LabSettingsStore(storage, `babylonjsBetter:lab-settings:${location.pathname}`);
    let count = 0;
    this.configBindings.forEach(binding => { count += binding.importLegacy(store, this.preferences.switches); });
    return count;
  }
  disposeConfig(): void { this.configBindings.forEach(binding => binding.dispose()); this.configBindings.clear(); }

  /** Public navigation for the system graph; modules never inspect another module's DOM. */
  hasModulePanels(moduleId: string): boolean {
    return [...this.panels.values()].some(entry => entry.root.dataset.systemOwner === moduleId);
  }

  showModulePanels(moduleId: string): void {
    let first: HTMLElement | undefined;
    for (const entry of this.panels.values()) {
      if (entry.root.dataset.systemOwner !== moduleId) continue;
      this.workspace?.reveal(entry.root.dataset.labCategory as 'modules' | 'diagnostics');
      this.setPanelCollapsed(entry, false, true);
      first ??= entry.root;
    }
    first?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  createBooleanPreference(key: string, defaultValue: boolean): LabBooleanPreference {
    const normalizedKey = key.trim();
    if (!normalizedKey) throw new Error('Lab Boolean 偏好 Key 不能为空。');
    if (this.boundBooleanPreferenceKeys.has(normalizedKey)) {
      throw new Error(`Lab Boolean 偏好 Key 重复：“${normalizedKey}”。`);
    }
    this.boundBooleanPreferenceKeys.add(normalizedKey);
    const value = this.preferences.switches[normalizedKey] ?? defaultValue;
    return Object.freeze({
      value,
      set: (nextValue: boolean) => {
        this.preferences.switches[normalizedKey] = nextValue;
        this.writePreferences();
      },
    });
  }

  bindSwitchPreference(key: string, input: HTMLInputElement, defaultValue: boolean): void {
    const preference = this.createBooleanPreference(key, defaultValue);
    input.checked = preference.value;
    input.addEventListener('change', () => {
      preference.set(input.checked);
    });
  }

  private setPanelCollapsed(entry: PanelEntry, collapsed: boolean, persist: boolean): void {
    entry.root.classList.toggle('is-collapsed', collapsed);
    entry.content.hidden = collapsed;
    entry.collapseButton.title = collapsed ? '展开' : '收起';
    entry.collapseButton.setAttribute('aria-expanded', String(!collapsed));
    entry.collapseButton.setAttribute('aria-label', `${collapsed ? '展开' : '收起'}“${entry.title}”面板`);
    if (!persist) return;
    this.preferences.panels[entry.id] = { collapsed };
    this.writePreferences();
  }

  private setAllCollapsed(collapsed: boolean): void {
    this.panels.forEach((entry) => {
      this.setPanelCollapsed(entry, collapsed, false);
      this.preferences.panels[entry.id] = { collapsed };
    });
    this.writePreferences();
  }

  private resetLayout(): void {
    this.preferences.panels = {};
    this.writePreferences();
    this.panels.forEach((entry) => this.setPanelCollapsed(entry, entry.defaultCollapsed, false));
  }

  private createLayoutToolbar(): HTMLDivElement {
    const toolbar = document.createElement('div');
    toolbar.className = 'lab-panel-layout-actions';
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'lab-panel-layout-menu';
    const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    icon.setAttribute('viewBox', '0 0 16 16');
    icon.setAttribute('aria-hidden', 'true');
    const iconPath = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    iconPath.setAttribute('d', 'M2 3h12v10H2zM6 3v10M6 7h8');
    icon.append(iconPath);
    const label = document.createElement('span');
    label.textContent = '面板布局';
    const chevron = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    chevron.setAttribute('viewBox', '0 0 16 16');
    chevron.setAttribute('aria-hidden', 'true');
    const chevronPath = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    chevronPath.setAttribute('d', 'm3 6 5 5 5-5');
    chevron.append(chevronPath);
    button.append(icon, label, chevron);
    button.addEventListener('click', (event) => {
      event.stopPropagation();
      const items: CommandMenuEntry[] = [
        {
          id: 'panel-visibility',
          label: '面板状态',
          icon: 'layout',
          children: [
            { id: 'expand-panels', label: '全部展开', icon: 'expand', action: () => this.setAllCollapsed(false) },
            { id: 'collapse-panels', label: '全部折叠', icon: 'collapse', action: () => this.setAllCollapsed(true) },
          ],
        },
        { type: 'separator' },
        { id: 'reset-panel-layout', label: '重置布局', icon: 'reset', action: () => this.resetLayout() },
      ];
      openCommandMenuFromElement(button, items, { align: 'start', ariaLabel: 'Lab 面板布局' });
    });
    toolbar.append(button);
    return toolbar;
  }

  private readPreferences(): LabUiPreferences {
    try {
      const raw = localStorage.getItem(this.storageKey);
      if (!raw) return createDefaultPreferences();
      const parsed = JSON.parse(raw) as Partial<LabUiPreferences>;
      if (parsed.version !== 1 || !parsed.panels || typeof parsed.panels !== 'object' || Array.isArray(parsed.panels)) {
        return createDefaultPreferences();
      }
      const panels: LabUiPreferences['panels'] = {};
      const switches: LabUiPreferences['switches'] = {};
      Object.entries(parsed.panels).forEach(([id, value]) => {
        if (value && typeof value === 'object' && 'collapsed' in value && typeof value.collapsed === 'boolean') {
          panels[id] = { collapsed: value.collapsed };
        }
      });
      if (parsed.switches && typeof parsed.switches === 'object' && !Array.isArray(parsed.switches)) {
        Object.entries(parsed.switches).forEach(([key, value]) => {
          if (typeof value === 'boolean') switches[key] = value;
        });
      }
      return { version: 1, panels, switches };
    } catch {
      return createDefaultPreferences();
    }
  }

  private writePreferences(): void {
    try { localStorage.setItem(this.storageKey, JSON.stringify(this.preferences)); } catch { /* 浏览器可能禁止或耗尽本地存储。 */ }
  }
}

export const createLabField = (labelText: string, control: HTMLElement): HTMLLabelElement => {
  const label = document.createElement('label');
  label.className = 'lab-field';
  const text = document.createElement('span');
  text.textContent = labelText;
  label.append(text, control);
  return label;
};

export const createLabSwitch = (
  labelText: string,
  checked = false,
  options: LabSwitchOptions = {},
): { row: HTMLLabelElement; input: HTMLInputElement } => {
  const input = document.createElement('input');
  input.type = 'checkbox';
  input.checked = checked;
  if (options.preference) {
    options.preference.ui.bindSwitchPreference(options.preference.key, input, checked);
  }
  const row = createLabField(labelText, input);
  row.classList.add('lab-switch');
  return { row, input };
};

export const createLabJson = (initialText = '尚未加载'): HTMLPreElement => {
  const element = document.createElement('pre');
  element.className = 'lab-json';
  element.textContent = initialText;
  return element;
};

export const createLabStatus = (initialText: string): HTMLDivElement => {
  const element = document.createElement('div');
  element.className = 'lab-inline-status';
  element.textContent = initialText;
  return element;
};
