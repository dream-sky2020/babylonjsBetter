import { parseAttributeDefinitions } from '../attribute-definitions/attributeDefinitions.ts';
import { equipmentStats } from '../party-equipment/equipmentStats.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseCharacterDefinitions, readAttribute } from '../character-definitions/characterDefinitions.ts';
import { parseItemDefinitions } from '../item-definitions/itemDefinitions.ts';
import { initializeCharacters, readPartyCharacters, isPartyRoster } from './partyCharacters.ts';
import { equipItem, unequipItem } from '../party-equipment/equipItem.ts';
import { effectiveAttributes } from './effectiveAttributes.ts';

const source = file => readFileSync(new URL('../../../../core/combat/' + file, import.meta.url), 'utf8');
const definitions = parseCharacterDefinitions(source('test-characters.toml'));
const rules = parseAttributeDefinitions(source('test-attributes.toml'));
const items = parseItemDefinitions(source('test-items.toml'));
const roster = readPartyCharacters(source('test-teams.toml'), 'player');
const [a, b] = initializeCharacters(roster, definitions);

test('character templates initialize separate party records and preserve saved sparse attributes', () => {
  assert.equal(a.statuses.fleshLoss.shield, 10);
  assert.equal(readAttribute(a.attributes, 'defaultActions', 'normal'), 1);
  assert.equal(readAttribute(b.attributes, 'combat', 'unknown', 'attack'), 0);
  assert.equal(readAttribute({}, 'constructor'), 0);
  const [restored] = initializeCharacters([{ ...a, attributes: { custom: 0 } }], definitions);
  assert.deepEqual(restored.attributes, { custom: 0 });
  assert.notEqual(a.attributes, definitions.A.attributes);
  assert.ok(isPartyRoster([a, b]));
  assert.ok(!isPartyRoster([{ ...a, attributes: { bad: Infinity } }]));
  assert.throws(() => parseCharacterDefinitions('[characters.A]\nname="A"\nattributes={speed="fast"}'));
});

test('new stats appear only while equipped and do not alter the character base', () => {
  assert.equal(readAttribute(b.attributes, 'precision'), 0);
  const sword = equipItem(b, { ironSword: 1 }, items, 'hand01', 'ironSword');
  const values = effectiveAttributes(sword.character, items);
  assert.equal(values.precision, 1);
  assert.equal(values.strength, b.attributes.strength + 2);
  assert.equal(values.combat.baseCritical.attack, 3);
  assert.equal(values.combat.fleshLoss.penetration, 5);
  assert.equal(b.attributes.precision, undefined);
  const removed = unequipItem(sword.character, sword.inventory, 'hand01');
  assert.deepEqual(effectiveAttributes(removed.character, items), b.attributes);
});

test('linked slots apply one bonus, inactive slots disable it and independent copies stack', () => {
  const { character } = equipItem(a, { greatSword: 1 }, items, 'hand02', 'greatSword');
  const values = effectiveAttributes(character, items);
  assert.equal(values.combat.fleshLoss.attack, 40);
  assert.equal(values.combat.fleshLoss.accuracy, 5);
  const equipmentSlots = a.equipmentSlots.map(slot => slot.id === 'hand01' ? { ...slot, canActivate: false } : slot);
  assert.deepEqual(effectiveAttributes({ ...character, equipmentSlots }, items), a.attributes);
  const rings = { ...a, equipment: { ring01: 'powerRing', ring02: 'powerRing' } };
  assert.equal(effectiveAttributes(rings, items).strength, 20);
  assert.equal(effectiveAttributes(rings, items).constitution, 14);
});

test('preview separates item bonuses from actual changes and keeps the party untouched', () => {
  const sword = equipItem(a, { greatSword: 1, ironSword: 1 }, items, 'hand01', 'greatSword');
  const snapshot = structuredClone(sword);
  const rows = equipmentStats(sword.character, sword.inventory, items, 'hand02', 'ironSword', 'equip', rules);
  const attack = rows.find(row => row.name === '血肉损失·攻击');
  assert.equal(attack.bonus, '+15');
  assert.equal(attack.change, '40 → 25');
  assert.notEqual(attack.color, attack.bonusColor);
  const accuracy = rows.find(row => row.name === '血肉损失·命中');
  assert.equal(accuracy.change, '5 → 10');
  assert.equal(accuracy.color, attack.bonusColor);
  const removed = equipmentStats(sword.character, sword.inventory, items, 'hand02', 'greatSword', 'unequip', rules);
  assert.equal(removed.find(row => row.name === attack.name).change, '40 → 10');
  assert.deepEqual(structuredClone(sword), snapshot);
  const first = equipmentStats(b, { ironSword: 1 }, items, 'hand01', 'ironSword', 'equip', rules);
  assert.equal(first.find(row => row.name === '精密').change, '0 → 1');
});
