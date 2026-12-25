import { bindingSource, parseBindings } from './dialogueBindingsToml.ts';
import { parseDialogueInputBinding } from './dialogueInputs.ts';
import { DIALOGUE_DATA_LAYOUTS, DIALOGUE_NODE_WHITESPACE_DEFAULTS, isDialogueDataRenderMode } from './dialogueMap.types.ts';
import { type DialogueEditorDocument, type DialogueEditorDocumentLibrary, type DialogueEditorNode, type DialogueEditorLine, type DialogueEditorEdge, type DialogueEditorSelection, type DialogueEditorSelectionTarget, type DialogueNodeDisplay, type DialogueNodeKind, type DialogueOutputPort, type DialogueMapValidationIssue, type StoredDialogueEditorDocument, type StoredDialogueEditorDocumentLibrary, type StoredDialogueEditorNode } from './dialogueMap.types.ts';
import { isDialogueDataFieldDisplay, migrateDialogueDataDisplay } from './dialogueDataText.ts';
import { computeDialogueNodeLayout } from './dialogueNodeLayout.ts';
import { parseDialogueCondition, parseDialogueEffect, parseDialogueEventWait, parseDialogueMapAction } from './dialogueRules.ts';
import { DIALOGUE_PRESENTATION_ERROR, isDialoguePresentation } from './dialoguePresentation.ts';
import { isDialoguePortrait } from './dialoguePortrait.ts';
import { DIALOGUE_VISUALS_ERROR, isDialogueVisuals } from './dialogueVisuals.ts';
import { isDialogueTextVariableName } from './dialogueText.ts';
import { migrateDialogueConditions } from './dialogueRules.ts';

