import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { createDialogueEditorDocument, createDialogueEditorNode, connectDialogueNodes, dialogueNodeInputPortId, encodeDialogueEditorDocument, parseDialogueEditorDocument, validateDialogueEditorDocument, cloneDialogueEditorDocument, resolveDialogueEditorSelection } from './dialogueMap.ts';
import { compileDialogueEditorDocument } from './dialogueCompiler.ts';
import { computeDialogueNodeLayout } from './dialogueNodeLayout.ts';
import { formatDialogueDataText } from './dialogueDataText.ts';
import { bindDialogueInputs, readDialogueBinding } from './dialogueInputs.ts';
import { compileDialogueFormula, evaluateDialogueFormula } from './dialogueFormula.ts';
import { renderDialogueText } from './dialogueText.ts';
import { dialogueRuleCatalog } from '../../labs/standalone/dialogue-map-canvas-lab/dialogueRuleCatalog.ts';

const preset = () => parseDialogueEditorDocument(JSON.parse(readFileSync(new URL('../../config/dialogueMapPresets/village_gate.json', import.meta.url), 'utf8')));
test('legacy dialogue labels are preserved and saved as label', () => {
  const saved = encodeDialogueEditorDocument(createDialogueEditorDocument('demo', 'Demo'));
  const node = saved.graph.nodes.start;
  if (node.kind !== 'choice') throw new Error('expected a dialogue card');
  const id = node.lineOrder[0];
  const legacy = { id, speaker: '中央广播', text: '请留在原地。' };
  const read = (line: object) => parseDialogueEditorDocument({
    ...saved, graph: { ...saved.graph, nodes: { start: { ...node, lines: { [id]: line } } } },
  });

  const document = read(legacy);
  assert.deepEqual(document.graph.nodes.get('start')?.lines.get(id), { id, label: '中央广播', text: legacy.text });
  const roundTrip = encodeDialogueEditorDocument(document).graph.nodes.start;
  assert.equal(roundTrip.kind, 'choice');
  assert.deepEqual(roundTrip.lines[id], { id, label: '中央广播', text: legacy.text });
  assert.equal(read({ ...legacy, label: '' }).graph.nodes.get('start')?.lines.get(id)?.label, '');
  assert.throws(() => read({ ...legacy, label: null }), /字段必须是字符串/);
});

