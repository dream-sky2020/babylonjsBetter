import { resolveAppAssetUrl } from '../resources/appAssetUrl';
import { readEffectResource } from './resources.js';

export type SkillEffectPreset = Readonly<{
  id: string; name: string; path: string; tags: readonly string[]; length: number; description: string;
}>;
export type SkillEffectLibrary = { items: (SkillEffectPreset & { error?: string })[]; byId?: Record<string, string> };

export async function readSkillEffectLibrary(signal: AbortSignal): Promise<SkillEffectLibrary> {
  const url = import.meta.env.DEV ? '/api/skill-effects?library=1' : resolveAppAssetUrl('config/skillEffects.json');
  const response: Response = await readEffectResource(url, signal);
  if (!response.ok) throw Error('特效预设库读取失败 ' + response.status);
  return response.json();
}
