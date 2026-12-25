import { merge, type Stage } from '../dialogue-visuals/layout.ts';
import { validLayout,validVariants,validStage } from '../dialogue-visuals/validate.js';
import { isDialoguePortrait } from './dialoguePortrait.ts';
import type { DialogueCharacterArt, DialogueIllustration, DialogueVisuals } from './dialogueMap.types.ts';

export const DIALOGUE_VISUALS_ERROR = '对白演出的立绘、CG 或过渡配置无效。';

const record = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
const only = (value: Record<string, unknown>, keys: string[]) => Object.keys(value).every(key => keys.includes(key));
const src = (value: unknown) => typeof value === 'string' && !!value.trim();
const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

function isCharacterPatch(value: unknown): boolean {
  if (!record(value) || !only(value, ['src', 'crop', 'position', 'scale', 'zIndex', 'opacity', 'layout', 'variants'])) return false;
  const { position, crop, scale } = value;
  return (!Object.hasOwn(value,'layout')||validLayout(value.layout))
    && (!Object.hasOwn(value,'variants')||validVariants(value.variants))
    && (!Object.hasOwn(value, 'src') || src(value.src))
    && (!Object.hasOwn(value, 'position') || record(position) && only(position, ['x', 'y']) && finite(position.x) && finite(position.y))
    && (!Object.hasOwn(value, 'crop') || crop === null || isDialoguePortrait({ src: 'crop', crop }))
    && (!Object.hasOwn(value, 'scale') || finite(scale) && scale > 0)
    && (!Object.hasOwn(value, 'opacity') || finite(value.opacity) && value.opacity >= 0 && value.opacity <= 1)
    && (!Object.hasOwn(value, 'zIndex') || Number.isSafeInteger(value.zIndex));
}

export function isDialogueVisuals(value: unknown): value is DialogueVisuals {
  if (!record(value) || !only(value, ['characters', 'illustration', 'transition', 'stage'])) return false;
  if (Object.hasOwn(value,'stage')&&!validStage(value.stage))return false;
  const { characters, illustration, transition } = value;
  return (!Object.hasOwn(value, 'characters') || characters === null || record(characters)
    && Object.entries(characters).every(([id, patch]) => !!id.trim() && (patch === null || isCharacterPatch(patch))))
    && (!Object.hasOwn(value, 'illustration') || illustration === null || record(illustration)
      && only(illustration, ['src', 'fit', 'position', 'scale', 'opacity']) && src(illustration.src)
      && isCharacterPatch(Object.fromEntries(Object.entries(illustration).filter(([key]) => key !== 'fit')))
      && (!Object.hasOwn(illustration, 'fit') || illustration.fit === 'cover' || illustration.fit === 'contain'))
    && (!Object.hasOwn(value, 'transition') || record(transition) && only(transition, ['kind', 'durationMs'])
      && (transition.kind === 'fade' || transition.kind === 'move') && finite(transition.durationMs)
      && transition.durationMs >= 0 && transition.durationMs <= 10000);
}

export type DialogueVisualFrame = {
  revision: number;
  stage?:Stage;
  characters: Readonly<Record<string, DialogueCharacterArt>>;
  illustration: DialogueIllustration | null;
  transition?: DialogueVisuals['transition'];
};

export function applyDialogueVisuals(previous: DialogueVisualFrame | undefined, update: DialogueVisuals): DialogueVisualFrame {
  const characters = new Map(Object.entries(update.characters === null ? {} : previous?.characters ?? {}));
  for (const [id, patch] of Object.entries(update.characters ?? {})) {
    if (patch === null) {
      characters.delete(id);
      continue;
    }
    const existing = characters.get(id);
    const image = patch.src ?? existing?.src;
    // A preview entered mid-graph may encounter an update before the sprite's entrance.
    if (!image) continue;
    const art:DialogueCharacterArt={ position: { x: .5, y: 1 }, scale: 1, zIndex: 0, ...existing, ...patch, src: image };
    if(patch.layout)art.layout=merge(existing?.layout??{},patch.layout);
    if(patch.variants)art.variants=merge(existing?.variants??{},patch.variants);
    characters.set(id,art);
  }
  return {
    stage:update.stage===null?undefined:update.stage?merge(previous?.stage??{},update.stage):previous?.stage,
    revision: (previous?.revision ?? 0) + 1,
    characters: Object.fromEntries(characters),
    illustration: update.illustration === undefined ? previous?.illustration ?? null : update.illustration,
    transition: update.transition,
  };
}
