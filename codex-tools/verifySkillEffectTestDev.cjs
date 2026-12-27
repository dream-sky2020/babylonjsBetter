const { resolveRepoPath } = require('./electronWorkspace.cjs');
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const assert = require('node:assert/strict');
const origin = process.env.LAB_SETTINGS_ORIGIN ?? 'http://127.0.0.1:1184';
app.commandLine.appendSwitch('use-angle', 'swiftshader');
app.commandLine.appendSwitch('enable-unsafe-swiftshader');
app.setPath('userData',process.cwd());
app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false, width: 1440, height: 1000,
    webPreferences: { offscreen: true, backgroundThrottling: false, partition: `lab-config-${Date.now()}` } });
  const errors = [], writes = [];
  win.webContents.on('console-message', details => { if (details.level === 'error' && !details.message.includes('ERR_CONNECTION_REFUSED') && !details.message.includes("Blocked attempt to show a 'beforeunload'")) errors.push(details.message); });
  win.webContents.session.webRequest.onBeforeRequest({ urls: ['http://127.0.0.1/*'] }, (details, callback) => {
    const write = !['GET', 'HEAD', 'OPTIONS'].includes(details.method);
    if (write) writes.push(details.url);
    callback({ cancel: write });
  });
  const configs = Object.fromEntries(fs.readdirSync(resolveRepoPath('config/labs')).filter(name => name.endsWith('.json'))
    .map(name => { const doc = JSON.parse(fs.readFileSync(resolveRepoPath(`config/labs/${name}`), 'utf8')); return [doc.labId, doc]; }));
  // Keep configuration and save-directory discovery isolated from the project.
  const source = `(() => {
    const originals = ${JSON.stringify(configs)};
    const fetchOriginal = window.fetch.bind(window);
    window.fetch = async (input, init = {}) => {
      const url = new URL(typeof input === 'string' ? input : input.url, location.href);
      if (url.pathname === '/api/lab-saves' && JSON.parse(init.body).action === 'directory')
        return new Response(JSON.stringify({path:'saves/skill-effect-test-lab'}));
      if (!url.pathname.startsWith('/api/lab-configs/')) return fetchOriginal(input, init);
      const id = url.pathname.split('/').pop(), key = 'verify-lab-config:' + id;
      const response = (data, status = 200) => Promise.resolve(new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } }));
      if (init.method === 'PUT') {
        if (window.failConfigSave) return response({ error: '模拟保存冲突' }, 409);
        const body = JSON.parse(init.body);
        sessionStorage.setItem(key, JSON.stringify(body.data));
        return response({ data: body.data, revision: 'test-saved' });
      }
      const data = JSON.parse(sessionStorage.getItem(key) || JSON.stringify(originals[id]));
      return response({ data, revision: 'test-loaded' });
    };
  })();`;
  await win.loadURL('about:blank');
  win.webContents.debugger.attach('1.3');
  await win.webContents.debugger.sendCommand('Page.enable');
  await win.webContents.debugger.sendCommand('Page.addScriptToEvaluateOnNewDocument', { source });
  const page = code => win.webContents.executeJavaScript(code);
  const wait = async code => {
    const deadline = Date.now() + 90000;
    while (!await page(code)) {
      if (Date.now() > deadline) throw new Error(`页面未就绪：${await page('document.body.innerText.slice(0, 1800)')}`);
      await new Promise(resolve => setTimeout(resolve, 100));
    }
  };

  const url = origin + '/labs/composable/skill-effect-test-lab/index.html';
  const open = async () => {
    await win.loadURL(url);
    await page("window.f=k=>document.querySelector('[data-fx='+k+']');true");
    await wait("f('preset') && f('preset').options.length && !f('play').disabled");
  };
  await open();
  await page(`for(const [key,value] of [['preset','demo_fire_power'],['speed','1.5']]){
    f(key).value=value;f(key).dispatchEvent(new Event('change',{bubbles:true}))
  }`);
  await wait("!f('play').disabled && f('editor').href.includes('demo_fire_power')");
  await page("document.querySelector('[data-lab-config-save]').click()");
  await wait("!!sessionStorage.getItem('verify-lab-config:skill-effect-test-lab')");
  await open();
  assert.ok(await page("f('preset').value==='demo_fire_power' && f('speed').value==='1.5'"));
  const href=await page("f('editor').href");
  assert.equal(new URL(href).searchParams.get('presetId'),'demo_fire_power');
  await win.loadURL(href);
  await wait("document.querySelector('#configId')?.value==='demo_fire_power'");
  await win.loadURL(origin + '/labs/composable/dungeon-interaction-lab/index.html');
  await wait("document.querySelector('.lab-global-status')?.textContent.startsWith('已组合') && !!document.querySelector('[data-fx=preset]')");
  assert.ok(await page("document.querySelector('#lab-panel-content-skill-effect').hidden && !document.querySelector('[data-fx=preset]').options.length"));
  await page("document.querySelector('[data-lab-panel=skill-effect] .lab-card-collapse').click()");
  await wait("document.querySelector('[data-fx=preset]').options.length && !document.querySelector('[data-fx=play]').disabled");
  assert.ok(await page("!document.querySelector('[data-fx=pick]').checked"));
  assert.deepEqual(writes,[]);
  assert.deepEqual(errors,[]);
  console.log('Lab config saved and restored in isolation. Editor opened the selected ID. Dungeon module loaded its panel on demand.');
  win.destroy();app.exit(0);
}).catch(error=>{console.error(error);app.exit(1)});
