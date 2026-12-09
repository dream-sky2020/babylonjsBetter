import { requestDevServer } from '../network/devServerPortResolver';
import { encodeDialogueEditorDocumentLibrary, parseDialogueEditorDocument } from './dialogueMap';
import type { DialogueEditorDocumentLibrary, DialogueMapPresetCatalog } from './dialogueMap.types';

type JsonModuleLoader = () => Promise<unknown>;
type LoadedLibrary = { library: DialogueEditorDocumentLibrary; source: 'server' | 'bundled' };

const parseCatalog = (value: unknown): DialogueMapPresetCatalog => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('预设目录必须是对象。');
  const raw = value as Partial<DialogueMapPresetCatalog>;
  if (raw.version !== 1 || !raw.presets || typeof raw.presets !== 'object' || Array.isArray(raw.presets)) throw new Error('预设目录版本无效。');
  return raw as DialogueMapPresetCatalog;
};

export function createDialoguePresetRepository(endpoint: string, bundledCatalog: unknown, bundledPresets: Record<string, JsonModuleLoader>) {
  const loadServerLibrary = async () => {
    const response = await requestDevServer(`${endpoint}?t=${Date.now()}`, { method: 'GET' });
    const payload = await response.json() as { success?: boolean; data?: unknown; message?: string };
    if (!response.ok || payload.success === false) throw new Error(payload.message ?? `HTTP ${response.status}`);
    const catalog = parseCatalog(payload.data);
    const entries = await Promise.all(Object.keys(catalog.presets).map(async key => {
      const response = await requestDevServer(`${endpoint}/${encodeURIComponent(key)}?t=${Date.now()}`, { method: 'GET' });
      const payload = await response.json() as { success?: boolean; data?: unknown; message?: string };
      if (!response.ok || payload.success === false) throw new Error(payload.message ?? `HTTP ${response.status}`);
      return [key, parseDialogueEditorDocument(payload.data, key)] as const;
    }));
    return Object.fromEntries(entries);
  };

  const load = async (): Promise<LoadedLibrary> => {
    if (import.meta.env.DEV) {
      let timeout: number | undefined;
      try {
        const library = await Promise.race([
          loadServerLibrary(),
          new Promise<never>((_, reject) => { timeout = window.setTimeout(() => reject(new Error('预设服务连接超时')), 2400); }),
        ]);
        return { library, source: 'server' };
      } catch {
        // The packaged library also opens when the local backend is unavailable.
      } finally {
        if (timeout !== undefined) window.clearTimeout(timeout);
      }
    }
    const catalog = parseCatalog(bundledCatalog);
    const entries = await Promise.all(Object.entries(catalog.presets).map(async ([key, entry]) => {
      const loader = Object.entries(bundledPresets).find(([modulePath]) => modulePath.split(/[\\/]/).at(-1) === entry.file)?.[1];
      if (!loader) throw new Error(`打包预设不存在：${entry.file}`);
      return [key, parseDialogueEditorDocument(await loader(), key)] as const;
    }));
    return { library: Object.fromEntries(entries), source: 'bundled' };
  };

  const save = async (library: DialogueEditorDocumentLibrary): Promise<void> => {
    const response = await requestDevServer(endpoint, {
      method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(encodeDialogueEditorDocumentLibrary(library)),
    });
    const payload = await response.json() as { success?: boolean; message?: string; errors?: string[] };
    if (!response.ok || payload.success === false) throw new Error(payload.errors?.join('\n') ?? payload.message ?? `HTTP ${response.status}`);
  };

  return { load, save };
}

const dialogueCatalog = import.meta.glob('../../config/dialogueMapPresets/index.json', { eager: true, import: 'default' });
const dialoguePresets = import.meta.glob<unknown>([
  '../../config/dialogueMapPresets/*.json',
  '!../../config/dialogueMapPresets/index.json',
], { import: 'default' });
const dialogueRepository = createDialoguePresetRepository('/api/dialogue-map-presets', Object.values(dialogueCatalog)[0], dialoguePresets);

export const loadDialogueEditorDocumentLibrary = async () => (await dialogueRepository.load()).library;
export const saveDialogueEditorDocumentLibrary = dialogueRepository.save;
export const loadDialogueMapPresetLibrary = loadDialogueEditorDocumentLibrary;
export const saveDialogueMapPresetLibrary = saveDialogueEditorDocumentLibrary;
