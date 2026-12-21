import type { DialoguePortrait, DialoguePortraitCrop } from './dialogueMap.types.ts';

export const DIALOGUE_PORTRAIT_BINDING = 'dialogue.portrait';

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

export function isDialoguePortrait(value: unknown): value is DialoguePortrait {
  if (!isRecord(value) || typeof value.src !== 'string' || !value.src.trim()) return false;
  if (Object.hasOwn(value, 'side') && value.side !== 'left' && value.side !== 'right') return false;
  if (!Object.hasOwn(value, 'crop')) return true;
  const { crop } = value;
  if (!isRecord(crop)) return false;
  return Object.entries({ x: 0, y: 0, width: 1, height: 1 }).every(([key, minimum]) => {
    const coordinate = crop[key];
    return typeof coordinate === 'number' && Number.isSafeInteger(coordinate) && coordinate >= minimum;
  });
}

export function dialoguePortraitSourceRect(
  crop: DialoguePortraitCrop | undefined, width: number, height: number,
): DialoguePortraitCrop | undefined {
  if (!width || !height) return undefined;
  if (!crop) return { x: 0, y: 0, width, height };
  if (crop.x > width - crop.width || crop.y > height - crop.height) return undefined;
  return crop;
}
