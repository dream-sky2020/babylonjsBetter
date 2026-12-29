import {
  DUNGEON_MINIMAP_SCALE_PERCENT as scalePercent,
  type DungeonMinimapModel,
} from '../../../../core/dungeon-minimap/dungeonMinimap.ts';
import { isDungeonMinimapOffset } from '../../../../core/dungeon-minimap/dungeonMinimapPlacement.ts';
import type { ViewProps } from '../shared/fields.logic.ts';
export function readModel(raw: unknown): DungeonMinimapModel | null {
  if (typeof raw !== 'string') return null;
  try {
    const value = JSON.parse(raw) as Partial<DungeonMinimapModel> | null;
    if (!value || typeof value.width !== 'number' || typeof value.height !== 'number') return null;
    const { width, height, blockedTiles } = value;
    if (
      !Number.isSafeInteger(width) ||
      !Number.isSafeInteger(height) ||
      width < 1 ||
      height < 1 ||
      !Number.isSafeInteger(width * height) ||
      !Array.isArray(blockedTiles) ||
      !blockedTiles.every((index) => Number.isSafeInteger(index) && index >= 0 && index < width * height)
    )
      return null;
    return { width, height, blockedTiles };
  } catch {
    return null;
  }
}

export function minimapView({ node, runtime }: ViewProps) {
  const bound = (key: 'model' | 'scalePercent' | 'imageOnly' | 'centered' | 'offsetX' | 'offsetY') => {
    const binding = node.bindings?.[key];
    return runtime.resolveBinding(binding?.source ?? `minimap.${key}`, binding?.fallback ?? node.props[key]);
  };
  const raw = bound('model');
  const rawScale = bound('scalePercent');
  const scale =
    typeof rawScale === 'number' && Number.isFinite(rawScale)
      ? Math.min(scalePercent.max, Math.max(scalePercent.min, rawScale)) / scalePercent.normal
      : 1;
  const imageOnlyValue = bound('imageOnly');
  const imageOnly = imageOnlyValue === true || imageOnlyValue === 1;

  const centered = bound('centered');
  const offsetX = bound('offsetX'),
    offsetY = bound('offsetY');

  return {
    raw,
    scale,
    imageOnly,
    placement: {
      centered: centered === true || centered === 1,
      offsetX: isDungeonMinimapOffset(offsetX) ? offsetX : 0,
      offsetY: isDungeonMinimapOffset(offsetY) ? offsetY : 0,
    },
  };
}
