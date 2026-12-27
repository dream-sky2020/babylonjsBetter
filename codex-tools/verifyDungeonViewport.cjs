require('./electronWorkspace.cjs');
const { app, BrowserWindow } = require('electron');
const assert = require('node:assert/strict');
app.commandLine.appendSwitch('use-angle', 'swiftshader');
app.commandLine.appendSwitch('enable-unsafe-swiftshader');
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false, width: 1500, height: 950,
    webPreferences: { offscreen: true, backgroundThrottling: false } });
  const web = win.webContents;
  const errors = [];
  web.session.webRequest.onBeforeRequest((details, done) => {
    const cancel = !['GET', 'HEAD', 'OPTIONS'].includes(details.method);
    if (cancel) errors.push(details.url);
    done({ cancel });
  });
  web.on('console-message', details => { if (details.level === 'error') errors.push(details.message); });
  const page = code => web.executeJavaScript(code);
  const state = () => page(`(() => {
    const canvas = document.querySelector('.map-scroll canvas');
    const {x,y,width,height} = canvas.getBoundingClientRect();
    const {a,e,f} = canvas.getContext('2d').getTransform();
    return { x,y,width,height,a,e,f,w:canvas.width,h:canvas.height };
  })()`);
  const action = async code => { await page(code); await delay(200); };
  const key = (name, shift = false) => action(`document.body.dispatchEvent(new KeyboardEvent('keydown',{bubbles:true,key:'${name}',shiftKey:${shift}}))`);
  const button = name => action(`[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='${name}').click()`);
  const near = (a,b) => assert.ok(Math.abs(a-b)<0.01, a + ' differs from ' + b);
  try {
    await win.loadURL('http://127.0.0.1:1184/labs/standalone/dungeon-map-canvas-lab/index.html');
    for (let i=0; i<150 && !await page("!!document.querySelector('.map-workbench-preset')?.value"); i++) await delay(100);
    await key('f', true);
    const fit = await state();
    assert.ok(await page("document.querySelector('.dungeon-mini').hidden"), 'Fit obscured the corner');
    const ratio = await page('devicePixelRatio');
    near(fit.w, Math.ceil(fit.width * ratio));
    near(fit.h, Math.ceil(fit.height * ratio));
    await action(`(() => {
      const c = document.querySelector('.map-scroll canvas');
      const r = c.getBoundingClientRect();
      c.parentElement.dispatchEvent(new WheelEvent('wheel',{clientX:r.x+126,clientY:r.y+140,deltaY:-120,bubbles:true,cancelable:true}));
    })()`);
    const zoom = await state();
    assert.ok(zoom.a > fit.a);
    near((126*ratio-fit.e)/fit.a,(126*ratio-zoom.e)/zoom.a);
    near((140*ratio-fit.f)/fit.a,(140*ratio-zoom.f)/zoom.a);
    await action(`(() => { const input=document.querySelector('.map-navigation input');input.focus();input.value='375';input.blur();input.dispatchEvent(new FocusEvent('focusout',{bubbles:true})); })()`);
    const exact = await state();
    near(exact.a, 3.75*ratio);
    const x = Math.round(fit.x+fit.width/2), y = Math.round(fit.y+fit.height/2);
    const drag = async (button, dy = 23) => {
      web.sendInputEvent({type:'mouseDown',x,y,button,clickCount:1});
      await delay(40);
      web.sendInputEvent({type:'mouseMove',x:x+57,y:y+dy,button});
      await delay(60);
      web.sendInputEvent({type:'mouseUp',x:x+57,y:y+dy,button,clickCount:1});
      await delay(100);
    };
    await drag('middle');
    const moved = await state();
    near(moved.e-exact.e,57*ratio);
    near(moved.f-exact.f,23*ratio);
    await action("document.body.dispatchEvent(new KeyboardEvent('keydown',{code:'Space',bubbles:true}))");
    await drag('left');
    await action("document.body.dispatchEvent(new KeyboardEvent('keyup',{code:'Space',bubbles:true}))");
    near((await state()).e-moved.e,57*ratio);
    // Explicitly select a non-centred cell before testing focus.
    for (const type of ['mouseDown','mouseUp']) web.sendInputEvent({type,x:x+45,y:y+35,button:'left',clickCount:1});
    await delay(120);
    const beforeFocus = await state();
    await key('f');
    const focus = await state();
    assert.notEqual(focus.e, beforeFocus.e);
    await key('Escape');
    await key('Tab');
    const expanded = await state();
    assert.ok(expanded.width >= fit.width && expanded.height > fit.height);
    await key('Escape');
    near((await state()).e,focus.e);
    const click = async (button = 'left', count = 1, px = x, py = y) => {
      for (const type of ['mouseDown','mouseUp']) web.sendInputEvent({type,x:px,y:py,button,clickCount:count});
      await delay(150);
    };
    const has = selector => page(`!!document.querySelector(${JSON.stringify(selector)})`);
    await click();
    const count = () => page("[...document.querySelectorAll('.map-workbench-status span')].find(s=>s.textContent.endsWith(' 个对象')).querySelector('strong').textContent");
    assert.equal(await count(),'1');
    assert.ok(!await has('.map-quick, .detail-level'));
    await click('left',2);
    assert.ok(await has('.isolation-panel'), 'double click did not isolate');
    await key('Escape');
    near((await state()).a,focus.a);
    near((await state()).e,focus.e);
    await click('right');
    assert.ok(!await has('.map-quick'));
    assert.equal(await count(),'0');
    await action("document.querySelector('.layer-toggle').click()");
    assert.ok(await has('.observation-menu'));
    await action("document.querySelector('.layer-row button').click()");
    await key('Escape');
    await click();
    assert.equal(await count(),'0','locked layer accepted a click');
    await action("document.querySelector('.layer-toggle').click()");
    await action("document.querySelector('.layer-row button').click()");
    await key('Escape');
    await click();
    assert.equal(await count(),'1');
    const point = await page("(() => {const r=document.querySelector('.mini-plane').getBoundingClientRect();return {x:Math.round(r.x+r.width*.7),y:Math.round(r.y+r.height*.6)};})()");
    await click('left',1,point.x,point.y);
    assert.notEqual((await state()).e,focus.e);
    await key('f');
    for (const value of ['structure','entities','interaction','portal','issues','collision','all']) {
      await action(`(() => {const s=document.querySelector('.observation-switches select');s.value='${value}';s.dispatchEvent(new Event('change',{bubbles:true}));})()`);
    }
    assert.ok(await has('.map-workbench-document-bar .is-saved') || await page("document.querySelector('.map-workbench-status').textContent.includes('已保存')"));
    const beforeSwitch = await state();
    const presets = await page("Array.from(document.querySelector('.map-workbench-preset').options, option => option.value)");
    if (presets.length > 1) {
      const initial = await page("document.querySelector('.map-workbench-preset').value");
      for (const value of [presets.find(item => item !== initial), initial]) {
        await action(`(() => {const p=document.querySelector('.map-workbench-preset');p.value=${JSON.stringify(value)};p.dispatchEvent(new Event('change',{bubbles:true}));})()`);
      }
      near((await state()).e, beforeSwitch.e);
      near((await state()).a, beforeSwitch.a);
    }
    await button('实体展开 3D');
    await delay(900);
    await button('概览');
    const restored = await state();
    near(restored.a, beforeSwitch.a);
    near(restored.e, beforeSwitch.e);
    await key('1');
    near((await state()).a,ratio);
    await key('f',true);
    near((await state()).a,fit.a);
    // Exercise picking after zooming, then a real left/right selection rectangle.
    await key('1');
    for (const type of ['mouseDown', 'mouseUp']) web.sendInputEvent({type,x:x+30,y:y+30,button:'left',clickCount:1});
    await delay(150);
    const status = () => page("document.querySelector('.map-workbench-status').textContent");
    assert.match(await status(),/15, 15/);
    await drag('left', 65);
    assert.match(await status(),/1 个对象/);
    await drag('right', 65);
    assert.match(await status(),/0 个对象/);
    const big = await page("import('/codex-tools/dungeonViewportFixture.jsx').then(m=>m.runLargeMap())");
    console.log(JSON.stringify({fit,zoom,big}));
    assert.equal(big.width,Math.ceil(800*big.dpr));
    assert.equal(big.height,Math.ceil(600*big.dpr));
    assert.ok(big.local < 3000 && big.local > 50);
    assert.ok(big.cached <= 1 && big.edited > 1 && big.edited < big.local && big.idle === 0);
    assert.deepEqual(errors,[]);
    app.exit(0);
  } catch (error) {
    console.error(error,errors);
    app.exit(1);
  }
});
setTimeout(() => app.exit(1),90000).unref();
