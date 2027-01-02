import type { DungeonMapDocumentV2 } from '../../core/map-document/dungeonMapDocument.types.ts';
import { validateMapComponents } from '../../core/map-document/dungeonMapComponentValidation.ts';
import { regularGrid } from '../../core/map-document/dungeonMapDocument.regular.ts';
import { DUNGEON_PLAYER_TARGET_ID } from '../../core/dungeon-interaction/dungeonActorAction.ts';
import type { ServiceInteractionAction } from '../../core/entity/components/event.component.ts';
import { serviceErrors, type ServiceDescription } from './serviceActions.ts';
import dungeon from '../modules/dungeon/dungeon-map-loader/dungeon.service-actions.ts';
import effects from '../modules/shared/skill-effect/skillEffect.service-actions.ts';

// Native Node and Vite both import the data-only declarations. No Lab or game objects are started.
export const mapServices = new Map<string, ServiceDescription>(Object.entries({ ...dungeon, ...effects }));

export function validateMapForSave(doc: DungeonMapDocumentV2) {
  const issues = validateMapComponents(doc, 'save');
  if (issues.length) return issues;
  const entities = new Map(doc.entities.map((e) => [e.id, e]));
  const tiles = regularGrid(doc.grid)?.indexes.tileIndexById;
  for (const kind of ['event', 'variable-trigger']) {
    for (const [index, row] of (doc.components[kind] ?? []).entries()) {
      if (row.enabled === false || entities.get(row.entityId)?.enabled === false) continue;
      const action = row.action as ServiceInteractionAction | undefined;
      if (action?.type !== 'service') continue;
      const spec = mapServices.get(action.commandId);
      // Custom service handlers are resolved by the active runtime.
      if (!spec) continue;
      const errors = serviceErrors(spec, action.parameters ?? {}, (field, id) => {
        if (field === 'tile') return tiles ? tiles.has(id) : doc.grid.tileIds.includes(id);
        if (field === 'actor' && id === DUNGEON_PLAYER_TARGET_ID) return true;
        const entity = entities.get(id);
        return (
          !!entity && entity.enabled !== false && (field === 'entity' || entity.entityType === 'dungeon-agent')
        );
      });
      for (const error of errors)
        issues.push({
          code: 'service.parameters',
          path: 'components.' + kind + '[' + index + '].action.parameters',
          message: row.id + ' / ' + action.commandId + '：' + error,
        });
    }
  }
  return issues;
}
