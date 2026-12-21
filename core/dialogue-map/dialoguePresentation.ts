import type { DialoguePresentation } from './dialogueMap.types.ts';

export const DIALOGUE_PRESENTATION_LABELS = {
  bottom: '底部', top: '顶部', centered: '居中', 'actor-bubble': '地图角色气泡',
} as const satisfies Record<DialoguePresentation['kind'], string>;

export const DIALOGUE_PRESENTATION_ERROR = '对白布局或角色气泡锚点无效。';

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

export function isDialoguePresentation(value: unknown): value is DialoguePresentation {
  if (!isRecord(value)) return false;
  if (value.kind === 'bottom' || value.kind === 'top' || value.kind === 'centered') return !Object.hasOwn(value, 'anchor');
  if (value.kind !== 'actor-bubble' || !isRecord(value.anchor)) return false;
  const { kind, entityId } = value.anchor;
  return kind === 'entity' ? typeof entityId === 'string' && entityId.length <= 256
    : (kind === 'interaction-target' || kind === 'player') && !Object.hasOwn(value.anchor, 'entityId');
}
