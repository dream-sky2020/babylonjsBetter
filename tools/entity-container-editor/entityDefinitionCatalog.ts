import {
  EntityTypeRegistry,
  createEntity,
  type EntityTypeDefinition,
  type IEntity,
} from '@/core/entity';
import type { ISpatialBodyComponent } from '@/core/entity/components/spatial-body.component';
import type { ISpatialInteractionComponent } from '@/core/entity/components/spatial-interaction.component';

import { componentRegistry } from '../../core/entity/componentCatalog.ts';
export { componentRegistry };

const entityTypeModules = import.meta.glob('/core/entity/entity-types/*.entity-type.ts', {
  eager: true,
  import: 'entityTypeDefinition',
}) as Record<string, EntityTypeDefinition>;

export const entityTypeRegistry = new EntityTypeRegistry();
Object.values(entityTypeModules).forEach((definition) => entityTypeRegistry.register(definition));

export const componentDefinitions = componentRegistry.list();
export const entityTypeDefinitions = entityTypeRegistry.list();

export const createEntityFromDefinition = (definition: EntityTypeDefinition): IEntity => {
  const entity = createEntity(definition.label, definition.type);
  const componentTypes = [...new Set([
    ...(definition.defaultComponents ?? []),
    ...(definition.requiredComponents ?? []),
  ])];
  entity.components = componentTypes.flatMap((componentType) => {
    const componentDefinition = componentRegistry.get(componentType);
    return componentDefinition && componentRegistry.canAttachTo(componentType, entity.entityType)
      ? [componentDefinition.createDefault()]
      : [];
  });
  if (entity.entityType === 'dungeon-agent') {
    const body = entity.components.find(c => c.type === 'spatial-body') as ISpatialBodyComponent | undefined;
    if (body) body.mobility = 'movable';
    const interaction = entity.components.find(c => c.type === 'spatial-interaction') as ISpatialInteractionComponent | undefined;
    if (interaction) interaction.onPlayerPush = 'swap';
  }
  return entity;
};
