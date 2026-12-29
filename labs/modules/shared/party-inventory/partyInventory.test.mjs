import { parseAttributeDefinitions } from '../attribute-definitions/attributeDefinitions.ts';
import { readFileSync } from 'node:fs';
import { parseItemDefinitions } from '../item-definitions/itemDefinitions.ts';
import assert from 'node:assert/strict';
import test from 'node:test';
import preset from '../../../../config/uiPreviewPresets/party_inventory.json' with { type: 'json' };
import { runtimeView } from '../../../../core/ui-document/uiRuntimeView.ts';
import { planFlow } from '../../../../core/ui-document/uiAutoLayout.ts';

import { inventoryPage } from './inventoryPage.ts';

test('shared inventory always has ten fixed slots and bounded row controls', () => {
  for (const length of [0, 1, 10, 11, 23]) {
    const entries = Array.from({ length }, (_, i) => [String(i), i + 1]);
    const inventory = Object.fromEntries(entries);
    const last = Math.max(0, Math.ceil(length / 2) - 5);
    for (const requested of [-5, 0, 1, 5, 6, 10]) {
      const { firstRow, bindings } = inventoryPage(inventory, requested, '3');
      assert.equal(firstRow, Math.min(last, Math.max(0, requested)));

      const filled = bindings['inventory.items'].filter(item => item.occupied);
      assert.deepEqual(filled.map(item => [item.key, Number(item.count)]), entries.slice(firstRow * 2, firstRow * 2 + 10));
      const { document, warnings } = runtimeView(preset, bindings);
      assert.deepEqual(warnings, []);
      assert.equal(document.nodes.empty.visible, !length);
      assert.equal(document.nodes['row-up'].props.interactable, firstRow > 0);
      assert.equal(document.nodes['row-down'].props.interactable, firstRow < last);
      const grid = document.nodes.items;
      const { boxes, extent } = planFlow(document, grid, grid.layout);
      assert.equal(boxes.size, 10);
      assert.equal(grid.props.viewport, 'visible');
      assert.ok(extent.height <= grid.layout.height);
      grid.childIds.forEach((id, i) => {
        const box = boxes.get(id);
        assert.equal(box.x, (i % 2) * (box.width + grid.props.gapX));
        assert.equal(box.y, Math.floor(i / 2) * (box.height + grid.props.gapY));
        for (const child of document.nodes[id].childIds) {
          const highlight = document.nodes[child].name === '选中高亮';
          assert.equal(document.nodes[child].visible, highlight ? filled[i]?.key === '3' : i < filled.length);
        }
      });
    }
  }
});

test('inventory resolves TOML names while preserving selection and unknown keys', () => {
  const definitions = parseItemDefinitions(readFileSync(new URL('../../../../core/combat/test-items.toml', import.meta.url), 'utf8'));
  const inventory = { potion: 3, antidote: 1, test_item_001: 2 };
  const { bindings } = inventoryPage(inventory, 0, 'potion', definitions);
  assert.deepEqual(bindings['inventory.items'].slice(0, 3).map(item => [item.key, item.name, item.selected]), [
    ['potion', '治疗药水', true], ['antidote', '解毒药', false], ['test_item_001', 'test_item_001', false],
  ]);
  assert.equal(preset.nodes['item-key'].bindings.text.source, '$item.name');
});

test('item details follow the selected key independently of the visible rows', () => {
  const definitions = parseItemDefinitions(readFileSync(new URL('../../../../core/combat/test-items.toml', import.meta.url), 'utf8'));
  const inventory = { potion: 3, ...Object.fromEntries(Array.from({length: 12}, (_, i) => ['test_' + i, 1])) };
  function details(key) {
    const { bindings } = inventoryPage(inventory, 1, key, definitions);
    return ['details-name','details-description'].map(id => bindings[preset.nodes[id].bindings.text.source]);
  }
  assert.deepEqual(details('potion'), ['治疗药水', '恢复血肉的药水。']);
  assert.deepEqual(details('test_0'), ['test_0', '暂无描述']);
  assert.deepEqual(details(''), ['请选择物品', '']);
  assert.deepEqual(details('antidote'), ['请选择物品', '']);
  assert.equal(inventory.potion, 3);
});

test('warehouse details show item bonuses without a character, then clear for other items', () => {
  const defs = parseItemDefinitions(readFileSync(new URL('../../../../core/combat/test-items.toml', import.meta.url), 'utf8'));
  const inventory = { siegeMaul: 2, potion: 1, ...Object.fromEntries(Array.from({ length: 10 }, (_, i) => ['test_' + i, 1])) };
  const rules = parseAttributeDefinitions(readFileSync(new URL('../../../../core/combat/test-attributes.toml', import.meta.url), 'utf8'));
  const details = key => inventoryPage(inventory, 1, key, defs, rules).bindings;
  const bindings = details('siegeMaul');
  const rows = bindings['inventory.statRows'];
  assert.deepEqual(rows.map(r => [r.name, r.bonus]), [
    ['速度', '-4'], ['血肉损失·攻击', '+55'], ['血肉损失·穿透', '+22'], ['血肉损失·命中', '-10'],
  ]);
  assert.equal(rows[0].bonusColor, '#ff8585');
  assert.equal(rows[1].bonusColor, '#74e6a2');
  assert.ok(rows.every(row => !row.change));
  const view = runtimeView(preset, bindings);
  assert.deepEqual(view.warnings, []);
  assert.equal(view.document.nodes['stat-list'].childIds.length, 4);
  assert.equal(view.document.nodes['stat-heading'].visible, true);
  for (const key of ['potion', 'test_0', '', 'missing']) {
    const cleared = runtimeView(preset, details(key)).document.nodes;
    assert.equal(cleared['stat-list'].childIds.length, 0);
    assert.equal(cleared['stat-heading'].visible, false);
  }
});