test('a data card keeps literal text and never participates in dialogue flow', () => {
  const document = createDialogueEditorDocument('data', 'Data');
  const card = createDialogueEditorNode('notes', { x: 48, y: 96 }, 'data');
  if (card.kind !== 'data') throw new Error('expected a data card');
  card.text = '{literal}\n  indented';
  document.graph.nodes.set(card.id, card);

  const saved = encodeDialogueEditorDocument(document);
  const stored = saved.graph.nodes.notes;
  assert.equal(stored.kind, 'data');
  assert.ok(!('inputs' in stored) && !('outputs' in stored) && !('lines' in stored));
  const restored = parseDialogueEditorDocument(saved);
  assert.deepEqual(restored.graph.nodes.get(card.id), card);
  const layout = computeDialogueNodeLayout(card, undefined, text => text.length * 5);
  assert.deepEqual(layout.lineRows.get('data:notes')?.textBlocks?.map(block => block.lines), [['{literal}', '  indented']]);
  assert.equal(layout.inputAnchors.size + layout.outputAnchors.size, 0);

  const result = compileDialogueEditorDocument(restored, 'start');
  assert.ok(result.program);
  assert.deepEqual(Object.keys(result.program.instructions), ['start']);
  assert.ok(result.issues.every(issue => issue.nodeId !== 'notes'));
  assert.equal(compileDialogueEditorDocument(restored, 'notes').program, undefined);
  const from = { nodeId: 'start', portId: restored.graph.nodes.get('start')!.outputOrder[0] };
  const to = { nodeId: 'notes', portId: 'invalid' };
  assert.throws(() => connectDialogueNodes(restored, from, to), /不能连线/);
  saved.graph.edges.invalid = { id: 'invalid', from, to };
  assert.throws(() => parseDialogueEditorDocument(saved), /不能连线/);
});
test('data render modes survive storage and format JSON without changing the source', () => {
  const document = createDialogueEditorDocument('data', 'Data');
  const card = createDialogueEditorNode('status', { x: 0, y: 0 }, 'data');
  if (card.kind !== 'data') throw new Error('expected a data card');
  card.text = '{hp:"67", "note":"{raw:1}", status:{ok:true}}';
  card.renderMode = 'json';
  document.graph.nodes.set(card.id, card);
  const restored = parseDialogueEditorDocument(encodeDialogueEditorDocument(document)).graph.nodes.get(card.id);
  assert.deepEqual(restored, card);
  const layout = computeDialogueNodeLayout(card, undefined, text => text.length * 5);
  assert.deepEqual(layout.lineRows.get('data:status')?.textBlocks?.[0].lines, ['hp:67', 'note:{raw:1}', 'status:{"ok":true}']);
  assert.deepEqual(formatDialogueDataText(card.text), { text: card.text });
  const invalid = formatDialogueDataText('{hp:', 'json');
  assert.equal(invalid.text, '{hp:');
  assert.ok(invalid.error);
});
test('TOML data cards save their source and render field paths and layouts', () => {
  const document = createDialogueEditorDocument('toml', 'TOML');
  const card = createDialogueEditorNode('stats', { x: 0, y: 0 }, 'data');
  assert.ok(card.kind === 'data');
  card.renderMode = 'toml';
  card.text = '# 状态\n[player]\nname = "岚汐"\nhp = { value = 67, max = 100 }\n';
  card.display.dataLayout = 'columns';
  card.displayTemplate = '角色:{player.name}\n生命值:{player.hp.value} / {player.hp.max}';
  document.graph.nodes.set(card.id, card);
  assert.deepEqual(parseDialogueEditorDocument(encodeDialogueEditorDocument(document)).graph.nodes.get(card.id), card);
  assert.equal(formatDialogueDataText(card.text, card.renderMode, card.displayTemplate).text, '角色:岚汐\n生命值:67 / 100');
  assert.deepEqual(computeDialogueNodeLayout(card, undefined, text => text.length * 5)
    .lineRows.get('data:stats')?.dataColumns, ['角色:岚汐', '生命值:67 / 100']);
  assert.match(formatDialogueDataText('hp = {', 'toml').error ?? '', /TOML/);
});
test('JSON and TOML range fields round trip alongside ratio fields', () => {
  const document = createDialogueEditorDocument('range', 'Range');
  const card = createDialogueEditorNode('stats', { x: 0, y: 0 }, 'data');
  assert.ok(card.kind === 'data');
  document.graph.nodes.set(card.id, card);
  card.displayTemplate = '瞩目:{attention.value} [{attention.min}, {attention.max}]\n油脂:{oil.value} / {oil.max}';
  const sources = {
    json: '{attention: {value: -8, min: -100, max: 100}, oil: {value: 22, max: 35}}',
    toml: 'attention = { value = -8, min = -100, max = 100 }\noil = { value = 22, max = 35 }',
  };
  for (const mode of ['json', 'toml'] as const) {
    card.renderMode = mode;
    card.text = sources[mode];
    assert.deepEqual(parseDialogueEditorDocument(encodeDialogueEditorDocument(document)).graph.nodes.get(card.id), card);
    assert.equal(formatDialogueDataText(card.text, mode, card.displayTemplate).text, '瞩目:-8 [-100, 100]\n油脂:22 / 35');
  }
  const partial = formatDialogueDataText('{attention: {value: 0, min: 0}, oil: {value: 22, max: 35}}', 'json', card.displayTemplate);
  assert.equal(partial.text, '瞩目:0 [0, —]\n油脂:22 / 35');
  assert.match(partial.error ?? '', /attention\.max/);
});
test('old field displays migrate to editable templates with nested paths and dynamic lists', () => {
  const document = createDialogueEditorDocument('field-display', 'Field display');
  const card = createDialogueEditorNode('stats', { x: 0, y: 0 }, 'data');
  assert.ok(card.kind === 'data');
  card.renderMode = 'json';
  card.text = JSON.stringify({
    player: { hp: 0, maxHp: 100, private: 'omitted' },
    items: [{ name: '草药', count: 2, id: 4 }, { name: '火把', count: 1 }],
    'a/b~}': false,
  });
  document.graph.nodes.set(card.id, card);
  const saved = encodeDialogueEditorDocument(document);
  const fieldDisplay = { mode: 'selected', layout: 'compact', fields: [
    { path: '/player/hp', label: '生命值', format: 'ratio', maxPath: '/player/maxHp' },
    { path: '/a~1b~0}', label: '{原样}', format: 'value' },
    { path: '/items', label: '背包', format: 'list', itemPaths: ['/name', '/count'] },
  ] };
  const restored = parseDialogueEditorDocument({ ...saved, graph: { ...saved.graph, nodes: { stats: { ...saved.graph.nodes.stats, fieldDisplay } } } });
  const migrated = restored.graph.nodes.get('stats');
  assert.ok(migrated?.kind === 'data');
  assert.equal(migrated.display.dataLayout, 'compact');
  assert.ok(!('fieldDisplay' in encodeDialogueEditorDocument(restored).graph.nodes.stats));
  const preview = formatDialogueDataText(card.text, card.renderMode, migrated.displayTemplate);
  assert.deepEqual(preview.text.split('\n'), ['生命值:0 / 100', '{原样}:false', '背包:', '  name:草药 · count:2', '  name:火把 · count:1']);
  assert.equal(preview.error, undefined);
  const next = JSON.parse(card.text);
  next.items.reverse();
  const updated = formatDialogueDataText(JSON.stringify(next), card.renderMode, migrated.displayTemplate);
  assert.ok(updated.text.indexOf('火把') < updated.text.indexOf('草药'));
  assert.equal(formatDialogueDataText(card.text, 'json', '').text, '');
  const invalid = formatDialogueDataText('{private:"omitted"', 'json', migrated.displayTemplate);
  assert.equal(invalid.text, '');
  assert.ok(invalid.error);
});
test('textVariables stores only TOML, including comments and original line endings', () => {
  const raw = encodeDialogueEditorDocument(createDialogueEditorDocument('inputs','输入'));
  assert.equal(raw.textVariables, '[inputs]\n');
  const source = '# 旧箱子\r\n[inputs]\r\n"剩余数量" = { type = "integer", ref = true }\r\n';
  const legacy = { 剩余数量: { source:'input', kind:'shared-variable', valueType:'integer' } };
  for (const input of [{textVariables:source}, {textVariables:legacy, textVariablesSource:source}]) {
    const doc = parseDialogueEditorDocument({...raw,...input});
    assert.deepEqual(doc.textVariables,legacy);
    const out = encodeDialogueEditorDocument(doc);
    assert.equal(out.textVariables,source);
    assert.ok(!Object.hasOwn(out,'textVariablesSource'));
  }
  const old = parseDialogueEditorDocument({...raw,textVariables:legacy});
  const encoded = encodeDialogueEditorDocument(old);
  assert.equal(typeof encoded.textVariables,'string');
  assert.deepEqual(parseDialogueEditorDocument(encoded).textVariables,legacy);
  assert.throws(() => parseDialogueEditorDocument({...raw,textVariables:'[bad'}), /inputs.*textVariables TOML/);
});

