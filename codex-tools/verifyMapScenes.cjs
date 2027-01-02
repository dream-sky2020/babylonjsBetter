const { resolveRepoPath } = require('./electronWorkspace.cjs');
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const reportPath = resolveRepoPath('node_modules/.cache/map-scenes.json');
const output = (value) => fs.writeFileSync(reportPath, JSON.stringify(value, null, 2));
app.commandLine.appendSwitch('use-angle', 'swiftshader');
app.commandLine.appendSwitch('enable-unsafe-swiftshader');
app.whenReady().then(async () => {
  const window = new BrowserWindow({
    show: false,
    width: 1550,
    height: 1000,
    webPreferences: { partition: 'map-scenes', offscreen: true, backgroundThrottling: false },
  });
  const errors = [],
    mutations = [];
  window.webContents.on('console-message', (details) => {
    if (details.level === 'error') errors.push(details.message);
  });
  window.webContents.session.webRequest.onBeforeRequest(
    { urls: ['http://127.0.0.1:1184/*'] },
    (details, callback) => {
      if (!['GET', 'HEAD', 'OPTIONS'].includes(details.method)) {
        mutations.push(details.url);
        callback({ cancel: true });
      } else callback({});
    },
  );
  try {
    await window.loadURL('http://127.0.0.1:1184/labs/standalone/dungeon-map-canvas-lab/index.html');
    const result = await window.webContents.executeJavaScript(`(async () => {
      const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
      const require = (value, message) => { if (!value) throw new Error(message); };
      const button = text => [...document.querySelectorAll('button')].find(element => element.textContent.trim() === text);
      const change = (element, value) => { require(element, 'Missing control');
        const type = element.tagName === 'SELECT' ? HTMLSelectElement : HTMLInputElement;
        Object.getOwnPropertyDescriptor(type.prototype, 'value').set.call(element, value);
        element.dispatchEvent(new Event(element.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true })); };

      async function until(fn,what){
        for(let i=0;i<450;i++){
          const error=document.querySelector('.dungeon-map-3d__error');
          if(error)throw Error(error.textContent);
          if(fn())return;
          await wait(100);
        }
        throw Error('Timeout '+what);
      }
      const select=()=>document.querySelector('[aria-label="当前地图预设"]');
      await until(()=>select()?.querySelector('option[value="dungeon_interaction_test"]'),'map');
      change(select(),'dungeon_interaction_test');await wait(400);
      const canvas=()=>document.querySelector('.dungeon-map-3d__canvas');
      require(!canvas().dataset.scene,'Game loaded before use');
      const show=async (label,scene,count)=>{
        button(label).click();await wait(300);
        await until(()=>canvas().dataset.scene===scene&&canvas().dataset.scenes===String(count)&&!document.querySelector('.dungeon-map-3d__help'),label);
        await wait(500);
      };
      await show('3D','logic',1);
      window.showMap=show;
      return canvas().width;
    })()`);
    const capture = async (name) => {
      const shot = await window.webContents.capturePage(undefined, { stayHidden: true, stayAwake: true });
      fs.writeFileSync(resolveRepoPath('node_modules/.cache/map-' + name + '.png'), shot.toPNG());
    };
    await capture('logic');
    await window.webContents.executeJavaScript(`(async()=>{
      const zoom=document.querySelector('[aria-label="放大地图"]');
      for(let i=0;i<7;i++)zoom.click();
      await new Promise(r=>setTimeout(r,450));
      if(Number(document.querySelector('[aria-label="缩放百分比"]').dataset.percent)<150)throw Error('Failed to zoom in');
    })()`);
    await capture('logic-detail');
    await window.webContents.executeJavaScript(
      `[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='重置视角').click()`,
    );
    for (const [label, scene, count, name] of [
      ['完整场景', 'game', 2, 'game3d'],
      ['2D', 'game', 2, 'game2d'],
      ['3D', 'game', 2, 'orbit'],
      ['逻辑', 'logic', 2, 'return'],
      ['释放场景', 'logic', 1, 'released'],
    ]) {
      await window.webContents.executeJavaScript(
        'window.showMap(' + JSON.stringify(label) + ',' + JSON.stringify(scene) + ',' + count + ')',
      );
      await capture(name);
      if (name === 'game2d') {
        // The test map's box starts at (2,23). Grab its opposite cell (3,24).
        const web = window.webContents;
        const [x, y, step] = await web.executeJavaScript(`(()=>{
          const rect=document.querySelector('.dungeon-map-3d__canvas').getBoundingClientRect();
          const step=.9*Math.min(rect.width/17,rect.height/31);
          return [Math.round(rect.x+rect.width/2+4.5*step),Math.round(rect.y+rect.height/2+9.5*step),Math.round(step)];
        })()`);
        const move = async (type, dy) => {
          web.sendInputEvent({
            type,
            button: 'left',
            x,
            y: y + dy,
            clickCount: 1,
            modifiers: type === 'mouseMove' ? ['leftButtonDown'] : [],
          });
          await new Promise((r) => setTimeout(r, 250));
        };
        await move('mouseDown', 0);
        await move('mouseMove', step * 2);
        await move('mouseUp', step * 2);
        const row = () =>
          web.executeJavaScript(
            `document.querySelector('[data-object-id="entity:push-multi-crate"]')?.textContent`,
          );
        const moved = await row();
        if (!/2, *25/.test(moved)) throw Error('Box drag: ' + moved);
        await web.executeJavaScript(`document.querySelector('button[title="撤销最近一次数据修改"]').click()`);
        await new Promise((r) => setTimeout(r, 400));
        if (!/2, *23/.test(await row())) throw Error('Box undo failed');
      }
    }
    if (errors.length || mutations.length) throw Error('Browser error');
    output({ passed: true, result, errors, mutations });
    app.exit(0);
  } catch (error) {
    output({ passed: false, error: String(error), errors, mutations });
    app.exit(1);
  }
});
setTimeout(() => {
  output({ passed: false, error: 'timeout' });
  app.exit(1);
}, 140000).unref();
