import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { parseDialogueEditorDocument, encodeDialogueEditorDocument } from '../dialogue-map/dialogueMap.ts';
import { compileDialogueEditorDocument } from '../dialogue-map/dialogueCompiler.ts';
import { resolveDialoguePresentationLayout } from '../dialogue-preview/dialoguePresentationLayout.ts';
import { dialoguePortraitSourceRect } from '../dialogue-map/dialoguePortrait.ts';
import type { CompiledDialogue } from '../dialogue-map/dialogueCompiler.ts';
import { DialogueSession } from './DialogueSession.ts';

function program(): CompiledDialogue {
  return { version: 1, presetKey: 'test', entryNodeId: 'hello', instructions: {
    hello: { id: 'hello', kind: 'choice', routes: { yes: 'end' }, labels: {},
      lines: [{ id: 'a', label: '向导', text: '第一句' }, { id: 'b', label: '向导', text: '第二句' }],
      choices: [{ id: 'yes', text: '继续交谈' }, { id: 'leave', text: '离开' }] },
    end: { id: 'end', kind: 'choice', routes: {}, labels: {}, lines: [{ id: 'c', label: '向导', text: '结束' }], choices: [] },
  } };
}
test('dialogue advances lines, exposes choices only after the final line, and follows the chosen branch', () => {
  const session = new DialogueSession(); session.start(program());
  assert.equal(session.inspect().text, '第一句'); assert.deepEqual(session.inspect().choices, []);
  assert.throws(() => session.choose('yes'));
  session.next(); assert.equal(session.inspect().text, '第二句'); assert.equal(session.inspect().choices.length, 2);
  assert.equal(session.next(), false, 'continue must not silently select a branch');
  assert.throws(() => session.choose('unknown')); assert.equal(session.inspect().nodeId, 'hello');
  session.choose('yes'); assert.equal(session.inspect().text, '结束');
  session.next(); assert.equal(session.inspect().status, 'ended'); assert.equal(session.next(), false);
});
test('unconnected choice ends, cancellation is explicit, restart uses an isolated program snapshot', () => {
  const session = new DialogueSession(), source = program(); session.start(source);
  (source.instructions.hello as { lines: { text: string }[] }).lines[0].text = '外部修改';
  assert.equal(session.inspect().text, '第一句');
  session.next(); session.choose('leave'); assert.equal(session.inspect().status, 'ended');
  session.start(program()); session.cancel(); assert.equal(session.inspect().status, 'cancelled');
  session.start(program()); assert.equal(session.inspect().status, 'playing');
  const view = session.inspect(); view.choices.push({ id: 'fake', text: 'fake' }); assert.equal(session.inspect().choices.length, 0);
});
test('unsupported reachable instructions fail before replacing an existing session', () => {
  const session = new DialogueSession(); session.start(program());
  const bad = program(); bad.instructions.end = { id: 'end', kind: 'event', mode: 'send', events: [], routes: {}, labels: {} };
  assert.throws(() => session.start(bad), /剧情事件/); assert.equal(session.inspect().text, '第一句');
  assert.throws(() => session.start({ ...program(), entryNodeId: 'missing' }), /入口/);
});

test('text variables read once per line and refresh on advance', () => {
  const source = program();
  source.textVariables = { 次数: { key: 'counter', path: [] } };
  const hello = source.instructions.hello;
  assert.ok(hello.kind === 'choice');
  hello.lines[0].text = '{次数}/{次数}，{{次数}}';
  hello.lines[1].text = '{次数}，{未绑定}';
  let value = 1, reads = 0;
  const missing: string[] = [];
  const session = new DialogueSession();
  session.start(source, undefined, binding => {
    assert.equal(binding.key, 'counter'); reads++; return value;
  }, name => missing.push(name));
  assert.equal(session.inspect().text, '1/1，{次数}');
  value = 2;
  assert.equal(session.inspect().text, '1/1，{次数}');
  assert.equal(reads, 1);
  session.next();
  assert.equal(session.inspect().text, '2，—');
  assert.equal(reads, 2);
  assert.deepEqual(missing, ['未绑定']);
});