test('text bindings survive storage and compilation reports unbound placeholders', () => {
  const document = createDialogueEditorDocument('text', 'Text');
  document.textVariables = { 次数: { key: 'counter', path: [] } };
  const node = document.graph.nodes.get('start')!;
  node.lines.get(node.lineOrder[0])!.text = '{次数}，{未绑定}，{{普通文字}}';
  const restored = parseDialogueEditorDocument(encodeDialogueEditorDocument(document));
  const result = compileDialogueEditorDocument(restored, node.id);
  assert.deepEqual(result.program?.textVariables, document.textVariables);
  assert.deepEqual(result.issues.filter(issue => issue.code === 'text-variable').map(issue => issue.message), ['对白变量「未绑定」未绑定。']);
});
test('dialogue presets use nested JSON and TOML input fields in lines and formulas', () => {
  for (const [format, raw] of [
    ['json', JSON.stringify({ 名称: '纸箱', 药水: [{ 剩余数量: 2, 备注: 'x'.repeat(300) }] })],
    ['toml', '"名称" = "纸箱"\n[["药水"]]\n"剩余数量" = 2'],
  ] as const) {
    const document = createDialogueEditorDocument('structured', 'Structured');
    document.textVariables = { 箱子: { source: 'input', kind: 'value', valueType: 'string', format } };
    const node = document.graph.nodes.get('start')!;
    const text = '{箱子.名称}剩余 {箱子.药水.0.剩余数量} 瓶。';
    node.lines.get(node.lineOrder[0])!.text = text;
    const restored = parseDialogueEditorDocument(encodeDialogueEditorDocument(document));
    const result = compileDialogueEditorDocument(restored, node.id);
    assert.ok(result.program);
    assert.equal(result.issues.some(issue => issue.code === 'text-variable'), false);
    const bindings = result.program.textVariables;
    const inputs = bindDialogueInputs(bindings, { 箱子: raw });
    const read: Parameters<typeof renderDialogueText>[2] = (binding, name) => readDialogueBinding(binding, name, inputs);
    assert.equal(renderDialogueText(text, bindings, read), '纸箱剩余 2 瓶。');
    assert.equal(evaluateDialogueFormula(compileDialogueFormula('{箱子.药水.0.剩余数量} > 1', bindings), read), true);
    assert.throws(() => evaluateDialogueFormula(compileDialogueFormula('{箱子.不存在} > 0', bindings), read), /箱子\.不存在/);
    assert.throws(() => bindDialogueInputs(bindings, { 箱子: '???' }), /入参「箱子」/);
  }
});
test('V6 preset compiles publishing, waiting and map actions', () => {
  const document = preset();
  assert.deepEqual(new Set([...document.graph.nodes.values()].map(node => node.kind)), new Set(['condition', 'choice', 'event', 'action']));
  const result = compileDialogueEditorDocument(document, 'greeting', dialogueRuleCatalog);
  assert.deepEqual(result.issues.filter(issue => issue.severity === 'error'), []); assert.ok(result.program);
  assert.equal(result.program.instructions.open_gate.kind, 'action');
  assert.equal(result.program.instructions.gate_check.kind, 'condition');
  const event = result.program.instructions.wait_gate; assert.equal(event.kind, 'event'); if (event.kind === 'event') assert.equal(event.mode, 'wait');
  assert.equal('display' in result.program.instructions.greeting, false);
});
test('V6 round trip preserves typed nodes, rules, ports and edges without aliasing', () => {
  const document = preset(), encoded = encodeDialogueEditorDocument(document);
  assert.deepEqual(encodeDialogueEditorDocument(parseDialogueEditorDocument(encoded)), encoded);
  const greeting = encoded.graph.nodes.greeting;
  assert.ok(greeting.kind === 'choice');
  greeting.lines['line:greeting:main'].text = 'changed';
  assert.notEqual(document.graph.nodes.get('greeting')!.lines.get('line:greeting:main')!.text, 'changed');
  const cloned = cloneDialogueEditorDocument(document), node = cloned.graph.nodes.get('accept_quest')!;
  if (node.kind === 'event') node.events[0].payload!.questId = { type: 'literal', value: 'changed' };
  assert.notDeepEqual(encodeDialogueEditorDocument(cloned), encodeDialogueEditorDocument(document));
});
test('old schemas and legacy rules are rejected explicitly', () => {
  for (const version of [1, 2, 3, 4]) assert.throws(() => parseDialogueEditorDocument({ ...encodeDialogueEditorDocument(preset()), schemaVersion: version }), /V5/);
  const saved = encodeDialogueEditorDocument(preset());
  Object.assign(saved.graph.nodes.gate_check, { condition: { type: 'legacy', expression: 'allowed' } });
  assert.throws(() => parseDialogueEditorDocument(saved));
});
test('unfinished rules and dangling connections remain saveable drafts, compilation reports errors', () => {
  const document = createDialogueEditorDocument('draft', 'Draft'), condition = createDialogueEditorNode('check', { x: 400, y: 80 }, 'condition');
  document.graph.nodes.set(condition.id, condition);
  const start = document.graph.nodes.get('start')!, from = { nodeId: start.id, portId: start.outputOrder[0] }, to = { nodeId: condition.id, portId: condition.inputOrder[0] };
  connectDialogueNodes(document, from, to);
  connectDialogueNodes(document, { nodeId: 'absent', portId: 'missing' }, { nodeId: 'check', portId: condition.inputOrder[0] });
  assert.deepEqual(validateDialogueEditorDocument(document), []);
  assert.deepEqual(encodeDialogueEditorDocument(parseDialogueEditorDocument(encodeDialogueEditorDocument(document))), encodeDialogueEditorDocument(document));
  const result = compileDialogueEditorDocument(document, 'start'); assert.equal(result.program, undefined);
  for (const code of ['invalid-source', 'node-rule']) assert.ok(result.issues.some(issue => issue.code === code), code);
});
test('each output accepts one edge while inputs can merge multiple edges, including imported data', () => {
  const document = createDialogueEditorDocument('ports', 'Ports'), start = document.graph.nodes.get('start')!;
  const first = createDialogueEditorNode('first', { x: 240, y: 80 });
  const second = createDialogueEditorNode('second', { x: 440, y: 80 });
  document.graph.nodes.set(first.id, first); document.graph.nodes.set(second.id, second);
  const from = { nodeId: start.id, portId: start.outputOrder[0] };
  const to = { nodeId: first.id, portId: first.inputOrder[0] };
  connectDialogueNodes(document, from, to);
  assert.throws(() => connectDialogueNodes(document, from, { nodeId: second.id, portId: second.inputOrder[0] }), /出口只能连接一条线/);
  connectDialogueNodes(document, { nodeId: second.id, portId: second.outputOrder[0] }, to);
  assert.equal(document.graph.edges.size, 2);
  assert.deepEqual(validateDialogueEditorDocument(document), []);
  assert.equal(parseDialogueEditorDocument(encodeDialogueEditorDocument(document)).graph.edges.size, 2);
  document.graph.edges.set('duplicate-output', { id: 'duplicate-output', from, to: { nodeId: second.id, portId: second.inputOrder[0] } });
  const issues = validateDialogueEditorDocument(document);
  assert.ok(issues.some(issue => issue.code === 'occupied-output'));
  assert.throws(() => parseDialogueEditorDocument(encodeDialogueEditorDocument(document)), /只能连接一条线/);
});
test('valid loops stay allowed; closed flows and unreachable nodes only warn', () => {
  const document = createDialogueEditorDocument('loop', 'Loop'), start = document.graph.nodes.get('start')!;
  const other = createDialogueEditorNode('other', { x: 240, y: 96 }); document.graph.nodes.set(other.id, other);
  connectDialogueNodes(document, { nodeId: 'start', portId: start.outputOrder[0] }, { nodeId: 'other', portId: dialogueNodeInputPortId('other') });
  connectDialogueNodes(document, { nodeId: 'other', portId: other.outputOrder[0] }, { nodeId: 'start', portId: dialogueNodeInputPortId('start') });
  const island = createDialogueEditorNode('island', { x: 480, y: 96 }); island.outputs.clear(); island.outputOrder = []; document.graph.nodes.set(island.id, island);
  const result = compileDialogueEditorDocument(document, 'start'); assert.ok(result.program);
  assert.ok(result.issues.some(issue => issue.code === 'closed-flow' && issue.severity === 'warning'));
  assert.ok(result.issues.some(issue => issue.code === 'entry-unreachable-node'));
});
test('a node cannot connect its output to its own input, including via imported data', () => {
  const document = createDialogueEditorDocument('self', 'Self'), node = document.graph.nodes.get('start')!;
  const from = { nodeId: node.id, portId: node.outputOrder[0] }, to = { nodeId: node.id, portId: node.inputOrder[0] };
  assert.throws(() => connectDialogueNodes(document, from, to), /自身入口/);
  assert.equal(document.graph.edges.size, 0);
  document.graph.edges.set('self-edge', { id: 'self-edge', from, to });
  assert.ok(validateDialogueEditorDocument(document).some(issue => issue.code === 'self-connection' && issue.edgeId === 'self-edge'));
  assert.throws(() => parseDialogueEditorDocument(encodeDialogueEditorDocument(document)), /自身入口/);
  assert.equal(compileDialogueEditorDocument(document, 'start').program, undefined);
});
test('compilation catches node/branch mismatches, missing choices and absent entry', () => {
  const document = preset(), choices = document.graph.nodes.get('choices')!; choices.outputs.get(choices.outputOrder[0])!.branch = 'true';
  const result = compileDialogueEditorDocument(document, 'missing'); assert.equal(result.program, undefined);
  assert.ok(result.issues.some(issue => issue.code === 'missing-entry')); assert.ok(result.issues.some(issue => issue.code === 'invalid-branch'));
});
test('compiled instructions are independent snapshots of authoring data', () => {
  const document = preset(), result = compileDialogueEditorDocument(document, 'greeting'); assert.ok(result.program);
  const node = result.program.instructions.accept_quest; if (node.kind === 'event') node.events[0].eventType = 'changed';
  const original = document.graph.nodes.get('accept_quest')!; assert.equal(original.kind, 'event'); if (original.kind === 'event') assert.equal(original.events[0].eventType, 'dialogue.quest.accepted');
});

