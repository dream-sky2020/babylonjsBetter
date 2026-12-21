import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { parseUiDocument } from './uiDocument.ts';
import { resolveUiNodeLayout } from './uiDocument.layout.ts';
import { resolveUiPresentation, resolveUiTextureScale } from './uiDocument.presentation.ts';

const preset = (key: string) => parseUiDocument(JSON.parse(readFileSync(
  new URL(`../../config/uiPreviewPresets/${key}.json`, import.meta.url), 'utf8',
)));

test('omitted display mode retains centered fit and the existing top-left size cap', () => {
  const source = preset('dungeon_hud_demo');
  const fit = resolveUiPresentation(source, { width: 960, height: 720 });
  assert.equal(fit.document, source);
  assert.deepEqual([fit.scale, fit.left, fit.top], [.75, 0, 90]);
  const anchored = resolveUiPresentation(source, { width: 1920, height: 1080 }, { anchor: 'top-left' });
  assert.deepEqual([anchored.scale, anchored.left, anchored.top], [1, 0, 0]);
});

test('viewport mode reflows anchors, preserving fixed sizes and the saved design canvas', () => {
  const source = preset('dungeon_hud_demo');
  const resized = resolveUiPresentation(source, { width: 490, height: 677 }, { displayMode: 'viewport' });
  assert.equal(resized.scale, 1);
  assert.equal(resolveUiNodeLayout(resized.document, 'next')?.layout.width, 190);
  assert.deepEqual(resolveUiNodeLayout(resized.document, 'bottom-panel')?.layout,
    { mode: 'absolute', x: 48, y: 509, width: 394, height: 144, zIndex: 0 });
  assert.deepEqual([source.canvas.width, source.canvas.height], [1280, 720]);
});

test('viewport mode uses safe-area anchors and aligns the overlay origin and textures on a fractional DPR', () => {
  const source = preset('dungeon_minimap');
  source.canvas.safeArea = { top: 12, right: 20, bottom: 0, left: 0 };
  const presentation = resolveUiPresentation(source, { width: 960, height: 540, left: 20.3, top: 11.2 },
    { displayMode: 'viewport', devicePixelRatio: 1.5 });
  assert.equal(resolveUiNodeLayout(presentation.document, 'minimap')?.layout.x, 540);
  assert.equal(resolveUiNodeLayout(presentation.document, 'minimap')?.layout.y, 28);
  assert.equal(Math.round((20.3 + presentation.left) * 1.5 * 1e6) / 1e6, 30);
  assert.equal(Math.round((11.2 + presentation.top) * 1.5 * 1e6) / 1e6, 17);
  assert.equal(resolveUiTextureScale(1, presentation.pixelRatio) * 1.5, 2);
  assert.equal(resolveUiTextureScale(1.5), 1.5);
});

test('top and bottom dialogue frames mirror while their actions stay below the text', () => {
  const pairs = [
    ['default_dialogue_ui', 'top_dialogue_ui'],
    ['dialogue_test_ui', 'top_dialogue_portrait_left_ui'],
    ['dialogue_portrait_right_ui', 'top_dialogue_portrait_right_ui'],
  ];
  for (const [bottomKey, topKey] of pairs) {
    const bottom = preset(bottomKey), top = preset(topKey);
    assert.deepEqual(top.canvas, bottom.canvas);
    assert.deepEqual(top.rootIds, bottom.rootIds);
    assert.deepEqual(top.previewContext, bottom.previewContext);
    for (const [id, node] of Object.entries(bottom.nodes)) {
      const original = resolveUiNodeLayout(bottom, id)!.layout;
      const mirrored = resolveUiNodeLayout(top, id)!.layout;
      const referenceId = node.type === 'dialogue-actions' ? 'dialogue-panel' : node.parentId;
      const expectedY = referenceId
        ? resolveUiNodeLayout(top, referenceId)!.layout.y + original.y - resolveUiNodeLayout(bottom, referenceId)!.layout.y
        : bottom.canvas.height - original.y - original.height;
      assert.deepEqual(mirrored, { ...original, y: expectedY }, topKey + '/' + id);
      assert.equal(top.nodes[id].type, node.type);
      assert.deepEqual(top.nodes[id].bindings, node.bindings);
      const props = { ...node.props };
      if (node.type === 'dialogue-actions') {
        const topPanel = resolveUiNodeLayout(top, 'dialogue-panel')!.layout;
        const bottomPanel = resolveUiNodeLayout(bottom, 'dialogue-panel')!.layout;
        const choicesTop = mirrored.y - Number(top.nodes[id].props.choicesAbove);
        const choicesBottom = original.y + original.height - Number(props.choicesAbove);
        assert.equal(choicesTop - (topPanel.y + topPanel.height), bottomPanel.y - choicesBottom);
        props.choicesAbove = top.nodes[id].props.choicesAbove;
      }
      if (node.type === 'dialogue-box') props.verticalAlign = 'bottom';
      assert.deepEqual(top.nodes[id].props, props);
    }
  }
});

test('every portrait dialogue preset places the bound label above its portrait', () => {
  const keys = [
    'dialogue_test_ui', 'dialogue_portrait_right_ui', 'top_dialogue_portrait_left_ui', 'top_dialogue_portrait_right_ui',
    'centered_dialogue_portrait_left_ui', 'centered_dialogue_portrait_right_ui',
    'actor_bubble_dialogue_portrait_left_ui', 'actor_bubble_dialogue_portrait_right_ui',
  ];
  for (const key of keys) {
    const document = preset(key);
    const portrait = Object.values(document.nodes).find(node => node.type === 'portrait')!;
    const label = document.nodes['speaker-name'];
    assert.equal(label.bindings?.text?.source, 'dialogue.label', key);
    assert.equal(label.parentId, portrait.parentId, key);
    const labelBox = resolveUiNodeLayout(document, label)!.layout;
    const portraitBox = resolveUiNodeLayout(document, portrait)!.layout;
    assert.equal(labelBox.x, portraitBox.x, key);
    assert.equal(labelBox.width, portraitBox.width, key);
    assert.ok(labelBox.y + labelBox.height < portraitBox.y, key);
    const button = resolveUiNodeLayout(document, 'dialogue-actions')!;
    const { x, y, width, height } = resolveUiNodeLayout(document, 'portrait-stack')!.layout;
    const a = button.layout;
    assert.ok(a.x >= x + width || a.x + a.width <= x || a.y >= y + height || a.y + a.height <= y, key);
  }
});
