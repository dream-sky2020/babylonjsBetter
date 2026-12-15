import type { DungeonMapDocumentV2 } from '../../../../core/map-document/dungeonMapDocument.types.ts';
import { defineLabMemoryType, defineLabSharedData } from '../../../kit/shared-memory/LabMemory.ts';

type EntityDataView = Readonly<{
  read(): {
    presetKey: string;
    entities: Record<string, { text: string; toml: string }>;
  };
}>;

export function createDungeonEntityDataView(document: DungeonMapDocumentV2): EntityDataView {
  return Object.freeze({
    read: () => ({
      presetKey: document.identity.presetKey,
      entities: Object.fromEntries((document.components['entity-data'] ?? []).map(row => [row.entityId, {
        text: typeof row.text === 'string' ? row.text : '',
        toml: typeof row.toml === 'string' ? row.toml : '',
      }])),
    }),
  });
}

export const DUNGEON_ENTITY_DATA_MEMORY = defineLabSharedData({
  key: 'dungeon.entity-data',
  label: '当前地图实体数据',
  type: defineLabMemoryType('DungeonEntityDataView', (value): value is EntityDataView | null =>
    value === null || typeof value === 'object' && typeof (value as Partial<EntityDataView>).read === 'function'),
  create: () => null,
  inspect: view => view?.read() ?? { presetKey: null, entities: {} },
});