test('one continuation and multiple choices share dialogue content in compiled instructions', () => {
  const document = createDialogueEditorDocument('unified', 'Unified'), node = document.graph.nodes.get('start')!;
  assert.equal(node.kind, 'choice'); assert.equal(node.outputs.size, 1);
  const single = compileDialogueEditorDocument(document, 'start').program!.instructions.start;
  assert.equal(single.kind, 'choice');
  if (single.kind === 'choice') { assert.equal(single.lines.length, 1); assert.equal(single.choices.length, 1); }
  node.outputs.set('alternate', { id: 'alternate', label: 'Another path', branch: 'choice' }); node.outputOrder.push('alternate');
  const multiple = compileDialogueEditorDocument(document, 'start').program!.instructions.start;
  if (multiple.kind === 'choice') { assert.equal(multiple.lines.length, 1); assert.equal(multiple.choices.length, 2); }
});

test('every card requires exactly one input at the storage boundary', () => {
  for (const kind of ['choice', 'condition', 'event'] as const) {
    const document = createDialogueEditorDocument('input', 'Input');
    const node = createDialogueEditorNode('card', { x: 0, y: 0 }, kind); document.graph.nodes.set(node.id, node);
    assert.equal(node.inputs.size, 1);
    node.inputs.set('extra', { id: 'extra' }); node.inputOrder.push('extra');
    assert.ok(validateDialogueEditorDocument(document).some(issue => issue.code === 'single-input'));
    assert.throws(() => parseDialogueEditorDocument(encodeDialogueEditorDocument(document)), /一个输入/);
    node.inputs.clear(); node.inputOrder = [];
    assert.ok(validateDialogueEditorDocument(document).some(issue => issue.code === 'single-input'));
  }
});

