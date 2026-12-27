import type { EntityTypeDefinition } from '../entity.types';

export const entityTypeDefinition: EntityTypeDefinition = {
  type: 'tile',
  label: '格子实体',
  description: '挂载在格子上的机关、角色或物件。',
  labAppearance: { color: '#4ade80' },
  allowedContainers: ['tile'],
  batch: { scope: 'same-kind', create: true, delete: true },
  defaultComponents: ['state', 'visual'],
  allowMultiplePerContainer: true,
};
