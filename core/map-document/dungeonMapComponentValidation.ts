import { componentRegistry } from '../entity/componentCatalog.ts';
import type { IComponent } from '../entity/entity.types.ts';
import { validateInteractionEvent, type IEventComponent } from '../entity/components/event.component.ts';
import { validateDungeonInteractionDocument } from '../dungeon-interaction/dungeonInteraction.validation.ts';
import { collectDungeonVariableTriggers } from '../dungeon-interaction/dungeonVariableTriggers.ts';
import { readDungeonEntityVisuals } from '../dungeon-visual-object/dungeonVisualDocument.ts';
import type { DungeonMapDocumentV2, DungeonMapDocumentValidationIssue } from './dungeonMapDocument.types.ts';

export type MapValidationPhase = 'edit' | 'save' | 'runtime';

// Document parsing owns topology, component identity and historical format upgrades.
// This pass checks the registered component contract without changing the document.
export function validateMapComponents(
  doc: DungeonMapDocumentV2,
  phase: MapValidationPhase,
): DungeonMapDocumentValidationIssue[] {
  const issues: DungeonMapDocumentValidationIssue[] = [];
  const owners = new Map(doc.entities.map((e) => [e.id, e]));
  for (const [kind, rows] of Object.entries(doc.components)) {
    const definition = componentRegistry.get(kind);
    const seen = new Set<string>();
    for (const [index, row] of rows.entries()) {
      const path = 'components.' + kind + '[' + index + ']';
      const report = (message: string) =>
        issues.push({
          code: 'component.definition',
          path,
          message: kind + ' / ' + row.entityId + ' / ' + row.id + '：' + message,
        });
      if (typeof row.id !== 'string' || !row.id.trim()) report('组件 ID 不能为空。');
      if (row.enabled !== undefined && typeof row.enabled !== 'boolean') report('enabled 必须为布尔值。');
      if (kind === 'spatial-attachment') {
        if (row.version !== 1) report('空间挂载仅支持版本 1。');
        continue;
      }
      // Preserve opaque extension components for round trips.
      if (!definition) continue;
      const owner = owners.get(row.entityId);
      const ownerType = owner?.entityType === 'dungeon-obstacle' ? 'obstacle' : owner?.entityType;
      if (!ownerType || !componentRegistry.canAttachTo(kind, ownerType)) report('组件不能挂载到该实体。');
      if (!definition.allowMultiple && seen.has(row.entityId)) report('同一实体不能重复挂载该组件。');
      seen.add(row.entityId);
      try {
        let component: IComponent = row;
        if (row.version !== definition.version) {
          if (
            !Number.isSafeInteger(row.version) ||
            row.version < 1 ||
            row.version > definition.version ||
            !definition.migrate
          ) {
            report('不支持版本 ' + row.version + '，当前版本为 ' + definition.version + '。');
            continue;
          }
          component = definition.migrate(structuredClone(row), row.version);
        }
        const errors =
          kind === 'event'
            ? validateInteractionEvent(component as IEventComponent, false)
            : definition.validate?.(component);
        for (const message of errors ?? []) report(message);
      } catch (error) {
        report(error instanceof Error ? error.message : String(error));
      }
    }
  }
  if (phase === 'edit' || issues.length) return issues;
  for (const message of validateDungeonInteractionDocument(doc, phase))
    issues.push({ code: 'interaction.definition', path: 'components.event', message });
  for (const issue of collectDungeonVariableTriggers(doc, true, phase === 'save').issues)
    issues.push({ code: 'interaction.variable-trigger', ...issue });
  for (const message of readDungeonEntityVisuals(doc).errors)
    issues.push({ code: 'visual.reference', path: 'components.visual-objects', message });
  return issues;
}
