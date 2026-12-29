import { parse } from 'smol-toml';

type Group = { name: string; section: 'general' | 'combat'; order: number };
type Rule = { name: string; group: string; order: number; visible: boolean; showWhenZero: boolean };
export type AttributeDefinitions = {
  groups: Record<string, Group>;
  attributes: Record<string, Rule>;
};

function table(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
    && (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null);
}

function named(value: unknown): value is Record<string, unknown> {
  return table(value) && typeof value.name === 'string' && !!value.name.trim() && Number.isSafeInteger(value.order);
}

export function isAttributeDefinitions(value: unknown): value is AttributeDefinitions {
  if (!table(value)) return false;
  const { groups, attributes } = value;
  return table(groups) && table(attributes)
    && Object.entries(groups).every(([id, group]) => id.trim() && named(group)
      && (group.section === 'general' || group.section === 'combat'))
    && Object.entries(attributes).every(([key, rule]) => key.split('.').every(part => part.trim())
      && named(rule) && typeof rule.group === 'string' && Object.hasOwn(groups, rule.group)
      && typeof rule.visible === 'boolean' && typeof rule.showWhenZero === 'boolean');
}

export function parseAttributeDefinitions(source: string): AttributeDefinitions {
  const data = parse(source);
  if (!isAttributeDefinitions(data)) throw new Error('请检查属性定义的分组、名称、顺序和显示规则。');
  return data;
}

export function visibleAttributes({ groups, attributes }: AttributeDefinitions) {
  return Object.entries(attributes).filter(([, rule]) => rule.visible)
    .sort(([a, x], [b, y]) => groups[x.group].order - groups[y.group].order
      || x.group.localeCompare(y.group) || x.order - y.order || a.localeCompare(b))
    .map(([id, rule]) => ({ ...rule, id, path: id.split('.'), section: groups[rule.group].section }));
}