test('legacy conditions migrate to a single formula using preset bindings', () => {
  const document = preset();
  const node = document.graph.nodes.get('gate_check');
  assert.ok(node?.kind === 'condition');
  assert.match(node.formula ?? '', /&&/);
  assert.equal(node.condition, undefined);
  assert.ok(Object.keys(document.textVariables ?? {}).length);
  assert.equal(resolveDialogueEditorSelection(document, { kind: 'condition-mode', nodeId: 'gate_check' })?.kind, 'condition-mode');
  assert.equal(resolveDialogueEditorSelection(document, { kind: 'condition', nodeId: 'gate_check', conditionIndex: 1 }), undefined);
  assert.equal(resolveDialogueEditorSelection(document, { kind: 'condition', nodeId: 'gate_check', conditionIndex: 99 }), undefined);
  assert.equal(resolveDialogueEditorSelection(document, { kind: 'condition-mode', nodeId: 'greeting' }), undefined);
});

test('event content selection resolves only event cards', () => {
  const document = preset();
  const target = resolveDialogueEditorSelection(document, { kind: 'event', nodeId: 'accept_quest' });
  assert.equal(target?.kind, 'event'); assert.equal(target?.node.id, 'accept_quest');
  assert.equal(resolveDialogueEditorSelection(document, { kind: 'event', nodeId: 'greeting' }), undefined);
});