test('portrait test preset survives storage and switches, clears and restores crops during playback', () => {
  const raw = JSON.parse(readFileSync(new URL('../../config/dialogueMapPresets/dialogue_portrait_test.json', import.meta.url), 'utf8'));
  const document = parseDialogueEditorDocument(raw);
  const saved = encodeDialogueEditorDocument(document);
  assert.deepEqual(parseDialogueEditorDocument(saved), document);
  const nodes = saved.graph.nodes;
  assert.equal(nodes.start.kind, 'choice');
  const rawLine = nodes.start.lines[nodes.start.lineOrder[0]];
  const crop = rawLine.portrait!.crop!;
  assert.deepEqual(dialoguePortraitSourceRect(crop, 3993, 1241), crop);
  assert.equal(dialoguePortraitSourceRect(crop, 20, 20), undefined);
  assert.deepEqual(dialoguePortraitSourceRect(undefined, 3993, 1241), { x: 0, y: 0, width: 3993, height: 1241 });
  const invalid = structuredClone(saved);
  const invalidNode = invalid.graph.nodes.start;
  assert.equal(invalidNode.kind, 'choice');
  invalidNode.lines[invalidNode.lineOrder[0]].portrait!.crop!.width = 0;
  assert.throws(() => parseDialogueEditorDocument(invalid), /取图范围/);
  const invalidSide = JSON.parse(JSON.stringify(saved));
  invalidSide.graph.nodes.start.lines[nodes.start.lineOrder[0]].portrait.side = 'center';
  assert.throws(() => parseDialogueEditorDocument(invalidSide), /位置/);

  const { program } = compileDialogueEditorDocument(document, 'start');
  assert.ok(program);
  const session = new DialogueSession();
  const first = session.start(program);
  assert.equal(first.portrait?.crop?.x, 36);
  assert.equal(first.portrait?.side, undefined);
  first.portrait!.crop!.x = 0;
  assert.equal(session.inspect().portrait?.crop?.x, 36);
  assert.ok(session.next());
  assert.equal(session.inspect().portrait?.crop?.x, 620);
  assert.equal(session.inspect().portrait?.side, 'right');
  assert.ok(session.next());
  assert.equal(session.inspect().portrait, undefined);
  assert.ok(session.next());
  assert.equal(session.inspect().portrait?.crop?.x, 1181);
  assert.equal(session.inspect().portrait?.side, 'left');
  session.cancel();
  assert.equal(session.inspect().portrait, undefined);
});

test('mixed presentation is preserved in storage and follows the active line through a choice', () => {
  const raw = JSON.parse(readFileSync(new URL('../../config/dialogueMapPresets/dialogue_presentation_test.json', import.meta.url), 'utf8'));
  const document = parseDialogueEditorDocument(raw);
  assert.deepEqual(parseDialogueEditorDocument(encodeDialogueEditorDocument(document)), document);
  const { program } = compileDialogueEditorDocument(document, 'start');
  assert.ok(program);
  const session = new DialogueSession();
  session.start(program);
  const groups = [
    ['actor-bubble', 'actor_bubble_dialogue_ui', 'actor_bubble_dialogue_portrait_left_ui', 'actor_bubble_dialogue_portrait_right_ui'],
    ['top', 'top_dialogue_ui', 'top_dialogue_portrait_left_ui', 'top_dialogue_portrait_right_ui'],
    ['centered', 'centered_dialogue_ui', 'centered_dialogue_portrait_left_ui', 'centered_dialogue_portrait_right_ui'],
    ['bottom', 'default_dialogue_ui', 'dialogue_test_ui', 'dialogue_portrait_right_ui'],
  ] as const;
  let count = 0;
  for (const [kind, ...presets] of groups) {
    for (const [index, preset] of presets.entries()) {
      if (count) assert.ok(session.next());
      count++;
      const playback = session.inspect();
      assert.equal(playback.presentation?.kind, kind);
      if (playback.presentation?.kind === 'actor-bubble') assert.deepEqual(playback.presentation.anchor, { kind: 'interaction-target' });
      assert.equal(playback.portrait?.side, [undefined, 'left', 'right'][index]);
      assert.equal(resolveDialoguePresentationLayout('default_dialogue_ui', playback).presetKey, preset);
      assert.equal(playback.choices.length, count === 12 ? 2 : 0);
    }
  }
  assert.equal(count, 12);
  assert.equal(session.next(), false);
  session.choose('port:start:repeat');
  assert.equal(session.inspect().presentation, undefined);
  session.choose('port:again:next');
  assert.equal(session.inspect().presentation?.kind, 'actor-bubble');
  session.cancel();
  assert.equal(session.inspect().presentation, undefined);
});

