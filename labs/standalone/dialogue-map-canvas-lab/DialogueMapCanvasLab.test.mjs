import test from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { readFileSync } from 'node:fs';
import { createServer, loadConfigFromFile } from 'vite';
import react from '@vitejs/plugin-react';
import { JSDOM } from 'jsdom';

test('canvas lab keeps hook order when asynchronous loading reveals the full inspector', async () => {
  const dom = new JSDOM('<div id="root"></div>', { url: 'http://localhost/' });
  const previous = new Map();
  let finishLoad;
  const libraryPromise = new Promise(resolve => { finishLoad = resolve; });
  const viewport = { width: 1600, height: 1200 };
  const paintedText = [];
  Object.defineProperty(dom.window.HTMLElement.prototype, 'clientWidth', { get: () => viewport.width });
  Object.defineProperty(dom.window.HTMLElement.prototype, 'clientHeight', { get: () => viewport.height });
  const context = new Proxy({ measureText: text => ({ width: text.length * 8, actualBoundingBoxRight: text.length * 8, actualBoundingBoxLeft: 0, actualBoundingBoxAscent: 8, actualBoundingBoxDescent: 2 }), fillText: text => paintedText.push(text), setLineDash() {} }, { get(target, key) { return target[key] ?? (() => {}); } });
  dom.window.HTMLCanvasElement.prototype.getContext = () => context;
  dom.window.HTMLCanvasElement.prototype.setPointerCapture = () => {};
  for (const [key, value] of Object.entries({ window: dom.window, document: dom.window.document, localStorage: dom.window.localStorage, HTMLElement: dom.window.HTMLElement, HTMLButtonElement: dom.window.HTMLButtonElement, Node: dom.window.Node, __dialogueTestSavedLibrary: undefined,
    AbortController: dom.window.AbortController, MouseEvent: dom.window.MouseEvent,
    requestAnimationFrame: () => 1, cancelAnimationFrame() {},
    ResizeObserver: class { observe() {} disconnect() {} }, IS_REACT_ACT_ENVIRONMENT: true, __dialogueTestLibrary: libraryPromise })) {
    previous.set(key, globalThis[key]); globalThis[key] = value;
  }
  const { config } = await loadConfigFromFile({ command: 'serve', mode: 'development' });
  const decorators = config.plugins.find(plugin => plugin.name === 'ui-script-decorators');
  const server = await createServer({ configFile: false, resolve: { alias: { '@': resolve('') } },
    cacheDir: `node_modules/.cache/vite-tests/dialogue-canvas-${process.pid}`,
    plugins: [decorators, { name: 'mock-dialogue-storage', enforce: 'pre',
      resolveId(id) { if (id === 'virtual:app-public-assets') return '\0' + id; },
      load(id) {
      if (id === '\0virtual:app-public-assets') return 'export default []';
      if (id.replaceAll('\\\\', '/').endsWith('/dungeonMapPresetRepository.ts')) return 'export const loadDungeonMapDocumentLibraryV2 = async () => (' + JSON.stringify({
        demo: { identity: { name: '参考场景' }, grid: { width: 2, tileIds: ['tile:0,0', 'tile:1,0'] }, entities: [{ id: 'guard', entityType: 'dungeon-agent', name: '守卫' }] },
      }) + ')';
      if (id.replaceAll('\\', '/').endsWith('/dialogueMapPresetRepository.ts')) return `
        export const loadDialogueEditorDocumentLibrary = () => globalThis.__dialogueTestLibrary;
        export const saveDialogueEditorDocumentLibrary = async library => { globalThis.__dialogueTestSavedLibrary = structuredClone(library); };
        export const loadDialogueMapPresetLibrary = loadDialogueEditorDocumentLibrary;
        export const saveDialogueMapPresetLibrary = saveDialogueEditorDocumentLibrary;
      `;
    } }, react()], server: { middlewareMode: true, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true, include: [] }, logLevel: 'error' });
  let root;
  try {
    const React = await import('react');
    const { createRoot } = await import('react-dom/client');
    const { DialogueMapCanvasLab } = await server.ssrLoadModule('/labs/standalone/dialogue-map-canvas-lab/DialogueMapCanvasLab.tsx');
    const { createDialogueEditorDocument, createDialogueEditorNode, connectDialogueNodes, cloneDialogueEditorDocument } = await server.ssrLoadModule('/core/dialogue-map/dialogueMap.ts');
    const { compilePreviewEntry, createDialogueFlowPreviewSession } = await server.ssrLoadModule('/labs/standalone/dialogue-map-canvas-lab/dialogueFlowPreviewSession.ts');
    root = createRoot(document.querySelector('#root'));
    await React.act(async () => root.render(React.createElement(DialogueMapCanvasLab)));
    assert.ok(document.querySelector('.dialogue-empty'));
    const initialDocument = createDialogueEditorDocument('test', 'Test');
    await React.act(async () => { finishLoad({ test: initialDocument, other: createDialogueEditorDocument('other', 'Other') }); await libraryPromise; });
    assert.ok(document.querySelector('.dialogue-lab__inspector'));
    assert.equal(document.querySelector('.dialogue-empty'), null);
    assert.equal(document.querySelector('.preset-filename code').textContent, 'test.json');
    const toolbarButtons = [...document.querySelectorAll('.stage-toolbar__actions button')];
    assert.equal(toolbarButtons[0].textContent, '预览选中节点');
    assert.equal(toolbarButtons[1].textContent, '操作说明');
    assert.equal(toolbarButtons[2].textContent, '撤销');
    const header = document.querySelector('.dialogue-lab__header');
    assert.ok(header.contains(toolbarButtons[0]));
    assert.ok(header.contains(toolbarButtons[1]));
    assert.equal(header.querySelector('.stage-toolbar__toggle').nextElementSibling, toolbarButtons[0]);
    assert.equal(header.querySelector('h1').textContent, '对话地图');
    const status = header.querySelector('.stage-toolbar__meta .server-status');
    assert.ok(status);
    assert.equal(status.previousElementSibling, header.querySelector('.stage-toolbar__meta em'));
    assert.equal(document.querySelector('.dialogue-lab__stage .stage-toolbar'), null);
    const helpButton = toolbarButtons.find(button => button.textContent === '操作说明');
    assert.ok(helpButton);
    const savedState = document.querySelector('.stage-toolbar__meta em').textContent;
    helpButton.focus();
    await React.act(async () => helpButton.click());
    const help = document.querySelector('[role="dialog"]');
    assert.equal(help.getAttribute('aria-labelledby'), 'dialogue-help-title');
    assert.ok(help.textContent.includes('Ctrl+Z'));
    assert.ok(help.textContent.includes('立即断开旧线'));
    assert.equal(document.activeElement, help.querySelector('[aria-label="关闭操作说明"]'));
    await React.act(async () => help.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
    assert.equal(document.querySelector('[role="dialog"]'), null);
    assert.equal(document.activeElement, helpButton);
    assert.equal(document.querySelector('.stage-toolbar__meta em').textContent, savedState);

    const selectContentInPadding = document.querySelector('.stage-toolbar__toggle input');
    assert.equal(selectContentInPadding.checked, false);
    const spacingGroup = [...document.querySelectorAll('.inspector-group')].find(section => section.querySelector(':scope > button strong')?.textContent === '留白设置');
    assert.equal(spacingGroup.querySelector('.inspector-group__heading').getAttribute('aria-expanded'), 'false');
    const { getDialogueCanvasLayout } = await server.ssrLoadModule('/labs/standalone/dialogue-map-canvas-lab/dialogueCanvasLayout.ts');
    const { fitGraphView, graphScreenPoint, zoomGraphViewAtPoint } = await server.ssrLoadModule('/core/ui/node-graph/graphViewport.ts');
    const view = fitGraphView([...initialDocument.graph.nodes.values()].map(node => ({ ...node.position, width: getDialogueCanvasLayout(node).widthUnits * 24, height: getDialogueCanvasLayout(node).actualHeightUnits * 24 })), viewport);
    const initialNode = initialDocument.graph.nodes.values().next().value;
    const at = graphScreenPoint({ x: initialNode.position.x + 120, y: initialNode.position.y + 6 }, view);
    let canvas = document.querySelector('canvas');
    await React.act(async () => {
      canvas.dispatchEvent(new dom.window.MouseEvent('pointerdown', { bubbles: true, clientX: at.x, clientY: at.y }));
      canvas.dispatchEvent(new dom.window.MouseEvent('pointerup', { bubbles: true, clientX: at.x, clientY: at.y }));
    });
    assert.equal(spacingGroup.style.order, '-10');
    assert.equal(spacingGroup.querySelector('.inspector-group__heading').getAttribute('aria-expanded'), 'true');
    assert.ok(spacingGroup.classList.contains('inspector-group--focused'));
    const clickAt = async ({ x, y }) => React.act(async () => {
      canvas.dispatchEvent(new dom.window.MouseEvent('pointerdown', { bubbles: true, clientX: x, clientY: y }));
      canvas.dispatchEvent(new dom.window.MouseEvent('pointerup', { bubbles: true, clientX: x, clientY: y }));
    });
    const inspectorSelection = () => document.querySelector('.inspector-title span').textContent;
    await React.act(async () => selectContentInPadding.click());
    assert.equal(localStorage.getItem('dialogue-map-canvas-lab:select-content-in-padding'), 'true');
    await clickAt(at);
    assert.equal(inspectorSelection(), 'NODE');
    assert.equal(spacingGroup.classList.contains('inspector-group--focused'), false);
    const layout = getDialogueCanvasLayout(initialNode);
    const line = layout.lineRows.values().next().value;
    await clickAt(graphScreenPoint({ x: initialNode.position.x + 120, y: initialNode.position.y + line.rect.y * 24 + 1 }, view));
    assert.equal(inspectorSelection(), 'LINE');
    await clickAt(graphScreenPoint({ x: initialNode.position.x + 120, y: initialNode.position.y + layout.actualHeightUnits * 24 - 2 }, view));
    assert.equal(inspectorSelection(), 'OUTPUT');
    assert.equal(document.querySelector('.stage-toolbar__meta em').textContent, savedState);
    await React.act(async () => selectContentInPadding.click());
    await clickAt(at);
    assert.equal(inspectorSelection(), 'SPACING');
    await React.act(async () => [...spacingGroup.querySelectorAll('button')].find(button => button.textContent === '全部收紧').click());
    assert.ok([...spacingGroup.querySelectorAll('input')].every(input => !input.checked));
    await React.act(async () => spacingGroup.querySelector('input[aria-label="保留标题留白"]').click());
    assert.equal(spacingGroup.querySelector('input[aria-label="保留标题留白"]').checked, true);
    assert.equal(spacingGroup.querySelector('input[aria-label="保留内容顶部留白"]').checked, false);
    assert.equal(spacingGroup.querySelector('input[aria-label="保留底部留白"]'), null);
    assert.equal(spacingGroup.querySelector('input[aria-label="保留内容与出口间距"]'), null);
    const undoButton = [...document.querySelectorAll('.stage-toolbar button')].find(button => button.textContent === '撤销');
    await React.act(async () => undoButton.click());
    assert.equal(spacingGroup.querySelector('input[aria-label="保留标题留白"]').checked, false);
    await React.act(async () => [...document.querySelectorAll('.stage-toolbar button')].find(button => button.textContent === '重做').click());
    assert.equal(spacingGroup.querySelector('input[aria-label="保留标题留白"]').checked, true);
    const headings = [...document.querySelectorAll('.inspector-group__heading')].map(item => item.textContent);
    assert.ok(headings.some(text => text.includes('节点属性')));
    assert.ok(headings.some(text => text.includes('对白 1')));
    assert.ok(headings.some(text => text.includes('选项 1')));
    const group = title => [...document.querySelectorAll('.inspector-group')].find(section => section.querySelector(':scope > button strong')?.textContent === title);
    const dialogues = group('对白'), choices = group('选项');
    assert.ok(dialogues.querySelector('.inspector-collection .inspector-group'));
    assert.ok(choices.querySelector('.inspector-collection .inspector-group'));
    assert.ok(dialogues.textContent.includes('删除选中对白'));
    assert.ok(choices.textContent.includes('删除选中选项及连线'));
    assert.equal(headings.some(text => text.includes('内容与端口')), false);
    const setChoice = async value => React.act(async () => {
      const select = choices.querySelector('select[aria-label="选择选项"]');
      Object.getOwnPropertyDescriptor(dom.window.HTMLSelectElement.prototype, 'value').set.call(select, value);
      select.dispatchEvent(new dom.window.Event('change', { bubbles: true }));
    });
    await setChoice(choices.querySelector('option:nth-child(2)').value);
    assert.equal(choices.style.order, '-10');
    assert.ok(choices.querySelector('.inspector-collection .inspector-group--focused'));
    const deleteChoice = [...choices.querySelectorAll('button')].find(button => button.textContent === '删除选中选项及连线');
    await React.act(async () => deleteChoice.click());
    assert.equal(choices.querySelectorAll('.inspector-collection .inspector-group').length, 0);
    const newCondition = [...document.querySelectorAll('button')].find(button => button.textContent === '＋判断');
    assert.ok(newCondition);
    await React.act(async () => newCondition.click());
    await React.act(async () => group('留白设置').querySelector('.inspector-group__heading').click());
    assert.equal(group('留白设置').querySelectorAll('input').length, 5);
    assert.ok([...group('留白设置').querySelectorAll('input')].every(input => input.checked));
    const formula = group('判断公式');
    assert.ok(formula);
    const input = formula.querySelector('textarea');
    await React.act(async () => {
      Object.getOwnPropertyDescriptor(dom.window.HTMLTextAreaElement.prototype, 'value').set.call(input, '1 + 2 >= 3');
      input.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
    });
    assert.equal(input.value, '1 + 2 >= 3');
    assert.equal(formula.querySelector('select[aria-label="满足方式"]'), null);
    const previewButton = [...document.querySelectorAll('button')].find(button => button.textContent === '预览选中节点');
    await React.act(async () => previewButton.click());
    const dialog = document.querySelector('[role="dialog"]');
    const waitForUi = async (ready, message) => {
      const deadline = Date.now() + 5000;
      while (!ready() && Date.now() < deadline) {
        await React.act(async () => new Promise(resolve => setTimeout(resolve, 20)));
      }
      assert.equal(document.querySelector('.dialogue-flow-error')?.textContent, undefined);
      assert.ok(ready(), message);
    };
    assert.ok(dialog);
    await waitForUi(() => dialog.textContent.includes('1 + 2 >= 3'), 'condition preview');
    const pass = [...dialog.querySelectorAll('button')].find(button => button.textContent === '计算判断并继续');
    await React.act(async () => pass.click());
    assert.ok(dialog.textContent.includes('预览结束'));
    await React.act(async () => dialog.querySelector('[aria-label="关闭预览"]').click());
    assert.equal(document.querySelector('[role="dialog"]'), null);
    await React.act(async () => previewButton.click());
    await React.act(async () => document.querySelector('[role="dialog"]').dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
    assert.equal(document.querySelector('[role="dialog"]'), null);

    await React.act(async () => document.querySelector('.node-list > button').click());
    const draftLine = group('对白').querySelector('textarea');
    assert.ok(draftLine, 'the selected draft line has a text editor');
    await React.act(async () => {
      Object.getOwnPropertyDescriptor(dom.window.HTMLTextAreaElement.prototype, 'value').set.call(draftLine, '未保存的预览正文');
      draftLine.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
    });
    await React.act(async () => previewButton.click());
    const primary = '[data-viewport-layer="ui:dialogue"] [data-ui-document="default_dialogue_ui"]';
    await waitForUi(() => document.querySelector(primary), primary);
    const realDialogue = document.querySelector(primary);
    assert.match(realDialogue.querySelector('[data-ui-node="dialogue-box"]').textContent, /未保存的预览正文/);
    const compareButton = [...document.querySelectorAll('.dp-tools button')].find(button=>button.textContent==='多屏对比');
    await React.act(async () => compareButton.click());
    await waitForUi(() => document.querySelectorAll('.dp-cell [data-ui-document]').length === 4, 'comparison overlays');
    const mirrors=[...document.querySelectorAll('.dp-cell')];
    assert.equal(mirrors.length,4);
    for(const cell of mirrors)assert.match(cell.querySelector('[data-ui-document]').textContent,/未保存的预览正文/);
    await React.act(async () => mirrors[1].querySelector('header button').click());
    assert.equal(document.querySelectorAll('.dp-cell').length,0);
    assert.equal(document.querySelector('.dp-stage .dp-screen').style.width,'2560px');
    const refresh = [...document.querySelectorAll('button')].find(button => button.textContent.includes('刷新 UI 配置'));
    await React.act(async () => refresh.click());
    await waitForUi(() => !realDialogue.isConnected && document.querySelector('[data-ui-document]'), 'script reload');
    const refreshed = document.querySelector('[data-ui-document]');
    assert.match(refreshed.textContent, /未保存的预览正文/);
    await React.act(async () => refreshed.querySelector('[data-dialogue-cancel]').click());
    assert.ok(document.querySelector('[data-dialogue-flow-status="cancelled"]'));
    await React.act(async () => document.querySelector('[aria-label="关闭预览"]').click());
    assert.equal(document.querySelector('[data-viewport-layer="ui:dialogue"]'), null);

    const waitingDraft = cloneDialogueEditorDocument(initialDocument);
    const wait = createDialogueEditorNode('wait', { x: 0, y: 0 }, 'event', 'wait');
    wait.events[0].eventType = 'ready';
    waitingDraft.graph.nodes.set(wait.id, wait);
    const start = waitingDraft.graph.nodes.get('start');
    const firstLine = start.lines.get(start.lineOrder[0]);
    firstLine.text = '收到模拟事件';
    connectDialogueNodes(waitingDraft, { nodeId: wait.id, portId: wait.outputOrder[0] }, { nodeId: start.id, portId: start.inputOrder[0] });
    const unrelated = createDialogueEditorNode('unrelated', { x: 0, y: 0 }, 'condition');
    unrelated.formula = '(';
    waitingDraft.graph.nodes.set(unrelated.id, unrelated);
    assert.ok(compilePreviewEntry(waitingDraft, 'wait').program);
    assert.equal(compilePreviewEntry(waitingDraft, 'unrelated').program, undefined);
    let previewPrompt, presentation;
    const session = createDialogueFlowPreviewSession({ document: waitingDraft,
      ui: { async open({ context }) {
        presentation = context;
        return { update() {}, show() {}, hide() {}, dispose() {} };
      } },
      readAnchor() {}, readMockMemory: () => ({}), onState() {}, onAction() {}, onLog() {},
      onPrompt: value => { previewPrompt = value; },
    });
    try {
      await session.start('wait', 'default_dialogue_ui', {});
      assert.equal(previewPrompt.instruction.kind, 'event');
      assert.equal(session.manager.inspect().waiting, true);
      await React.act(async () => previewPrompt.answer('next'));
      assert.equal(previewPrompt, undefined);
      assert.equal(session.manager.inspect().playback.nodeId, 'start');
      assert.equal(presentation?.['dialogue.text'], '收到模拟事件');
    } finally { session.dispose(); }




    const { parseDialogueEditorDocument } = await server.ssrLoadModule('/core/dialogue-map/dialogueMap.ts');
    const { DialogueFlowPreview } = await server.ssrLoadModule('/labs/standalone/dialogue-map-canvas-lab/DialogueFlowPreviewModal.tsx');
    const chest = parseDialogueEditorDocument(JSON.parse(readFileSync('config/dialogueMapPresets/random_chest_demo.json', 'utf8')));
    const host = document.body.appendChild(document.createElement('div'));
    const chestRoot = createRoot(host);
    try {
      await React.act(async () => chestRoot.render(React.createElement(DialogueFlowPreview, {
        document: chest, startNodeId: 'start', onClose() {}, onLocate() {}, write() {},
      })));
      const choices = () => [...host.querySelectorAll('[data-dialogue-choice]')];
      await waitForUi(() => choices().length === 2, 'chest choices');
      assert.match(choices()[0].textContent, /打开宝箱/);
      await React.act(async () => choices()[0].click());
      await waitForUi(() => host.querySelector('[data-ui-document]')?.textContent.includes('再开一次'), 'chest reward');
      const branches = () => [...host.querySelectorAll('.dp-branches button')];
      assert.deepEqual(branches().map(b => b.textContent), ['1再开一次', '2离开']);
      await React.act(async () => host.querySelector('.dp-branches input').click());
      await React.act(async () => branches()[0].click());
      assert.equal(branches().length, 0);
      const confirm = [...host.querySelectorAll('button')].find(b => b.textContent === '计算判断并继续');
      assert.ok(confirm);
      await React.act(async () => confirm.click());
      assert.equal(branches().length, 2);
      await React.act(async () => host.querySelector('[role="dialog"]').dispatchEvent(
        new dom.window.KeyboardEvent('keydown', {key:'2', bubbles:true})));
      assert.ok(host.querySelector('[data-dialogue-flow-status="ended"]'));
      assert.equal(branches().length, 0);
    } finally {
      await React.act(async () => chestRoot.unmount());
      host.remove();
    }
    for (const [key, inputs, expected, log] of [
      ['parameter_stock_demo', {}, /剩余 (9|10|11)/, /模拟写回/],
      ['parameter_score_demo', { 积分:'20' }, /现有 (22|24|26|28|30|32) 分/, /模拟变量/],
      ['parameter_quest_demo', {}, /已发布任务/, /questId/],
    ]) {
      const logs = [];
      const doc=parseDialogueEditorDocument(JSON.parse(readFileSync('config/dialogueMapPresets/' + key + '.json','utf8')));
      const before=createDialogueEditorNode('before',{x:0,y:0});
      before.lines.get(before.lineOrder[0]).text='领取前';
      before.outputs.set('other-route',{id:'other-route',branch:'choice',label:'另一条路'});
      before.outputOrder.push('other-route');
      doc.graph.nodes.set(before.id,before);
      for(const portId of before.outputOrder) connectDialogueNodes(doc,{nodeId:'before',portId},{nodeId:'start',portId:doc.graph.nodes.get('start').inputOrder[0]});
      let snapshots;
      const sample = createDialogueFlowPreviewSession({
        document:doc,onTimeline:value=>{snapshots=value;},
        ui: { async open() { return { update() {}, show() {}, hide() {}, dispose() {} }; } },
        readAnchor() {}, readMockMemory: () => ({}), onState() {}, onAction() {}, onPrompt() {}, onLog: message => logs.push(message),
      });
      try {
        await sample.start('before','default_dialogue_ui',inputs,42);
        const initial=sample.manager.inspect();
        assert.ok(sample.manager.choose(before.outputOrder[0]));
        await new Promise(resolve => setImmediate(resolve));
        assert.match(sample.manager.inspect().playback.text,expected);
        assert.match(logs.join(' '),log);
        const result=sample.manager.inspect();
        const count=logs.length;
        assert.equal(snapshots.labels.length,2);
        await sample.seek(0);
        assert.deepEqual(sample.manager.inspect().calculation,initial.calculation);
        assert.equal(sample.manager.inspect().playback.text,'领取前');
        await sample.seek(1);
        assert.deepEqual(sample.manager.inspect().playback,result.playback);
        assert.equal(logs.length,count,'history navigation never publishes or executes again');
        await sample.seek(0);
        assert.ok(sample.manager.choose('other-route'));
        await new Promise(resolve=>setImmediate(resolve));
        assert.equal(sample.manager.inspect().playback.text,result.playback.text,'reference and TOML writes must roll back');
        assert.deepEqual(sample.manager.inspect().calculation,result.calculation);
        assert.equal(snapshots.labels.length,2,'new branch replaces old future');
      } finally { sample.dispose(); }
    }

    const toolbarButton = text => [...document.querySelectorAll('.stage-toolbar button')].find(button => button.textContent === text);
    const nodeButtons = () => [...document.querySelectorAll('.node-list > button')];
    const snapshot = async (key = 'test') => {
      await React.act(async () => toolbarButton('保存草稿').click());
      return structuredClone(globalThis.__dialogueTestSavedLibrary[key]);
    };
    const key = async (value, ctrlKey = false, target = canvas, extra = {}) => React.act(async () => target.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: value, ctrlKey, bubbles: true, cancelable: true, ...extra })));
    const contextMenu = async (target, point = { x: 0, y: 0 }) => React.act(async () => target.dispatchEvent(new dom.window.MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: point.x, clientY: point.y })));
    const menuAction = async id => {
      const button = document.querySelector(`[data-command-menu-item="${id}"]`);
      assert.ok(button, id); assert.equal(button.disabled, false, id);
      await React.act(async () => button.click());
    };
    const pointEvent = async (type, at, extra = {}) => React.act(async () => canvas.dispatchEvent(new dom.window.MouseEvent(type, { bubbles: true, clientX: at.x, clientY: at.y, ...extra })));
    const initialGraph = await snapshot(), initialCount = initialGraph.graph.nodes.size;
    await key('Escape');
    await key('c', true);
    assert.equal(status.textContent.trim(), '请先选择节点。');
    assert.ok(status.classList.contains('is-error'));
    assert.equal(status.previousElementSibling.textContent, '已保存');
    const entrySelect = [...document.querySelectorAll('.field')].find(field => field.querySelector(':scope > span')?.textContent === '当前检查入口').querySelector('select');
    const entryBeforeMenu = entrySelect.value;
    await contextMenu(nodeButtons()[1]);
    assert.equal(entrySelect.value, entryBeforeMenu, 'right click alone must not change the check entry');
    await menuAction('copy');
    await key('v', true);
    assert.equal((await snapshot()).graph.nodes.size, initialCount + 1);
    await key('z', true);
    assert.equal((await snapshot()).graph.nodes.size, initialCount);
    await key('a', true);
    await contextMenu(nodeButtons()[0]);
    assert.ok(document.querySelector('[data-command-menu-item="selection"]').textContent.includes(String(initialCount)));
    await menuAction('cut');
    assert.equal((await snapshot()).graph.nodes.size, 0, 'cut removes even the last node');
    await key('z', true);
    assert.deepEqual((await snapshot()).graph, initialGraph.graph, 'cut must undo in one transaction');
    await key('v', true);
    assert.equal((await snapshot()).graph.nodes.size, initialCount * 2);

    // Native text shortcuts cannot cut, select or delete graph nodes.
    await React.act(async () => nodeButtons()[0].click());
    const textInput = group('节点属性').querySelector('input:not(:disabled)');
    const nativeSelect = new dom.window.KeyboardEvent('keydown', { key: 'a', ctrlKey: true, bubbles: true, cancelable: true });
    await React.act(async () => textInput.dispatchEvent(nativeSelect));
    assert.equal(nativeSelect.defaultPrevented, false);
    await key('Delete', false, textInput);
    assert.equal((await snapshot()).graph.nodes.size, initialCount * 2);
    assert.equal(document.querySelector('.dialogue-multi-inspector'), null);

    const openSpacing = async () => {
      const panel = group('留白设置');
      if (panel.querySelector('.inspector-group__heading').getAttribute('aria-expanded') === 'false') await React.act(async () => panel.querySelector('.inspector-group__heading').click());
      return panel;
    };
    let spacing = await openSpacing();
    await React.act(async () => [...spacing.querySelectorAll('button')].find(button => button.textContent === '复制属性').click());
    const sourceSettings = (await snapshot()).graph.nodes.values().next().value.display.whitespace;
    await React.act(async () => nodeButtons()[1].click());
    spacing = await openSpacing();
    const beforeProperties = await snapshot();
    await React.act(async () => [...spacing.querySelectorAll('button')].find(button => button.textContent === '粘贴属性').click());
    const afterProperties = await snapshot();
    assert.deepEqual([...afterProperties.graph.nodes.values()][1].display.whitespace, { header: true, content: true, outputs: true, top: true, height: true, ...sourceSettings });
    assert.deepEqual(afterProperties.graph.edges, beforeProperties.graph.edges);
    await key('z', true);
    assert.deepEqual((await snapshot()).graph, beforeProperties.graph);
    await key('v', true);
    assert.equal((await snapshot()).graph.nodes.size, initialCount * 3, 'property copy must not replace node clipboard');

    // Every preview move stays outside history until pointer release.
    await key('a', true);
    const beforeMove = await snapshot();
    const firstNode = beforeMove.graph.nodes.values().next().value;
    const dragStart = graphScreenPoint({ x: firstNode.position.x + 120, y: firstNode.position.y + 24 }, view);
    const dragDistance = 72 * view.scale;
    await pointEvent('pointerdown', dragStart);
    await pointEvent('pointermove', { x: dragStart.x + dragDistance / 2, y: dragStart.y + dragDistance / 2 });
    await pointEvent('pointermove', { x: dragStart.x + dragDistance, y: dragStart.y + dragDistance });
    assert.deepEqual((await snapshot()).graph, beforeMove.graph, 'preview movement must not modify saved data');
    await pointEvent('pointerup', { x: dragStart.x + dragDistance, y: dragStart.y + dragDistance });
    const afterMove = await snapshot();
    for (const [id, node] of afterMove.graph.nodes) {
      assert.equal(node.position.x - beforeMove.graph.nodes.get(id).position.x, 72);
      assert.equal(node.position.y - beforeMove.graph.nodes.get(id).position.y, 72);
    }
    await key('z', true);
    assert.deepEqual((await snapshot()).graph, beforeMove.graph, 'one undo restores the whole multi-step group drag');
    await pointEvent('pointerdown', dragStart);
    await pointEvent('pointermove', { x: dragStart.x + 36, y: dragStart.y + 36 });
    await key('Escape');
    await pointEvent('pointerup', dragStart);
    assert.deepEqual((await snapshot()).graph, beforeMove.graph, 'Escape cancels the drag without committing');

    await key('Escape');
    const rects = [...beforeMove.graph.nodes.values()].map(node => ({ ...node.position, width: getDialogueCanvasLayout(node).widthUnits * 24, height: getDialogueCanvasLayout(node).actualHeightUnits * 24 }));
    const startBox = graphScreenPoint({ x: Math.min(...rects.map(rect => rect.x)) - 48, y: Math.min(...rects.map(rect => rect.y)) - 48 }, view);
    const endBox = graphScreenPoint({ x: Math.max(...rects.map(rect => rect.x + rect.width)) + 48, y: Math.max(...rects.map(rect => rect.y + rect.height)) + 48 }, view);
    await pointEvent('pointerdown', startBox);
    await pointEvent('pointermove', endBox);
    assert.ok(document.querySelector('.dialogue-marquee').textContent.includes(String(rects.length)));
    await pointEvent('pointerup', endBox);
    assert.ok(document.querySelector('.dialogue-multi-inspector').textContent.includes(`已选 ${rects.length} 个节点`));
    await React.act(async () => nodeButtons()[0].dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true, shiftKey: true })));
    assert.ok(document.querySelector('.stage-status').textContent.includes(`已选 ${rects.length - 1} 个`));
    await pointEvent('pointerdown', startBox, { shiftKey: true });
    await pointEvent('pointermove', endBox, { shiftKey: true });
    await pointEvent('pointerup', endBox, { shiftKey: true });
    assert.ok(document.querySelector('.stage-status').textContent.includes('已选 1 个'));
    const selectedCount = () => Number(document.querySelector('.stage-status').textContent.match(/已选 (\d+) 个/)[1]);
    const modifierListClick = async (index, modifiers) => React.act(async () => nodeButtons()[index].dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true, ...modifiers })));
    await modifierListClick(0, { ctrlKey: true }); assert.equal(selectedCount(), 1, 'Ctrl click cannot deselect');
    await modifierListClick(1, { ctrlKey: true }); assert.equal(selectedCount(), 2);
    await modifierListClick(2, { altKey: true }); assert.equal(selectedCount(), 2, 'Alt click cannot add');
    await modifierListClick(1, { altKey: true }); assert.equal(selectedCount(), 1);
    const firstClick = graphScreenPoint({ x: firstNode.position.x + 24, y: firstNode.position.y + 24 }, view);
    await pointEvent('pointerdown', firstClick, { altKey: true }); await pointEvent('pointerup', firstClick); assert.equal(selectedCount(), 0);
    await pointEvent('pointerdown', firstClick, { ctrlKey: true }); await pointEvent('pointerup', firstClick); assert.equal(selectedCount(), 1);
    await pointEvent('pointerdown', firstClick, { ctrlKey: true }); await pointEvent('pointerup', firstClick); assert.equal(selectedCount(), 1);
    await pointEvent('pointerdown', startBox, { ctrlKey: true });
    await pointEvent('pointermove', endBox); // Releasing Ctrl mid-drag keeps add mode.
    assert.ok(document.querySelector('.dialogue-marquee').textContent.includes('追加'));
    await pointEvent('pointerup', endBox); assert.equal(selectedCount(), rects.length);
    await pointEvent('pointerdown', startBox, { altKey: true });
    await pointEvent('pointermove', endBox);
    assert.ok(document.querySelector('.dialogue-marquee').textContent.includes('减选'));
    assert.equal(selectedCount(), 0);
    await key('Escape'); await pointEvent('pointerup', endBox); assert.equal(selectedCount(), rects.length, 'Escape restores the pre-subtraction selection');
    await pointEvent('pointerdown', startBox, { altKey: true });
    await pointEvent('pointermove', endBox); await pointEvent('pointerup', endBox); assert.equal(selectedCount(), 0);
    await modifierListClick(0, { ctrlKey: true }); await modifierListClick(1, { metaKey: true }); assert.equal(selectedCount(), 2);
    assert.deepEqual((await snapshot()).graph, beforeMove.graph, 'selection modifiers do not edit node data');
    await key('a', true);

    await React.act(async () => document.querySelector('.dialogue-multi-inspector button[aria-expanded]').click());
    const color = document.querySelector('[aria-label="批量颜色"]');
    await React.act(async () => { Object.getOwnPropertyDescriptor(dom.window.HTMLSelectElement.prototype, 'value').set.call(color, 'gray-muted'); color.dispatchEvent(new dom.window.Event('change', { bubbles: true })); });
    const afterColor = await snapshot();
    for (const [id, node] of afterColor.graph.nodes) {
      assert.equal(node.display.colorToken, 'gray-muted');
      assert.deepEqual(node.display.whitespace, beforeMove.graph.nodes.get(id).display.whitespace);
    }
    await key('z', true);
    assert.deepEqual((await snapshot()).graph, beforeMove.graph);

    // Pan gestures never move nodes or create graph history.
    await pointEvent('pointerdown', { x: 20, y: 20 }, { button: 1 });
    await pointEvent('pointermove', { x: 50, y: 50 }, { button: 1 });
    await pointEvent('pointerup', { x: 50, y: 50 }, { button: 1 });
    await key(' ', false, canvas, { code: 'Space' });
    await pointEvent('pointerdown', { x: 20, y: 20 });
    await pointEvent('pointermove', { x: 40, y: 40 });
    await pointEvent('pointerup', { x: 40, y: 40 });
    await React.act(async () => canvas.dispatchEvent(new dom.window.KeyboardEvent('keyup', { key: ' ', code: 'Space', bubbles: true })));
    assert.deepEqual((await snapshot()).graph, beforeMove.graph);

    // Menu and preview own their shortcuts; document shortcuts must not leak through.
    await contextMenu(nodeButtons()[0]);
    await key('Delete');
    assert.equal((await snapshot()).graph.nodes.size, beforeMove.graph.nodes.size);
    await key('Escape');
    await React.act(async () => toolbarButton('预览选中节点').click());
    await key('Delete', false, document.querySelector('[role="dialog"]'));
    assert.equal((await snapshot()).graph.nodes.size, beforeMove.graph.nodes.size);
    await key('Escape', false, document.querySelector('[role="dialog"]'));

    const openPreset = id => React.act(async () => document.querySelector('[data-preset="' + id + '"]').click());
    await openPreset('other');
    assert.equal(document.querySelector('.preset-filename code').textContent, 'other.json');
    canvas = document.querySelector('canvas');
    await key('v', true);
    assert.equal((await snapshot('other')).graph.nodes.size, initialCount + 1, 'node clipboard works across presets');
    await key('a', true); await key('Delete');
    assert.equal((await snapshot('other')).graph.nodes.size, 0);
    await contextMenu(canvas, { x: 200, y: 100 });
    await menuAction('create-event');
    const created = (await snapshot('other')).graph.nodes.values().next().value;
    assert.equal(created.kind, 'event');
    assert.ok(Number.isInteger(created.position.x / 24) && Number.isInteger(created.position.y / 24));

    const newAction = [...document.querySelectorAll('.node-create-actions button')].find(button => button.textContent === '＋执行动作');
    await React.act(async () => newAction.click());
    const actionGraph = (await snapshot('other')).graph;
    const actionNode = [...actionGraph.nodes.values()].find(node => node.kind === 'action');
    const actionLayout = getDialogueCanvasLayout(actionNode);
    const actionRow = actionLayout.lineRows.get(`summary:${actionNode.id}`);
    await React.act(async () => toolbarButton('适配画布').click());
    const actionView = fitGraphView([...actionGraph.nodes.values()].map(node => {
      const layout = getDialogueCanvasLayout(node);
      return { ...node.position, width: layout.widthUnits * 24, height: layout.actualHeightUnits * 24 };
    }), viewport);
    const actionPoint = (x, y) => graphScreenPoint({ x: actionNode.position.x + x * 24, y: actionNode.position.y + y * 24 }, actionView);
    const actionEditor = group('执行地图动作');
    const actionHeading = actionEditor.querySelector('.inspector-group__heading');
    await React.act(async () => actionHeading.click());
    assert.equal(actionHeading.getAttribute('aria-expanded'), 'false');

    await clickAt(actionPoint(actionLayout.widthUnits / 2, actionRow.centerY));
    assert.equal(inspectorSelection(), 'ACTION');
    assert.equal(actionEditor.style.order, '-10');
    assert.ok(actionEditor.classList.contains('inspector-group--focused'));
    assert.equal(actionHeading.getAttribute('aria-expanded'), 'true');
    assert.equal(group('节点属性').style.order, '0');

    await clickAt(actionPoint(actionLayout.widthUnits / 2, actionLayout.header.height / 2));
    assert.equal(inspectorSelection(), 'NODE');
    assert.equal(actionEditor.style.order, '0');
    await React.act(async () => selectContentInPadding.click());
    await clickAt(actionPoint(actionRow.rect.x / 2, actionRow.centerY));
    assert.equal(inspectorSelection(), 'ACTION');
    assert.deepEqual((await snapshot('other')).graph, actionGraph, 'selecting the action does not edit its data');

    const zoomFrom = async (from, scale) => {
      paintedText.length = 0;
      const delta = Math.log(from / scale) * 1000;
      const steps = Math.ceil(Math.abs(delta) / 200);
      await React.act(async () => {
        for (let step = 0; step < steps; step++) canvas.dispatchEvent(new dom.window.WheelEvent('wheel', { deltaY: delta / steps, cancelable: true }));
      });
    };
    await zoomFrom(actionView.scale, .75);
    assert.ok(paintedText.includes('未设置动作'));
    assert.equal(paintedText.includes('地图动作'), false);
    await zoomFrom(.75, .52);
    assert.ok(paintedText.includes('未设置动作'));
    assert.ok(paintedText.includes('执行成功'));
    const compactView = zoomGraphViewAtPoint(actionView, { x: 0, y: 0 }, .52);
    const compactLayout = getDialogueCanvasLayout(actionNode, 'compact');
    const compactRow = compactLayout.lineRows.get(`summary:${actionNode.id}`);
    const compactPoint = (node, { x, y }) => graphScreenPoint({ x: node.position.x + x * 24, y: node.position.y + y * 24 }, compactView);
    assert.equal(compactLayout.actualHeightUnits, actionLayout.actualHeightUnits);
    assert.equal(compactRow.rect.y, compactLayout.header.height);
    await React.act(async () => selectContentInPadding.click());
    await clickAt(compactPoint(actionNode, { x: compactLayout.widthUnits / 2, y: actionRow.rect.y - .5 }));
    assert.equal(inspectorSelection(), 'ACTION');
    assert.equal(group('执行地图动作').style.order, '-10');
    assert.deepEqual((await snapshot('other')).graph, actionGraph);

    const fromPort = actionNode.outputOrder[0], toPort = created.inputOrder[0];
    const fromPoint = compactPoint(actionNode, compactLayout.outputAnchors.get(fromPort));
    const toPoint = compactPoint(created, getDialogueCanvasLayout(created, 'compact').inputAnchors.get(toPort));
    await pointEvent('pointerdown', fromPoint);
    await pointEvent('pointermove', toPoint);
    await pointEvent('pointerup', toPoint);
    const connected = (await snapshot('other')).graph;
    assert.deepEqual([...connected.edges.values()].map(edge => [edge.from.portId, edge.to.portId]), [[fromPort, toPort]]);
    await zoomFrom(.52, actionView.scale);
    assert.ok(paintedText.includes('地图动作'));

    const actionField = label => [...group('执行地图动作').querySelectorAll('label')]
      .find(element => element.querySelector(':scope > span')?.textContent === label);
    const changeSelect = (label, value) => React.act(async () => {
      const select = actionField(label).querySelector('select');
      Object.getOwnPropertyDescriptor(dom.window.HTMLSelectElement.prototype, 'value').set.call(select, value);
      select.dispatchEvent(new dom.window.Event('change', { bubbles: true }));
    });
    await changeSelect('动作类型', 'actor-teleport');
    await changeSelect('参考地图（仅编辑时使用）', 'demo');
    await changeSelect('目标角色', 'guard');
    await React.act(async () => [...group('执行地图动作').querySelectorAll('button')]
      .find(button => button.textContent === '在地图格阵中选择').click());
    await React.act(async () => group('执行地图动作').querySelector('[aria-label="格子 1,0"]').click());
    assert.deepEqual((await snapshot('other')).graph.nodes.get(actionNode.id).action,
      { type: 'actor-teleport', targetEntityId: 'guard', tileId: 'tile:1,0' });

    await changeSelect('动作类型', 'actor-move-step');
    await changeSelect('目标角色', '$dungeon-player');
    await changeSelect('移动方向', 'west');
    assert.deepEqual((await snapshot('other')).graph.nodes.get(actionNode.id).action,
      { type: 'actor-move-step', targetEntityId: '$dungeon-player', direction: 'west' });

    const newData = [...document.querySelectorAll('.node-create-actions button')].find(button => button.textContent === '＋文本数据');
    await React.act(async () => newData.click());
    const dataPanel = group('文本数据');
    const editors = [...dataPanel.querySelectorAll('textarea')];
    assert.deepEqual(editors.map(editor => editor.labels[0].querySelector('span').textContent), ['属性配置', '显示模板']);
    const sourceMode = dataPanel.querySelector('select');
    const editValue = (input, value, event) => React.act(async () => {
      Object.getOwnPropertyDescriptor(Object.getPrototypeOf(input), 'value').set.call(input, value);
      input.dispatchEvent(new dom.window.Event(event, { bubbles: true }));
    });
    await editValue(sourceMode, 'toml', 'change');
    await editValue(editors[0], 'oil = { value = 22, max = 35 }', 'input');
    await editValue(editors[1], '油脂 {oil.value} / {oil.max}', 'input');
    await React.act(async () => toolbarButton('适配画布').click());
    assert.ok(paintedText.includes('油脂 22 / 35'));
    const dataNode = [...(await snapshot('other')).graph.nodes.values()].find(node => node.kind === 'data');
    assert.equal(dataNode.displayTemplate, '油脂 {oil.value} / {oil.max}');
    await editValue(editors[1], '油脂 {oil.value} [{oil.min}, {oil.max}]', 'input');
    assert.match(dataPanel.querySelector('[role="status"]').textContent, /oil\.min/);

    const { formatBindings, parseBindings, bindingSource } = await server.ssrLoadModule('/core/dialogue-map/dialogueBindingsToml.ts');
    const folder = 'config/dialogueMapPresets/';
    const index = JSON.parse(readFileSync(folder + 'index.json','utf8'));
    for (const { file } of Object.values(index.presets)) {
      const raw = JSON.parse(readFileSync(folder + file,'utf8'));
      assert.equal(typeof raw.textVariables,'string',file);
      assert.ok(!Object.hasOwn(raw,'textVariablesSource'),file);
      const vars = parseDialogueEditorDocument(raw).textVariables ?? {};
      assert.deepEqual(parseBindings(formatBindings(vars)),vars,file);
    }
    assert.throws(() => parseBindings('[inputs]\nx = {type="integer", ref=true, default=0}'));
    assert.throws(() => parseBindings('[inputs]\nx = {type="json", default="["}'));
    assert.throws(() => parseBindings('[inputs]\nx = {key="a", path="b..c"}'));
    const source = '# actor\n[inputs]\nstatus = {key="dungeon.session", path="status"}\n"等级" = 0\nflag = false\n[inputs."背包"]\ntype = "json"\ndefault = \'{"count":2}\'';
    const box = document.querySelector('textarea[aria-label="文本变量与入参 TOML"]');
    const preview = document.querySelector('.bindings-preview');
    box.closest('details').open = true;
    await editValue(box,source,'input');
    assert.equal(preview.querySelectorAll('.binding-row').length,4);
    assert.match(preview.textContent,/dungeon.session → status/);
    assert.match(preview.textContent,/默认值 false/);
    assert.match(preview.textContent,/"count": 2/);
    const saved = await snapshot('other');
    assert.equal(saved.textVariablesSource,source);
    assert.equal(saved.textVariables.等级.defaultValue,0);
    const bindingsPanel = () => document.querySelector('.bindings-editor').closest('details');
    await openPreset('test');
    assert.equal(bindingsPanel().open,true);
    assert.equal(bindingsPanel().querySelector('textarea').value,'[inputs]\n');
    bindingsPanel().open = false;
    await openPreset('other');
    assert.equal(bindingsPanel().open,false);
    assert.equal(bindingsPanel().querySelector('textarea').value,source);
    bindingsPanel().open = true;
    assert.equal(bindingSource(saved.textVariables,source),source);
    await editValue(box,source+'\n[','input');
    assert.equal(box.getAttribute('aria-invalid'),'true');
    assert.equal(preview.querySelectorAll('.binding-row').length,4);
    await React.act(async () => document.querySelector('.bindings-editor [role="alert"] button').click());
    assert.equal(box.value,source);
    await editValue(box,'[inputs]\n','input');
    assert.equal(preview.querySelectorAll('.binding-row').length,0);
    await React.act(async () => toolbarButton('撤销').click());
    assert.equal(box.value,source);

    // Editing another preset and previewing it must preserve the active graph.
    const row = id => document.querySelector('[data-preset="' + id + '"]');
    await contextMenu(row('test'));
    await React.act(async () => [...document.querySelectorAll('.dl-menu button')].find(b => b.textContent.startsWith('编辑名称')).click());
    const form = document.querySelector('.dl-dialog');
    assert.ok(form.elements.key.readOnly);
    form.elements.folder.value = '主线/第一章';
    form.elements.tags.value = '村庄，守卫,村庄';
    form.elements.description.value = '剧情开场';
    await React.act(async () => form.querySelector('[type=submit]').click());
    const classified = await snapshot('test');
    assert.equal(classified.category,'主线/第一章');
    assert.deepEqual(classified.tags,['村庄','守卫']);
    assert.equal(classified.description,'剧情开场');
    const search = document.querySelector('.dl-search input');
    await editValue(search,'村庄 开场','input');
    assert.ok(row('test'));
    assert.equal(row('other'),null);
    await editValue(search,'','input');
    const toggle = document.querySelector('.dl-tools button:last-child');
    await React.act(async () => toggle.click());
    await openPreset('test');
    assert.ok(document.querySelector('[aria-label="关闭预览"]'));
    assert.equal(document.querySelector('.preset-filename code').textContent,'other.json');
    await React.act(async () => document.querySelector('[aria-label="关闭预览"]').click());
    await React.act(async () => toggle.click());
    const drop = new dom.window.Event('drop',{bubbles:true,cancelable:true});
    Object.defineProperty(drop,'dataTransfer',{value:{getData:()=> 'other'}});
    await React.act(async () => document.querySelector('.dl-folder[title="主线/第一章"]').dispatchEvent(drop));
    assert.equal((await snapshot('other')).category,'主线/第一章');
    await React.act(async () => toolbarButton('撤销').click());
    assert.equal((await snapshot('other')).category,undefined);
  } finally {
    if (root) { const React = await import('react'); await React.act(async () => root.unmount()); }
    await server.close(); dom.window.close();
    for (const [key, value] of previous) { if (value === undefined) delete globalThis[key]; else globalThis[key] = value; }
  }
});
