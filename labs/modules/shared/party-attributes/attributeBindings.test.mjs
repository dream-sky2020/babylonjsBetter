import { parseAttributeDefinitions } from '../attribute-definitions/attributeDefinitions.ts';
import assert from 'node:assert/strict';
import test from 'node:test';
import preset from '../../../../config/uiPreviewPresets/party_attributes.json' with { type: 'json' };
import { runtimeView } from '../../../../core/ui-document/uiRuntimeView.ts';
import { attributeBindings } from './attributeBindings.ts';

const rules = parseAttributeDefinitions(`
[groups]
main = { name = "常规", order = 1, section = "general" }
battle = { name = "战斗", order = 2, section = "combat" }
[attributes]
strength = { name = "力量", group = "main", order = 1, visible = true, showWhenZero = false }
artisan = { name = "artisan", group = "main", order = 2, visible = true, showWhenZero = true }
"combat.frost.attack" = { name = "frost·攻击", group = "battle", order = 1, visible = true, showWhenZero = true }
`);

test('attributes resolve one selected character and preserve custom, nested and zero values', () => {
  const roster = [{ id: 'A', name: '甲' }, { id: 'B', name: '乙' }];
  const read = id => id === 'A' ? { strength: 15 } : { artisan: 0, combat: { frost: { attack: 12 } } };
  const first = attributeBindings(roster, '', read, rules);
  assert.equal(first.selectedId, 'A');
  assert.equal(first.bindings['attributes.general'][0].rows[0].value, '15');
  const selected = attributeBindings(roster, 'B', read, rules);
  assert.equal(selected.bindings['attributes.characters'][1].selected, true);
  assert.equal(selected.bindings['attributes.general'][0].rows[0].name, 'artisan');
  assert.equal(selected.bindings['attributes.general'][0].rows[0].value, '0');
  assert.equal(selected.bindings['attributes.combat'][0].rows[0].name, 'frost·攻击');
  const view = runtimeView(preset, selected.bindings);
  assert.deepEqual(view.warnings, []);
  assert.equal(view.document.nodes.roster.childIds.length, 2);
  assert.equal(view.document.nodes.combat.childIds.length, 1);
  assert.equal(attributeBindings(roster.slice(0, 1), 'B', read, rules).selectedId, 'A');
  const empty = attributeBindings([], 'A', () => assert.fail('empty roster'), rules);
  assert.equal(empty.selectedId, '');
  assert.equal(empty.bindings['attributes.generalEmpty'], true);
  assert.equal(empty.bindings['attributes.combatEmpty'], false);
});

test('configuration controls grouping, order, hidden paths and missing values', () => {
  const configured = structuredClone(rules);
  configured.attributes.strength.order = 4;
  configured.attributes.strength.name = '自定义力量';
  const read = () => ({ strength: 9, other: 5, combat: { frost: { attack: 7 } } });
  const show = () => attributeBindings([{ id: 'A', name: '甲' }], '', read, configured).bindings;
  assert.deepEqual(show()['attributes.general'].flatMap(group => group.rows).map(row => row.name), ['artisan', '自定义力量']);
  configured.attributes.strength.visible = false;
  configured.groups.battle.section = 'general';
  configured.groups.battle.order = 0;
  assert.deepEqual(show()['attributes.general'].flatMap(group => group.rows).map(row => row.value), ['7', '0']);
  assert.equal(show()['attributes.combat'].length, 0);
  assert.throws(() => parseAttributeDefinitions('[groups]\n[attributes]\nx={name="X",group="missing",order=1,visible=true,showWhenZero=true}'));
});

test('tabs preserve selection, group nested rows and omit empty groups', () => {
  const config = structuredClone(rules);
  config.groups.battle.name = 'frost';
  config.attributes.artisan.showWhenZero = false;
  const roster = [{ id: 'A', name: '甲' }, { id: 'B', name: '乙' }];
  const view = attributeBindings(roster, 'B', () => ({ combat: { frost: { attack: 8 } } }), config, 'combat');
  assert.equal(view.selectedId, 'B');
  assert.deepEqual(view.bindings['attributes.general'], []);
  assert.equal(view.bindings['attributes.generalEmpty'], false);
  const [group] = view.bindings['attributes.combat'];
  assert.equal(group.name, 'frost');
  assert.equal(group.rows[0].name, '攻击');
  const { document, warnings } = runtimeView(preset, view.bindings);
  assert.deepEqual(warnings, []);
  assert.equal(document.nodes.general.visible, false);
  assert.equal(document.nodes.combat.visible, true);
  assert.equal(document.nodes['combat-tab'].props.selected, true);
  const fields = Object.values(document.nodes).find(node => node.props.listSource === '$item.rows' && node.childIds.length);
  assert.equal(fields.childIds.length, 1);
});
