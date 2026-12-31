import { DocumentHistory } from '../scene-editor/DocumentHistory';
import { loadSceneEnvironmentDeclarations } from '../scene/sceneEnvironment.loader';
import { prepareSceneEnvironmentDeclaration, type SceneEnvironmentDeclarations } from '../scene/sceneEnvironment.catalog';
import { parseSceneEnvironmentPresetLibrary } from '../scene/sceneEnvironment.parser';
import type { SceneEnvironmentPreset, SceneEnvironmentPresetLibrary } from '../scene/sceneEnvironment.types';
import { downloadConfigJson } from '../config';

/** Both hosts keep immutable declarations. A dungeon document holds one resolved preset,
 * while the standalone workspace retains the entire inheritance graph. */
export class SceneEnvironmentDocument extends DocumentHistory<SceneEnvironmentDeclarations> {
  prepare(preset: SceneEnvironmentPreset, raw = this.value, library?: SceneEnvironmentPresetLibrary) {
    return prepareSceneEnvironmentDeclaration(raw, preset.presetKey, preset, library);
  }

  /** Save only the active declaration. Compare with the last saved state, never the live draft. */
  async saveScene(preset: SceneEnvironmentPreset, baseline: SceneEnvironmentPreset | undefined,
    declaration?: Record<string, unknown>) {
    const key = preset.presetKey;
    const raw = await loadSceneEnvironmentDeclarations();
    const current = parseSceneEnvironmentPresetLibrary(raw);
    if (JSON.stringify(current[key]) !== JSON.stringify(baseline)) {
      throw new Error('场景预设已在其他页面修改，请重新加载后再保存。当前草稿仍保留。');
    }
    const data = declaration ?? this.prepare(preset, raw, current).declarations[key];
    const candidate = parseSceneEnvironmentPresetLibrary({ ...raw, [key]: data })[key];
    if (!import.meta.env.DEV) {
      downloadConfigJson(key + '.json', data);
      return;
    }
    const response = await fetch('/api/scene-environment-presets', {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ presetKey: key, declaration: data, create: !baseline }),
    });
    const payload = await response.json();
    if (!response.ok || !payload.success) throw new Error(payload.message ?? '场景保存失败。');
    return candidate;
  }
}
