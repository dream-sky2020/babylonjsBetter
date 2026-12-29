import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { parseItemDefinitions } from '../item-definitions/itemDefinitions.ts';
import { parseCharacterDefinitions } from '../character-definitions/characterDefinitions.ts';
import { initializeCharacters, readPartyCharacters } from '../party-data/partyCharacters.ts';
import { equipItem, unequipItem } from './equipItem.ts';

const source = name => readFileSync(new URL('../../../../core/combat/' + name, import.meta.url), 'utf8');
const definitions = parseItemDefinitions(source('test-items.toml'));
const [a, , c] = initializeCharacters(readPartyCharacters(source('test-teams.toml'), 'player'), parseCharacterDefinitions(source('test-characters.toml')));

test('equipment filters by slot types and counts, and swaps a linked group once', () => {
  const inventory = { greatSword: 1, ironSword: 1, powerRing: 2 };
  assert.equal(equipItem(c, inventory, definitions, 'hand01', 'greatSword'), undefined);
  assert.equal(equipItem(a, inventory, definitions, 'hand01', 'powerRing'), undefined);
  const sword = equipItem(a, inventory, definitions, 'hand01', 'greatSword');
  assert.deepEqual(sword.character.equipment, { hand01: 'greatSword', hand02: 'greatSword' });
  assert.deepEqual(sword.character.equipmentLinks, { hand02: 'hand01' });
  assert.deepEqual(sword.inventory, { ironSword: 1, powerRing: 2 });
  const changed = equipItem(sword.character, sword.inventory, definitions, 'hand02', 'ironSword');
  assert.deepEqual(changed.character.equipment, { hand02: 'ironSword' });
  assert.deepEqual(changed.character.equipmentLinks, {});
  assert.deepEqual(changed.inventory, { greatSword: 1, powerRing: 2 });
  const ring = equipItem(changed.character, changed.inventory, definitions, 'ring01', 'powerRing');
  const rings = equipItem(ring.character, ring.inventory, definitions, 'ring02', 'powerRing');
  const unchanged = equipItem(rings.character, { ...rings.inventory, powerRing: 1 }, definitions, 'ring01', 'powerRing');
  assert.equal(unchanged.character.equipment.ring02, 'powerRing');
  assert.deepEqual(inventory, { greatSword: 1, ironSword: 1, powerRing: 2 });
});

test('either hand releases one sword, and a locked hand blocks the entire group', () => {
  const sword = equipItem(a, { greatSword: 2 }, definitions, 'hand01', 'greatSword');
  for (const hand of ['hand01', 'hand02']) {
    const result = unequipItem(sword.character, sword.inventory, hand);
    assert.deepEqual(result.inventory, { greatSword: 2 });
    assert.deepEqual(result.character.equipment, {});
    assert.deepEqual(result.character.equipmentLinks, {});
    assert.equal(unequipItem(result.character, result.inventory, hand), undefined);
    for (const lockedId of ['hand01', 'hand02']) {
      const locked = structuredClone(sword.character);
      locked.equipmentSlots.find(slot => slot.id === lockedId).canUnequip = false;
      assert.equal(unequipItem(locked, sword.inventory, hand), undefined);
      assert.equal(equipItem(locked, { ironSword: 1 }, definitions, hand, 'ironSword'), undefined);
    }
  }
  assert.deepEqual(sword.inventory, { greatSword: 1 });
});

test('unequipping one ring leaves another copy in its own slot', () => {
  const character = { ...a, equipment: { ring01: 'powerRing', ring02: 'powerRing' } };
  const result = unequipItem(character, {}, 'ring02');
  assert.deepEqual(result.character.equipment, { ring01: 'powerRing' });
  assert.deepEqual(result.inventory, { powerRing: 1 });
});

test('compatible gear can be equipped with no character attributes', () => {
  const character = { ...a, attributes: {} };
  const hammer = equipItem(character, { siegeMaul: 1, starStaff: 1 }, definitions, 'hand01', 'siegeMaul');
  assert.deepEqual(hammer.character.equipment, { hand01: 'siegeMaul', hand02: 'siegeMaul' });
  const staff = equipItem(hammer.character, hammer.inventory, definitions, 'hand02', 'starStaff');
  assert.deepEqual(staff.character.equipment, { hand02: 'starStaff' });
  assert.deepEqual(staff.inventory, { siegeMaul: 1 });
  assert.ok(equipItem({ ...c, attributes: {} }, { oracleCrown: 1 }, definitions, 'head01', 'oracleCrown'));
});