test('send lists compile in order while wait and empty lists enforce event counts', () => {
  const document = preset(), node = document.graph.nodes.get('accept_quest')!; assert.ok(node.kind === 'event' && node.mode === 'send');
  node.events.push({ type: 'event', eventType: 'second.event', version: 1 });
  assert.deepEqual(validateDialogueEditorDocument(document), []);
  const program = compileDialogueEditorDocument(document, 'greeting').program!;
  const instruction = program.instructions.accept_quest; assert.ok(instruction.kind === 'event');
  assert.deepEqual(instruction.events.map(event => event.eventType), ['dialogue.quest.accepted', 'second.event']);
  assert.equal(resolveDialogueEditorSelection(document, { kind: 'event', nodeId: node.id, eventIndex: 1 })?.kind, 'event');
  assert.equal(resolveDialogueEditorSelection(document, { kind: 'event', nodeId: node.id, eventIndex: 2 }), undefined);
  const wait = document.graph.nodes.get('wait_gate')!; assert.ok(wait.kind === 'event' && wait.mode === 'wait');
  wait.events.push({ type: 'event', eventType: 'extra', version: 1 });
  assert.throws(() => parseDialogueEditorDocument(encodeDialogueEditorDocument(document)), /等待节点/);
  wait.events.pop(); node.events = [];
  assert.throws(() => parseDialogueEditorDocument(encodeDialogueEditorDocument(document)), /触发节点/);
});

