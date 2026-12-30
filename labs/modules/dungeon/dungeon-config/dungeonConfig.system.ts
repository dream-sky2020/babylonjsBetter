import { createDungeonConfigPanel } from './dungeonConfig.panel';
import { controlSetting } from '@/labs/kit/settings/LabSettingsStore';
import { type LabModule } from '@/labs/kit';
import { DUNGEON_LIBRARIES_MEMORY } from '../dungeon-libraries/dungeonLibraries.memory';
import {
  dungeonMapSwitchRequest,
} from '../dungeon-map-loader/dungeonMapLoader.protocol';

export const setupDungeonConfigSystem: LabModule['setup'] = context => {
  const libraries = context.memory.acquire(DUNGEON_LIBRARIES_MEMORY);
  const readCatalog = () => Object.values(libraries.require().maps).map(({ identity }) => ({
    presetKey: identity.presetKey, name: identity.name,
  }));
  const {
    select, loadButton, status
  } = createDungeonConfigPanel(context);
  let desiredPreset = '';

  const loadSelected = async (required = false) => {
    const catalog = readCatalog();
    const preset = catalog.find(({ presetKey }) => presetKey === select.value);
    if (!preset) return;
    loadButton.disabled = true;
    status.textContent = `正在加载“${preset.name}”……`;
    try {
      const result = await context.communication.request(dungeonMapSwitchRequest, {
        presetKey: preset.presetKey,
      });
      status.textContent = result.loaded
        ? `地图“${preset.name}”已加载。`
        : '本次切换已被更新的请求取代。';
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      status.textContent = message;
      context.ui.setStatus(message, true);
      if (required) throw error;
    } finally {
      loadButton.disabled = false;
    }
  };
  loadButton.addEventListener('click', () => { void loadSelected(); });
  if (!context.config) select.addEventListener('change', () => { void loadSelected(); });
  const rememberedSettings = context.ui.registerSettings('dungeon-config', [
    controlSetting('preset', '地图预设', select, {
      read: () => select.value || desiredPreset,
      write: value => { desiredPreset = String(value); },
      valid: value => typeof value === 'string' && value.length <= 256,
    }),
  ], () => {
    if (!select.options.length) return;
    select.selectedIndex = Math.max(0, [...select.options].findIndex(option => option.value === desiredPreset));
    void loadSelected();
  });
  return {
    dispose: () => rememberedSettings.dispose(),
    async start() {
      const catalog = readCatalog();
      select.replaceChildren(...catalog.map((preset) => {
        const option = document.createElement('option');
        option.value = preset.presetKey;
        option.textContent = `${preset.name} · ${preset.presetKey}`;
        return option;
      }));
      if (!select.options.length) throw new Error('配置中没有可用地图预设。');
      select.selectedIndex = Math.max(0, [...select.options].findIndex(option => option.value === desiredPreset));
      await loadSelected(true);
    },
  };
};