test('visuals round-trip and apply per-line changes without losing existing instances', () => {
  const raw = JSON.parse(readFileSync(new URL('../../config/dialogueMapPresets/dialogue_visuals_test.json', import.meta.url), 'utf8'));
  const document = parseDialogueEditorDocument(raw);
  assert.deepEqual(parseDialogueEditorDocument(encodeDialogueEditorDocument(document)), document);
  const invalid = structuredClone(raw);
  invalid.graph.nodes.start.lines['line:start:2'].visuals.characters.dragon.scale = 0;
  assert.throws(() => parseDialogueEditorDocument(invalid), /演出/);
  const result = compileDialogueEditorDocument(document, 'start');
  assert.ok(result.program);
  const session = new DialogueSession();
  const program = result.program;
  assert.deepEqual(session.start(program).visuals!.illustration, { src: 'resources/测试用cg用例.png', fit: 'cover' });
  session.next();
  const entrance = session.inspect().visuals!;
  assert.deepEqual(Object.keys(entrance.characters), ['dragon', 'boy']);
  assert.equal(entrance.characters.dragon.src, 'resources/龙猫立绘.png');
  assert.equal(entrance.characters.boy.src, 'resources/主角立绘.png');
  assert.deepEqual(dialoguePortraitSourceRect(entrance.characters.dragon.crop ?? undefined, 2907, 1444),
    { x: 0, y: 0, width: 1426, height: 1444 });
  assert.deepEqual(dialoguePortraitSourceRect(entrance.characters.boy.crop ?? undefined, 4181, 2393),
    { x: 0, y: 0, width: 1999, height: 2380 });
  session.next();
  assert.deepEqual(session.inspect().visuals, entrance);
  session.next();
  const moved = session.inspect().visuals!;
  assert.deepEqual(moved.characters.dragon, entrance.characters.dragon);
  assert.equal(moved.characters.boy.src, entrance.characters.boy.src);
  assert.equal(moved.characters.boy.layout?.anchor?.[0], .48);
  assert.equal(moved.characters.boy.zIndex, 3);
  session.next();
  const turned = session.inspect().visuals!.characters.dragon;
  assert.equal(turned.src, entrance.characters.dragon.src);
  assert.deepEqual(dialoguePortraitSourceRect(turned.crop ?? undefined, 2907, 1444),
    { x: 1522, y: 0, width: 1385, height: 1444 });
  session.next();
  assert.deepEqual(Object.keys(session.inspect().visuals!.characters), ['dragon']);
  session.next();
  assert.deepEqual(session.inspect().visuals!.characters, {});
  assert.deepEqual(session.inspect().visuals!.illustration, { src: 'resources/测试用cg用例.png', fit: 'contain' });
  session.next();
  assert.equal(session.inspect().visuals!.illustration, null);
  session.next();
  assert.equal(session.inspect().visuals, undefined);
  assert.deepEqual(session.start(program).visuals!.characters, {});
  session.cancel();
  assert.equal(session.inspect().visuals, undefined);
});
