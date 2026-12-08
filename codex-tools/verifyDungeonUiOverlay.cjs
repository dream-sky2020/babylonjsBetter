require('./electronWorkspace.cjs');
const { app, BrowserWindow } = require('electron');
const assert = require('node:assert/strict');
app.commandLine.appendSwitch('use-angle', 'swiftshader'); app.commandLine.appendSwitch('enable-unsafe-swiftshader');
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
app.whenReady().then(async () => {
  const window = new BrowserWindow({ show: false, width: 1440, height: 1000, webPreferences: { offscreen: true, backgroundThrottling: false, partition: `ui-overlay-${process.pid}` } });
  const errors = []; window.webContents.on('console-message', info => { if (info.level === 'error') errors.push(info.message); });
  const page = code => window.webContents.executeJavaScript(code);
  const until = async code => { const end = Date.now() + 90000; while (!await page(code)) { if (Date.now() > end) throw new Error(`Timed out: ${code}`); await pause(100); } };
  const measureHud = () => page(`(() => {
    const doc = document.querySelector('[data-ui-document="dungeon_hud_demo"]');
    const viewport = doc.parentElement.getBoundingClientRect();
    const button = doc.querySelector('button').getBoundingClientRect();
    const bottom = doc.querySelector('[data-ui-node="bottom-panel"]').getBoundingClientRect();
    return { viewportWidth: viewport.width, mode: doc.parentElement.dataset.uiDisplayMode,
      transform: getComputedStyle(doc).transform, buttonWidth: button.width, bottomWidth: bottom.width,
      bottomHeight: bottom.height, bottomGap: viewport.bottom - bottom.bottom };
  })()`);
  try {
    await window.loadURL('http://127.0.0.1:1184/labs/composable/dungeon-ui-overlay-lab/index.html');
    await until(`!!document.querySelector('[data-ui-document="dungeon_hud_demo"] button') && document.querySelector('.lab-global-status').textContent.startsWith('已组合')`);
    const info = await page(`(()=>{const root=document.querySelector('[data-ui-document="dungeon_hud_demo"]'); const viewport=document.querySelector('.lab-viewport'); const r=viewport.getBoundingClientRect(); const blank=document.elementFromPoint(r.right-20,r.bottom-20); return {text:root.textContent, background:getComputedStyle(root).backgroundImage, blank:blank?.className, visible:!!document.querySelector('[data-viewport-layer="ui:dungeon-hud"]:not([hidden])')};})()`);
    assert.match(info.text, /地图：/); assert.equal(info.background, 'none'); assert.equal(info.visible, true); assert.match(String(info.blank), /lab-babylon-canvas/);
    const initial = await measureHud();
    assert.equal(initial.mode, 'viewport');
    assert.equal(initial.transform, 'none');
    window.setContentSize(1100, 720);
    await until(`document.querySelector('[data-ui-document="dungeon_hud_demo"]').offsetWidth < ${initial.viewportWidth - 100}`);
    const narrow = await measureHud();
    assert.equal(narrow.buttonWidth, initial.buttonWidth);
    assert.equal(narrow.bottomHeight, initial.bottomHeight);
    assert.equal(narrow.bottomGap, initial.bottomGap);
    assert.equal(narrow.bottomWidth, narrow.viewportWidth - 96);
    const separator = 'document.querySelector(\'[aria-label="调整操作面板宽度"]\')';
    await page(`${separator}.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true })); void 0`);
    await until(`document.querySelector('[data-ui-document="dungeon_hud_demo"]').offsetWidth !== ${Math.round(narrow.viewportWidth)}`);
    assert.equal((await measureHud()).buttonWidth, initial.buttonWidth);
    const before = await page(`document.querySelector('[data-ui-node="map"]').textContent`);
    const rect = await page(`document.querySelector('[data-ui-document="dungeon_hud_demo"] button').getBoundingClientRect().toJSON()`);
    const x=Math.round(rect.x+rect.width/2), y=Math.round(rect.y+rect.height/2);
    window.webContents.sendInputEvent({type:'mouseDown',button:'left',clickCount:1,x,y}); await pause(70); window.webContents.sendInputEvent({type:'mouseUp',button:'left',clickCount:1,x,y});
    await until(`document.querySelector('[data-ui-node="map"]').textContent !== ${JSON.stringify(before)}`);
    const after = await page(`document.querySelector('[data-ui-node="map"]').textContent`);

    await window.loadURL('http://127.0.0.1:1184/labs/composable/dungeon-minimap-lab/index.html');
    const mapRoot = 'document.querySelector(\'[data-ui-document="dungeon_minimap"]\')';
    await until(`Boolean(${mapRoot}?.querySelector('canvas'))`);
    const measureMinimap = () => page(`(() => {
      const doc = ${mapRoot};
      const parent = doc.parentElement.getBoundingClientRect();
      const map = doc.querySelector('canvas').getBoundingClientRect();
      return [doc.parentElement.dataset.uiDisplayMode, map.width, parent.right - map.right];
    })()`);
    assert.deepEqual(await measureMinimap(), ['viewport', 384, 16]);
    window.setContentSize(1450, 920);
    await until(`${mapRoot}.offsetWidth > 700`);
    assert.deepEqual(await measureMinimap(), ['viewport', 384, 16]);

    await window.loadURL('http://127.0.0.1:1184/labs/composable/dialogue-test-lab/index.html');
    const hints = 'document.querySelector(\'[data-ui-document="input_hints_default"]\')';
    await until(`Boolean(${hints} && document.querySelector('[data-dialogue-test]') && !document.querySelector('[data-dialogue-test]').disabled)`);
    await page(`document.querySelector('[data-dialogue-test]').click(); void 0`);
    const dialogue = 'document.querySelector(\'[data-ui-document="dialogue_test_ui"]\')';
    await until(`Boolean(${dialogue})`);
    assert.deepEqual(await page(`[${hints}.parentElement.dataset.uiDisplayMode, ${dialogue}.parentElement.dataset.uiDisplayMode,
      ${dialogue}.offsetWidth, getComputedStyle(${dialogue}).transform !== 'none']`), ['viewport', 'fit', 1600, true]);

    await window.loadURL('http://127.0.0.1:1184/labs/standalone/ui-preview-canvas-lab/index.html?preset=dungeon_hud_demo');
    const editorDoc = 'document.querySelector(\'[data-ui-document="dungeon_hud_demo"]\')';
    const setPreview = (index, value) => page(`(() => {
      const select = document.querySelectorAll('#ui-workbench-view-settings select')[${index}];
      select.value = ${JSON.stringify(value)};
      select.dispatchEvent(new Event('change', { bubbles: true }));
    })()`);
    await until(`Boolean(${editorDoc} && document.querySelector('#ui-workbench-view-settings select'))`);
    await setPreview(0, '490x677');
    await until(`${editorDoc}.offsetWidth === 490`);
    assert.equal(await page(`${editorDoc}.querySelector('button').offsetWidth`), 190);
    await setPreview(1, 'fit');
    await until(`${editorDoc}.offsetWidth === 1280`);
    assert.ok(await page(`Boolean(document.querySelector('.stage-toolbar .is-saved'))`));
    assert.deepEqual(errors, []);
    console.log(JSON.stringify({passed:true, checks:['HUD reflows after window and sidebar resizing','bottom border follows viewport; buttons stay fixed and clickable','minimap stays anchored','input hints and dialogue use different modes together','editor preview compares both modes without marking the document dirty'], before, after},null,2));
    window.destroy(); app.exit(0);
  } catch (error) { console.error(error.stack ?? String(error), errors); window.destroy(); app.exit(1); }
});