test('V5 wait payload migrates to equality filters with its existing ports and edges', () => {
  const raw = encodeDialogueEditorDocument(preset());
  const node = raw.graph.nodes.wait_gate;
  assert.ok(node.kind === 'event' && node.mode === 'wait');
  const { wait: _wait, ...legacyNode } = node;
  legacyNode.events[0].payload = { gateId: { type: 'literal', value: 'north' } };
  const { open_gate: _action, ...legacyNodes } = raw.graph.nodes;
  const migrated = parseDialogueEditorDocument({ ...raw, schemaVersion: 5,
    graph: { ...raw.graph, nodes: { ...legacyNodes, wait_gate: legacyNode } } });
  assert.equal(migrated.schemaVersion, 6);
  const wait = migrated.graph.nodes.get('wait_gate')!;
  assert.ok(wait.kind === 'event' && wait.mode === 'wait');
  assert.equal(wait.events[0].payload, undefined);
  assert.deepEqual(wait.wait.filters, [{ field: 'gateId', operator: 'eq', value: { type: 'literal', value: 'north' } }]);
  assert.deepEqual(wait.outputOrder, node.outputOrder);
  assert.deepEqual(encodeDialogueEditorDocument(migrated).graph.edges, raw.graph.edges);
});


test('node whitespace survives storage, remains independent and validates boolean flags', () => {
  const document = preset();
  const node = document.graph.nodes.get('open_gate')!;
  node.display.whitespace = { header: true, content: false, outputs: false, top: false, height: false };
  const encoded = encodeDialogueEditorDocument(document);
  Object.assign(encoded.graph.nodes.open_gate.display.whitespace!, { sections: true, bottom: false });
  const restored = parseDialogueEditorDocument(encoded);
  assert.deepEqual(restored.graph.nodes.get('open_gate')!.display.whitespace, node.display.whitespace);
  assert.deepEqual(encodeDialogueEditorDocument(restored).graph.nodes.open_gate.display.whitespace, node.display.whitespace);
  assert.equal(restored.graph.nodes.get('gate_check')!.display.whitespace, undefined);
  assert.deepEqual(resolveDialogueEditorSelection(restored, { kind: 'spacing', nodeId: node.id }), { kind: 'spacing', node: restored.graph.nodes.get(node.id) });
  restored.graph.nodes.get(node.id)!.display.whitespace!.header = false;
  assert.equal(node.display.whitespace.header, true);
  for (const invalid of [null, [], true, { header: 'true' }, { unknown: true }]) {
    const raw = encodeDialogueEditorDocument(document);
    Object.assign(raw.graph.nodes.open_gate.display, { whitespace: invalid });
    assert.throws(() => parseDialogueEditorDocument(raw), /留白/);
  }
});

test('shared actor actions in dialogue survive preset loading and compile with the same parameters', () => {
  const raw = JSON.parse(readFileSync(new URL('../../config/dialogueMapPresets/dungeon_actor_action_demo.json', import.meta.url), 'utf8'));
  const document = parseDialogueEditorDocument(raw);
  const result = compileDialogueEditorDocument(document, 'intro');
  assert.deepEqual(result.issues.filter(issue => issue.severity === 'error'), []);
  const step = result.program?.instructions.step;
  assert.ok(step?.kind === 'action');
  assert.equal(step.next, 'complete');
  assert.deepEqual(step.action, { type: 'actor-move-step', targetEntityId: 'test-push-agent', direction: 'east' });
  raw.graph.nodes.step.action = { type: 'actor-teleport', targetEntityId: '$dungeon-player', tileId: 'tile:3,5' };
  const warp = compileDialogueEditorDocument(parseDialogueEditorDocument(raw), 'intro').program?.instructions.step;
  assert.ok(warp?.kind === 'action');
  assert.deepEqual(warp.action, raw.graph.nodes.step.action);
});