export const DIALOGUE_NODE_KIND_LABEL: Record<DialogueNodeKind, string> = { condition: '判断', choice: '选项', event: '发布事件', action: '执行动作', calculate: '计算', data: '文本数据' };
export const dialogueNodeKindLabel = (node: DialogueEditorNode) => node.kind === 'event' && node.mode === 'wait' ? '等待事件' : DIALOGUE_NODE_KIND_LABEL[node.kind];
export const createDefaultDialogueNodeDisplay = (): DialogueNodeDisplay => ({ whitespace: { ...DIALOGUE_NODE_WHITESPACE_DEFAULTS }, shape: 'rectangle', colorToken: 'blue-muted', widthUnits: 10, heightUnits: 6, showSpeakerList: true, showPreviewText: true });
export const dialogueNodeInputPortId = (id: string) => `port:${id}:in`;
export const dialogueOutputPortId = (id: string, suffix: string) => `port:${id}:output:${suffix}`;
export const dialogueLineId = (id: string, suffix = 'main') => `line:${id}:${suffix}`;
export const dialogueEdgeId = (id: string, suffix: string) => `edge:${id}:${suffix}`;
export const createDialogueEditorNode = (id: string, position: { x: number; y: number }, kind: DialogueNodeKind = 'choice', eventMode: 'send' | 'wait' = 'send'): DialogueEditorNode => {
  const inputId = dialogueNodeInputPortId(id), lineId = dialogueLineId(id);
  const base = { id, title: `新${DIALOGUE_NODE_KIND_LABEL[kind]}节点`, position, display: createDefaultDialogueNodeDisplay(), lines: new Map<string, DialogueEditorLine>(), lineOrder: [] as string[], inputs: new Map([[inputId, { id: inputId }]]), inputOrder: [inputId], outputs: new Map<string, DialogueOutputPort>(), outputOrder: [] as string[] };
  if (kind === 'data') {
    return { ...base, kind, title: '文本数据', text: '', inputs: new Map(), inputOrder: [],
      display: { ...base.display, colorToken: 'gray-muted', showSpeakerList: false } };
  }
  base.display.colorToken = { condition: 'violet-muted', choice: 'green-muted', event: 'red-muted', action: 'blue-muted', calculate: 'violet-muted' }[kind];
  const add = (branch: DialogueOutputPort['branch'], label: string, suffix: string = branch) => {
    const portId = dialogueOutputPortId(id, suffix); base.outputs.set(portId, { id: portId, label, branch }); base.outputOrder.push(portId);
  };
  if (kind === 'condition') { add('true', '成立'); add('false', '不成立'); return { ...base, kind }; }
  if (kind === 'event') {
    const events = [{ type: 'event' as const, eventType: '', version: 1 }];
    add('next', eventMode === 'wait' ? '收到事件' : '发布后继续');
    return eventMode === 'wait' ? { ...base, title: '新等待事件节点', kind, mode: 'wait', events, wait: { filters: [] } } : { ...base, kind, mode: 'send', events };
  }
  if (kind === 'calculate') { add('next', '继续'); return { ...base, kind, script: '' }; }
  if (kind === 'action') { add('next', '执行成功'); return { ...base, kind }; }
  base.lines.set(lineId, { id: lineId, label: '', text: '' }); base.lineOrder.push(lineId); add('choice', '继续', 'next'); return { ...base, kind };
};
export const createDialogueEditorDocument = (presetKey: string, name: string): DialogueEditorDocument => {
  const node = createDialogueEditorNode('start', { x: 96, y: 96 }); node.title = '开场'; node.lines.get(node.lineOrder[0])!.text = '在这里写下第一句对话。';
  return { schemaVersion: 6, presetKey, name, graph: { nodes: new Map([[node.id, node]]), edges: new Map() } };
};
const object = (value: unknown, label: string): Record<string, unknown> => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(`${label}必须是对象。`); return value as Record<string, unknown>;
};
const string = (value: unknown): string => { if (typeof value !== 'string') throw new Error('字段必须是字符串。'); return value; };
const list = (value: unknown): string[] => { if (!Array.isArray(value)) throw new Error('顺序必须是数组。'); return value.map(string); };
const parseNode = (value: unknown, legacy: boolean): DialogueEditorNode => {
  const raw = object(value, '节点'), pos = object(raw.position, '位置'), display = object(raw.display, '显示');
  if (!['rectangle', 'rounded', 'diamond', 'hexagon', 'pill', 'document'].includes(string(display.shape)) || typeof display.colorToken !== 'string') throw new Error('显示字段无效。');
  const nodeDisplay = structuredClone(display);
  if (nodeDisplay.whitespace && typeof nodeDisplay.whitespace === 'object' && !Array.isArray(nodeDisplay.whitespace)) {
    const whitespace = object(nodeDisplay.whitespace, '留白设置');
    delete whitespace.sections;
    delete whitespace.bottom;
  }
  const ports = (name: string) => new Map(Object.entries(object(raw[name], name)).map(([key, value]) => {
    const port = object(value, '端口');
    if (name === 'outputs' && !['next', 'true', 'false', 'choice', ...(legacy ? [] : ['timeout'])].includes(string(port.branch))) throw new Error('未知出口分支。');
    return [key, { id: string(port.id), ...(port.label === undefined ? {} : { label: string(port.label) }), ...(name === 'outputs' ? { branch: port.branch } : {}) }];
  }));
  const shared = { id: string(raw.id), title: string(raw.title), position: { x: Number(pos.x), y: Number(pos.y) }, display: nodeDisplay as DialogueNodeDisplay, ...(raw.tags === undefined ? {} : { tags: list(raw.tags) }) };
  if (!legacy && raw.kind === 'data') {
    if (['lines', 'lineOrder', 'inputs', 'inputOrder', 'outputs', 'outputOrder'].some(field => Object.hasOwn(raw, field))) throw new Error('文本数据卡不能包含对白或端口。');
    const { renderMode, fieldDisplay, displayTemplate } = raw;
    if (fieldDisplay !== undefined && !isDialogueDataFieldDisplay(fieldDisplay)) throw new Error('文本数据卡的字段显示配置无效。');
    if (renderMode !== undefined && !isDialogueDataRenderMode(renderMode)) throw new Error('文本数据卡的渲染模式无效。');
    if (displayTemplate !== undefined && typeof displayTemplate !== 'string') throw new Error('文本数据卡的显示模板必须是字符串。');
    const template = displayTemplate ?? (fieldDisplay && migrateDialogueDataDisplay(fieldDisplay));
    if (fieldDisplay?.layout !== undefined && nodeDisplay.dataLayout === undefined) nodeDisplay.dataLayout = fieldDisplay.layout;
    return { ...shared, kind: 'data', text: string(raw.text),
      ...(renderMode === undefined ? {} : { renderMode }),
      ...(template === undefined ? {} : { displayTemplate: template }),
      lines: new Map(), lineOrder: [], inputs: new Map(), inputOrder: [], outputs: new Map(), outputOrder: [] };
  }
  const base = { ...shared,
    lines: new Map(Object.entries(object(raw.lines, '对白')).map(([key, value]) => {
      const line = object(value, '对白');
      const label = Object.hasOwn(line, 'label') ? line.label : line.speaker;
      const portrait = isDialoguePortrait(line.portrait) ? structuredClone(line.portrait) : undefined;
      if (!portrait && Object.hasOwn(line, 'portrait')) throw new Error('对白头像的图片路径、取图范围或位置无效。');
      const presentation = isDialoguePresentation(line.presentation) ? structuredClone(line.presentation) : undefined;
      if (!presentation && Object.hasOwn(line, 'presentation')) throw new Error(DIALOGUE_PRESENTATION_ERROR);
      const visuals = isDialogueVisuals(line.visuals) ? structuredClone(line.visuals) : undefined;
      if (!visuals && Object.hasOwn(line, 'visuals')) throw new Error(DIALOGUE_VISUALS_ERROR);
      return [key, { id: string(line.id), label: string(label), text: string(line.text),
        ...(portrait ? { portrait } : {}), ...(presentation ? { presentation } : {}), ...(visuals ? { visuals } : {}) }];
    })), lineOrder: list(raw.lineOrder),
    inputs: ports('inputs'), inputOrder: list(raw.inputOrder), outputs: ports('outputs') as Map<string, DialogueOutputPort>, outputOrder: list(raw.outputOrder) };
  if (raw.kind === 'choice') return { ...base, kind: raw.kind };
  if (raw.kind === 'condition') {
    if (raw.formula !== undefined && raw.condition !== undefined) throw new Error('判断卡只能保存一种条件格式。');
    return { ...base, kind: raw.kind, ...(raw.formula === undefined ? {} : { formula: string(raw.formula) }),
      ...(raw.condition === undefined ? {} : { condition: parseDialogueCondition(raw.condition) }) };
  }
  if (!legacy && raw.kind === 'calculate') return { ...base, kind: raw.kind, script: string(raw.script) };
  if (!legacy && raw.kind === 'action') return { ...base, kind: raw.kind, ...(raw.action === undefined ? {} : { action: parseDialogueMapAction(raw.action) }) };
  if (raw.kind === 'event' && (raw.mode === 'send' || raw.mode === 'wait')) {
    if (!Array.isArray(raw.events)) throw new Error('事件列表必须是数组。');
    const events = raw.events.map(parseDialogueEffect);
    if (raw.mode === 'send') return { ...base, kind: 'event', mode: 'send', events };
    if (!legacy && events.some(event => event.payload !== undefined || event.correlationId !== undefined)) throw new Error('等待事件请在 wait 中配置匹配条件。');
    const filters = Object.entries(events[0]?.payload ?? {}).map(([field, value]) => ({ field, operator: 'eq' as const, value }));
    return { ...base, kind: 'event', mode: 'wait', events: events.map(({ eventType, version }) => ({ type: 'event', eventType, version })),
      wait: legacy ? { filters } : parseDialogueEventWait(raw.wait) };
  }
  throw new Error('不支持的节点类型或事件模式。');
};
export const parseDialogueEditorDocument = (value: unknown, expectedKey?: string): DialogueEditorDocument => {
  const raw = object(value, '对话图'); if (raw.schemaVersion !== 5 && raw.schemaVersion !== 6) throw new Error('只支持 V5 和 V6 对话预设。');
  const presetKey = string(raw.presetKey); if (expectedKey && expectedKey !== presetKey) throw new Error('预设 Key 不一致。'); const graph = object(raw.graph, '图');
  const document: DialogueEditorDocument = { schemaVersion: 6, presetKey, name: string(raw.name), graph: {
    nodes: new Map(Object.entries(object(graph.nodes, '节点')).map(([key, node]) => [key, parseNode(node, raw.schemaVersion === 5)])),
    edges: new Map(Object.entries(object(graph.edges, '连线')).map(([key, value]) => { const edge = object(value, '连线'), from = object(edge.from, '起点'), to = object(edge.to, '终点'); return [key, { id: string(edge.id), from: { nodeId: string(from.nodeId), portId: string(from.portId) }, to: { nodeId: string(to.nodeId), portId: string(to.portId) }, ...(edge.label === undefined ? {} : { label: string(edge.label) }) }]; })),
  } };
  if (typeof raw.category === 'string' && raw.category) document.category = raw.category;
  if (typeof raw.description === 'string' && raw.description) document.description = raw.description;
  if (Array.isArray(raw.tags)) document.tags = raw.tags.filter((tag): tag is string => typeof tag === 'string' && !!tag.trim());
  if (typeof raw.textVariables === 'string') {
    try {
      document.textVariables = parseBindings(raw.textVariables);
      document.textVariablesSource = raw.textVariables;
    } catch (error) {
      throw new Error('对话预设「' + presetKey + '」的 textVariables TOML 无效：' + (error instanceof Error ? error.message : String(error)));
    }
  } else if (raw.textVariables !== undefined) {
    // Older V5/V6 files stored a binding dictionary and sometimes a separate editor draft.
    if (typeof raw.textVariablesSource === 'string') document.textVariablesSource = raw.textVariablesSource;
    document.textVariables = Object.fromEntries(Object.entries(object(raw.textVariables, '文本变量')).map(([alias, value]) => {
      const binding = object(value, '文本变量绑定');
      if (!isDialogueTextVariableName(alias)) throw new Error(`文本变量名无效：${alias}`);
      if (binding.source === 'input') return [alias, parseDialogueInputBinding(binding)];
      return [alias, { key: string(binding.key), path: list(binding.path) }];
    }));
  }
  migrateDialogueConditions(document);
  const errors = validateDialogueEditorDocument(document); if (errors.length) throw new Error(errors[0].message); return document;
};
const encodeNode = (node: DialogueEditorNode): StoredDialogueEditorNode => {
  const copy = structuredClone(node);
  if (copy.kind === 'data') {
    const { kind, id, title, position, display, text, tags, renderMode, displayTemplate } = copy;
    return { kind, id, title, position, display, text, ...(tags === undefined ? {} : { tags }), ...(renderMode === undefined ? {} : { renderMode }),
      ...(displayTemplate === undefined ? {} : { displayTemplate }) };
  }
  return { ...copy, lines: Object.fromEntries(copy.lines), inputs: Object.fromEntries(copy.inputs), outputs: Object.fromEntries(copy.outputs) };
};
export const encodeDialogueEditorDocument = (document: DialogueEditorDocument): StoredDialogueEditorDocument => ({ schemaVersion: 6, presetKey: document.presetKey, name: document.name,
  ...(document.category ? {category: document.category} : {}),
  ...(document.tags?.length ? {tags: document.tags} : {}),
  ...(document.description ? {description: document.description} : {}),
  textVariables: bindingSource(document.textVariables ?? {}, document.textVariablesSource),
  graph: { nodes: Object.fromEntries([...document.graph.nodes].map(([id, node]) => [id, encodeNode(node)])), edges: Object.fromEntries(structuredClone(document.graph.edges)) } });
