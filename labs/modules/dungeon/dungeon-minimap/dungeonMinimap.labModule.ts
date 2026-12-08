import { DUNGEON_MINIMAP_SCALE_PERCENT, flipDungeonMinimap, projectDungeonMinimap, type DungeonMinimapModel } from '@/core/dungeon-minimap/dungeonMinimap';
import { DUNGEON_MINIMAP_OFFSET_LIMIT, isDungeonMinimapOffset } from '@/core/dungeon-minimap/dungeonMinimapPlacement';
import { controlSetting, createLabField, createLabStatus, createLabSwitch, type LabModule } from '@/labs/kit';
import { LAB_UI_RUNTIME, type LabUiOverlay } from '@/labs/modules/shared/ui-runtime/uiRuntime.service';
import { DUNGEON_GRID_MEMORY } from '../dungeon-grid/dungeonGrid.memory';
import { dungeonMapChangedEvent } from '../dungeon-map-loader/dungeonMapLoader.protocol';
import { DUNGEON_TRAVERSAL_STATE_MEMORY } from '../dungeon-traversal/dungeonTraversal.memory';
import { dungeonTraversalChangedEvent } from '../dungeon-traversal/dungeonTraversal.protocol';

function createOffsetInput(direction: string) {
  const input = document.createElement('input');
  input.type = 'number';
  input.min = String(-DUNGEON_MINIMAP_OFFSET_LIMIT);
  input.max = String(DUNGEON_MINIMAP_OFFSET_LIMIT);
  input.value = '0';
  input.title = direction;
  return input;
}

export const dungeonMinimapLabModule: LabModule = {
  id: 'dungeon-minimap',
  dependencies: ['dungeon-traversal', 'ui-runtime'],
  setup(context) {
    const grid = context.memory.acquire(DUNGEON_GRID_MEMORY);
    const traversal = context.memory.acquire(DUNGEON_TRAVERSAL_STATE_MEMORY);
    const ui = context.services.get(LAB_UI_RUNTIME);
    const panel = context.ui.addPanel('dungeon-minimap', '地牢小地图');
    const visibility = createLabSwitch('显示小地图', true);
    const imageOnly = createLabSwitch('仅显示图像', false);
    const centered = createLabSwitch('居中显示', false);
    const flipHorizontal = createLabSwitch('水平反转', false);
    const flipVertical = createLabSwitch('垂直反转', false);
    const offsetX = createOffsetInput('正数向右，负数向左');
    const offsetY = createOffsetInput('正数向下，负数向上');
    const scale = document.createElement('input');
    const { min, max, normal } = DUNGEON_MINIMAP_SCALE_PERCENT;
    scale.type = 'number'; scale.min = String(min); scale.max = String(max); scale.value = String(normal);
    const status = createLabStatus('尚未加载地图。');
    panel.content.append(visibility.row, createLabField('显示比例（%）', scale), imageOnly.row,
      flipHorizontal.row, flipVertical.row, centered.row,
      createLabField('横向偏移（px）', offsetX), createLabField('纵向偏移（px）', offsetY), status);

    let overlay: LabUiOverlay | undefined;
    let disposed = false;
    let sourceModel: DungeonMinimapModel | null = null;
    let applied: {
      sourceModel: DungeonMinimapModel | null;
      horizontal: boolean;
      vertical: boolean;
      bindings: Record<string, string | number>;
      visible: boolean;
    } | undefined;
    const validScale = (value: unknown) => typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;
    const readNumber = (input: HTMLInputElement, name: string, valid: (value: number) => boolean, fallback: number) => {
      const value = input.valueAsNumber;
      const previous = applied?.bindings[name];
      return valid(value) ? value : typeof previous === 'number' ? previous : fallback;
    };
    const syncOverlay = () => {
      if (!overlay) return;
      const visible = visibility.input.checked;
      const horizontal = flipHorizontal.input.checked;
      const vertical = flipVertical.input.checked;
      const serialized = applied && applied.sourceModel === sourceModel && applied.horizontal === horizontal && applied.vertical === vertical
        ? applied.bindings['minimap.model']
        : sourceModel ? JSON.stringify(flipDungeonMinimap(sourceModel, { horizontal, vertical })) : '';
      const bindings = {
        'minimap.model': serialized,
        'minimap.scalePercent': readNumber(scale, 'minimap.scalePercent', validScale, normal),
        'minimap.imageOnly': imageOnly.input.checked ? 1 : 0,
        'minimap.centered': centered.input.checked ? 1 : 0,
        'minimap.offsetX': readNumber(offsetX, 'minimap.offsetX', isDungeonMinimapOffset, 0),
        'minimap.offsetY': readNumber(offsetY, 'minimap.offsetY', isDungeonMinimapOffset, 0),
      };
      if (Object.entries(bindings).some(([key, value]) => applied?.bindings[key] !== value)) overlay.update(bindings);
      if (applied?.visible !== visible) {
        if (visible) overlay.show();
        else overlay.hide();
      }
      applied = { sourceModel, horizontal, vertical, bindings, visible };
    };
    const controls = [visibility.input, scale, imageOnly.input, centered.input, flipHorizontal.input, flipVertical.input, offsetX, offsetY];
    controls.forEach(input => input.addEventListener('change', syncOverlay));
    const settings = context.ui.registerSettings('dungeon-minimap', [
      controlSetting('visible', '显示小地图', visibility.input),
      controlSetting('scale-percent', '显示比例（%）', scale, { valid: validScale }),
      controlSetting('image-only', '仅显示图像', imageOnly.input),
      controlSetting('flip-horizontal', '水平反转', flipHorizontal.input),
      controlSetting('flip-vertical', '垂直反转', flipVertical.input),
      controlSetting('centered', '居中显示', centered.input),
      controlSetting('offset-x', '横向偏移（px）', offsetX, { valid: isDungeonMinimapOffset }),
      controlSetting('offset-y', '纵向偏移（px）', offsetY, { valid: isDungeonMinimapOffset }),
    ], syncOverlay);

    const refresh = () => {
      const map = grid.current;
      const world = traversal.current;
      const model = map && world?.loadId === map.loadId && world.bodies && world.colliders
        ? projectDungeonMinimap(map, { bodies: world.bodies, colliders: world.colliders })
        : null;
      if (!map) status.textContent = '尚未加载地图。';
      else {
        const obstacleCount = model ? `${model.blockedTiles.length} 个阻碍格` : '等待障碍数据';
        status.textContent = `${map.presetKey} · ${map.width}×${map.height} · ${obstacleCount}`;
      }
      sourceModel = model;
      syncOverlay();
    };
    const offMap = context.communication.on(dungeonMapChangedEvent, refresh);
    const offWorld = context.communication.on(dungeonTraversalChangedEvent, ({ loadId, change }) => {
      if (loadId === grid.current?.loadId && change.kind === 'obstacle-state-changed') refresh();
    });
    return {
      async start() {
        const layer = await ui.open({
          id: 'dungeon-minimap', presetKey: 'dungeon_minimap', displayMode: 'viewport', context: { 'minimap.model': '' },
        });
        if (disposed) { layer.dispose(); return; }
        overlay = layer;
        refresh();
      },
      dispose() {
        disposed = true;
        offMap(); offWorld();
        settings.dispose();
        controls.forEach(input => input.removeEventListener('change', syncOverlay));
        overlay?.dispose();
        panel.root.remove();
      },
    };
  },
};