export const encodeDialogueEditorDocumentLibrary = (library: DialogueEditorDocumentLibrary): StoredDialogueEditorDocumentLibrary => Object.fromEntries(Object.entries(library).map(([key, document]) => [key, encodeDialogueEditorDocument(document)]));
export const cloneDialogueEditorDocument = (document: DialogueEditorDocument) => structuredClone(document);
export const resolveDialogueEditorSelection = (document: DialogueEditorDocument, selection: DialogueEditorSelection): DialogueEditorSelectionTarget | undefined => {
  if (selection.kind === 'edge') { const edge = document.graph.edges.get(selection.edgeId); return edge ? { kind: 'edge', edge } : undefined; }
  const node = document.graph.nodes.get(selection.nodeId); if (!node) return;
  if (selection.kind === 'node' || selection.kind === 'spacing') return { kind: selection.kind, node };
  if (selection.kind === 'action') return node.kind === 'action' ? { kind: selection.kind, node } : undefined;
  if (selection.kind === 'event-mode') return node.kind === 'event' ? { kind: selection.kind, node } : undefined;
  if (selection.kind === 'event') { const eventIndex = selection.eventIndex ?? 0; return node.kind === 'event' && node.events[eventIndex] ? { kind: selection.kind, node, eventIndex } : undefined; }
  if (selection.kind === 'condition-mode') return node.kind === 'condition' ? { kind: selection.kind, node } : undefined;
  if (selection.kind === 'condition') {
    if (node.kind !== 'condition' || !node.condition) return;
    const conditions = node.condition.type === 'compare' ? [node.condition] : node.condition.conditions;
    return conditions[selection.conditionIndex] ? { kind: selection.kind, node, conditionIndex: selection.conditionIndex } : undefined;
  }
  if (selection.kind === 'line') { const line = node.lines.get(selection.lineId); return line ? { kind: 'line', node, line } : undefined; }
  const port = selection.kind === 'input' ? node.inputs.get(selection.portId) : node.outputs.get(selection.portId);
  return port ? { kind: selection.kind, node, port } as DialogueEditorSelectionTarget : undefined;
};
const issue = (code: string, message: string, severity: DialogueMapValidationIssue['severity'], extra: Partial<DialogueMapValidationIssue> = {}): DialogueMapValidationIssue => ({ code, message, severity, ...extra });
/** Storage validation permits dangling references and unfinished rules, but enforces edge invariants. */
export const validateDialogueEditorDocument = (document: DialogueEditorDocument): DialogueMapValidationIssue[] => {
  const issues: DialogueMapValidationIssue[] = [];
  if (document.schemaVersion !== 6 || !/^[A-Za-z0-9_-]+$/.test(document.presetKey) || !document.name.trim()) issues.push(issue('invalid-document', '文档版本、名称或 Key 无效。', 'error'));
  document.graph.nodes.forEach((node, key) => {
    const whitespace = node.display.whitespace;
    if (whitespace !== undefined && (!whitespace || typeof whitespace !== 'object' || Array.isArray(whitespace) || Object.entries(whitespace).some(([name, value]) => !Object.hasOwn(DIALOGUE_NODE_WHITESPACE_DEFAULTS, name) || typeof value !== 'boolean'))) issues.push(issue('invalid-whitespace', '节点留白设置必须包含有效区域和布尔开关。', 'error', { nodeId: key }));
    if (key !== node.id || !key.trim()) issues.push(issue('node-key-mismatch', '节点 ID 与索引不一致。', 'error', { nodeId: key }));
    if (!Number.isFinite(node.position.x) || !Number.isFinite(node.position.y) || !Number.isInteger(node.display.widthUnits) || !Number.isInteger(node.display.heightUnits) || node.display.widthUnits < 4 || node.display.widthUnits > 40 || node.display.heightUnits < 3 || node.display.heightUnits > 40) issues.push(issue('invalid-geometry', '节点位置或尺寸无效。', 'error', { nodeId: key }));
    for (const [items, order] of [[node.lines, node.lineOrder], [node.inputs, node.inputOrder], [node.outputs, node.outputOrder]] as const) {
      if (order.length !== items.size || new Set(order).size !== order.length || order.some(id => !items.has(id)) || [...items].some(([id, item]) => item.id !== id)) issues.push(issue('invalid-order', '节点内容顺序或 ID 无效。', 'error', { nodeId: key }));
    }
    node.lines.forEach(line => {
      if (Object.hasOwn(line, 'presentation') && !isDialoguePresentation(line.presentation)) {
        issues.push(issue('invalid-presentation', DIALOGUE_PRESENTATION_ERROR, 'error', { nodeId: key, lineId: line.id }));
      }
      if (Object.hasOwn(line, 'portrait') && !isDialoguePortrait(line.portrait)) {
        issues.push(issue('invalid-portrait', '对白头像的图片路径、取图范围或位置无效。', 'error', { nodeId: key, lineId: line.id }));
      }
      if (Object.hasOwn(line, 'visuals') && !isDialogueVisuals(line.visuals)) {
        issues.push(issue('invalid-visuals', DIALOGUE_VISUALS_ERROR, 'error', { nodeId: key, lineId: line.id }));
      }
    });
    if (node.kind === 'data') {
      if (node.displayTemplate !== undefined && typeof node.displayTemplate !== 'string') issues.push(issue('invalid-data-template', '文本数据卡的显示模板必须是字符串。', 'error', { nodeId: key }));
      const layout = node.display.dataLayout;
      if (layout !== undefined && (typeof layout !== 'string' || !Object.hasOwn(DIALOGUE_DATA_LAYOUTS, layout))) issues.push(issue('invalid-data-layout', '文本数据卡的布局无效。', 'error', { nodeId: key }));
      if (typeof node.text !== 'string' || node.lines.size || node.inputs.size || node.outputs.size) issues.push(issue('invalid-data-node', '文本数据卡只能包含原始文本。', 'error', { nodeId: key }));
      if (node.renderMode !== undefined && !isDialogueDataRenderMode(node.renderMode)) issues.push(issue('invalid-data-render-mode', '文本数据卡的渲染模式无效。', 'error', { nodeId: key }));
      return;
    }
    if (node.kind === 'event' && (!node.events.length || (node.mode === 'wait' && node.events.length !== 1))) issues.push(issue('event-count', '等待节点必须有一个事件，触发节点至少需要一个事件。', 'error', { nodeId: key }));
    if (node.inputs.size !== 1 || node.inputOrder.length !== 1) issues.push(issue('single-input', '每个节点必须保留一个输入端口。', 'error', { nodeId: key }));
    if (node.kind === 'condition') {
      const valid = node.outputs.size === 2 && (['true', 'false'] as const).every(branch => {
        const output = node.outputs.get(dialogueOutputPortId(node.id, branch));
        return output?.branch === branch && output.label === (branch === 'true' ? '成立' : '不成立');
      });
      if (!valid) issues.push(issue('condition-fixed-outputs', '判断节点必须保留固定的“成立”和“不成立”两个出口。', 'error', { nodeId: key }));
    }
  });
  const occupiedOutputs = new Set<string>();
  document.graph.edges.forEach((edge, key) => {
    if (key !== edge.id || !key.trim()) issues.push(issue('edge-key-mismatch', '连线 ID 与索引不一致。', 'error', { edgeId: key }));
    if (edge.from.nodeId === edge.to.nodeId) issues.push(issue('self-connection', '节点出口不能连接到自身入口。', 'error', { edgeId: key, nodeId: edge.from.nodeId }));
    if (document.graph.nodes.get(edge.from.nodeId)?.kind === 'data' || document.graph.nodes.get(edge.to.nodeId)?.kind === 'data') issues.push(issue('data-connection', '文本数据卡不能连线。', 'error', { edgeId: key }));
    const output = JSON.stringify([edge.from.nodeId, edge.from.portId]);
    if (occupiedOutputs.has(output)) issues.push(issue('occupied-output', '同一出口只能连接一条线。', 'error', { edgeId: key, nodeId: edge.from.nodeId, portId: edge.from.portId }));
    occupiedOutputs.add(output);
  });
  return issues;
};
export const diagnoseDialogueEditorDocument = (document: DialogueEditorDocument, layoutForNode = computeDialogueNodeLayout): DialogueMapValidationIssue[] => {
  const issues: DialogueMapValidationIssue[] = [];
  document.graph.nodes.forEach(node => { const layout = layoutForNode(node); if (layout.actualHeightUnits > layout.requestedHeightUnits) issues.push(issue('auto-expanded-node-height', `“${node.title}”已自动适应内容高度。`, 'info', { nodeId: node.id })); }); return issues;
};
export const reachableDialogueNodes = (document: DialogueEditorDocument, entryNodeId: string): ReadonlySet<string> => {
  if (!document.graph.nodes.has(entryNodeId)) return new Set();
  const reached = new Set<string>(), queue = [entryNodeId];
  while (queue.length) { const id = queue.pop()!; if (reached.has(id)) continue; reached.add(id); document.graph.edges.forEach(edge => { if (edge.from.nodeId === id && document.graph.nodes.has(edge.to.nodeId)) queue.push(edge.to.nodeId); }); }
  return reached;
};
export const dialogueEntryHasChoices = (document: DialogueEditorDocument, entryNodeId: string): boolean => {
  for (const id of reachableDialogueNodes(document, entryNodeId)) {
    const node = document.graph.nodes.get(id);
    if (node?.kind === 'choice' && node.outputs.size) return true;
  }
  return false;
};
export const diagnoseDialogueEntry = (document: DialogueEditorDocument, entryNodeId: string): DialogueMapValidationIssue[] => {
  const entry = document.graph.nodes.get(entryNodeId);
  if (!entry) return [issue('missing-entry', '入口不存在。', 'error', { nodeId: entryNodeId })];
  if (entry.kind === 'data') return [issue('data-entry', '文本数据卡不能作为对话入口。', 'error', { nodeId: entryNodeId })];
  const reached = reachableDialogueNodes(document, entryNodeId);
  return [...document.graph.nodes.values()].filter(node => node.kind !== 'data' && !reached.has(node.id)).map(node => issue('entry-unreachable-node', `“${node.title}”无法从入口到达。`, 'warning', { nodeId: node.id }));
};
/** Each output has one destination; inputs may receive multiple edges. */
export const connectDialogueNodes = (document: DialogueEditorDocument, from: DialogueEditorEdge['from'], to: DialogueEditorEdge['to']): string => {
  if (document.graph.nodes.get(from.nodeId)?.kind === 'data' || document.graph.nodes.get(to.nodeId)?.kind === 'data') throw new Error('文本数据卡不能连线。');
  if (from.nodeId === to.nodeId) throw new Error('节点出口不能连接到自身入口。');
  for (const edge of document.graph.edges.values()) {
    if (edge.from.nodeId === from.nodeId && edge.from.portId === from.portId) throw new Error('同一出口只能连接一条线。');
  }
  let id = dialogueEdgeId(from.nodeId, from.portId.split(':').at(-1) ?? 'next'); const base = id;
  for (let index = 1; document.graph.edges.has(id); index++) id = `${base}_${index}`;
  document.graph.edges.set(id, { id, from: { ...from }, to: { ...to } }); return id;
};
export const parseDialogueMapPreset = parseDialogueEditorDocument;
export const validateDialogueMapPreset = validateDialogueEditorDocument;
export const createDialogueMapPreset = createDialogueEditorDocument;
export const cloneDialogueMapPreset = cloneDialogueEditorDocument;
