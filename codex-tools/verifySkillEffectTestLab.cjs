const { resolveRepoPath } = require('./electronWorkspace.cjs');
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const { sep } = require('node:path');
const { pathToFileURL } = require('node:url');
const assert = require('node:assert/strict');
if (!process.env.SKILL_EFFECT_NATIVE_GPU) {
  app.commandLine.appendSwitch('use-angle', 'swiftshader');
  app.commandLine.appendSwitch('enable-unsafe-swiftshader');
}
app.setPath('userData',process.cwd());
app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false, width: 1440, height: 1000, webPreferences: { offscreen: true, backgroundThrottling: false } });
  const errors = [], network = [];
  win.webContents.setAudioMuted(true);
  win.webContents.on('console-message', details => { if (details.level === 'error') {errors.push(details.message); console.error(details.message)} });
  const builtResources = pathToFileURL(resolveRepoPath('node_modules/.cache/skill-effect-test-build/resources') + sep).href;
  const publicResources = pathToFileURL(resolveRepoPath('public/resources') + sep).href;
  win.webContents.session.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*', 'file://*/*'] }, (details, callback) => {
    if (details.url.startsWith(builtResources)) callback({ redirectURL: publicResources + details.url.slice(builtResources.length) });
    else if (details.url.startsWith('file:')) callback({ cancel: false });
    else { network.push(details.url); callback({ cancel: true }); }
  });
  const page = source => win.webContents.executeJavaScript(source);
  const wait = async expression => {
    const deadline = Date.now() + 30000;
    while (!await page(expression)) {
      if (Date.now() > deadline) throw new Error(`超时：${expression}\n${await page('document.body.innerText.slice(0, 2000)')}`);
      await new Promise(resolve => setTimeout(resolve, 100));
    }
  };

  await win.loadFile(resolveRepoPath('node_modules/.cache/skill-effect-test-build/labs/composable/skill-effect-test-lab/index.html'));
  await page(`window.f=k=>document.querySelector('[data-fx="'+k+'"]');
    window.change=(k,v)=>{f(k).value=v;f(k).dispatchEvent(new Event('change',{bubbles:true}))};
    window.choose=id=>change('preset',id);
    window.instances=()=>Array.from(f('instances').children);
    window.press=k=>f(k).click();true`);
  await wait("f('play') && !f('play').disabled && f('inputs').children.length===2");
  assert.equal(await page("f('preset').value"),'demo_fire_volley');
  assert.equal(await page("f('inputs').querySelectorAll('textarea').length"),2);
  await page("change('speed',0.5);press('play')");
  await wait("f('status').textContent.startsWith('播放中') && instances()[0].textContent.includes('/')");
  await new Promise(resolve=>setTimeout(resolve,800));
  await page("press('pause')");
  await wait("f('pause').textContent==='继续'");
  fs.writeFileSync(resolveRepoPath('node_modules/.cache/skill-effect-panel.png'),(await win.webContents.capturePage()).toPNG());
  const frame=await page("instances()[0].textContent");
  await new Promise(resolve=>setTimeout(resolve,250));
  assert.equal(await page("instances()[0].textContent"),frame);
  await page("change('frameIndex',36)");
  await wait("f('scrub').value==='36' && instances()[0]?.textContent.includes('36/')");
  await page("press('next')");
  await wait("instances()[0]?.textContent.includes('37/')");
  await page("press('prev')");
  await wait("instances()[0]?.textContent.includes('36/')");
  await page("f('scrub').value=12; f('scrub').dispatchEvent(new Event('input'))");
  await wait("instances()[0]?.textContent.includes('12/')");
  await page("change('from',10);change('to',15);press('range');press('runFrame')");
  const loopId=await page("instances()[0].dataset.instance");
  await new Promise(resolve=>setTimeout(resolve,550));
  assert.ok(await page("+f('scrub').value>=10 && +f('scrub').value<=15 && f('pause').textContent==='暂停'"));
  assert.equal(await page("instances()[0].dataset.instance"),loopId);
  await page("press('range');press('stop');press('markers');change('x',120);change('radius',30);press('play')");
  await wait("f('status').textContent.startsWith('播放中') && document.querySelector('.fx-markers span')");
  const landing=await page("document.querySelector('.fx-markers span').style.cssText");
  const lockedSeed=await page("f('seed').value");
  await page("press('stop');press('roll');change('x',-220);f('inputs').querySelector('textarea').value='x = [';press('exact')");
  await wait("f('status').textContent.startsWith('播放中') && document.querySelector('.fx-markers span')");
  assert.equal(await page("document.querySelector('.fx-markers span').style.cssText"),landing);
  assert.equal(await page("f('seed').value"),lockedSeed);
  await page("press('stop');press('markers');press('reset');change('radius',0);press('center');change('frameIndex',24)");
  await wait("instances()[0]?.textContent.includes('24/') && f('pause').textContent==='继续'");
  console.log('Seek, step, bounded loop, exact replay and stopped preview passed');
  await page("press('pause');press('stack')");
  const {x,y}=await page("(()=>{const b=document.querySelector('.fx-pick').getBoundingClientRect();return {x:Math.round(b.left+b.width*.65),y:Math.round(b.top+b.height*.4)}})()");
  for(const type of ['mouseDown','mouseUp'])win.webContents.sendInputEvent({type,x,y,button:'left',clickCount:1});
  await wait("instances().length===2 && +f('x').value>0 && +f('y').value<0");
  await page("instances()[0].querySelector('button').click();instances()[1].querySelectorAll('button')[1].click()");
  assert.equal(await page("instances().length"),1);
  const mouse=(type,dx=0)=>win.webContents.sendInputEvent({type,x:x+dx,y,button:'left',clickCount:1,
    modifiers:type==='mouseMove'?['leftButtonDown']:[]});
  const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
  await page("press('stop');change('mode','fixed');press('snap');press('cursor');press('grid');press('frame');press('axes');press('markers')");
  mouse('mouseMove',-20);mouse('mouseDown',-20);mouse('mouseUp',-20);
  await wait("!document.querySelector('.fx-cursor').hidden && +f('x').value%32===0 && +f('y').value%32===0");
  assert.equal(await page("instances().length"),0);
  await page("press('snap');change('mode','hold');change('interval',120)");
  mouse('mouseDown');
  await wait("instances().length>=2 && document.querySelector('.fx-markers').children.length===instances().length");
  mouse('mouseUp');
  await delay(100);
  const count=await page("instances().length");
  await delay(300);
  assert.equal(await page("instances().length"),count);
  await page("press('stop');change('mode','drag');change('distance',32)");
  mouse('mouseDown',-200);
  await wait("instances().length===1");
  mouse('mouseMove');
  await wait("instances().length>=3");
  mouse('mouseUp');
  await page("press('stop');change('mode','hold')");
  mouse('mouseDown');
  await wait("instances().length>0");
  await page("window.dispatchEvent(new Event('blur'))");
  const afterBlur=await page("instances().length");
  await delay(300);
  assert.equal(await page("instances().length"),afterBlur);
  mouse('mouseUp');
  await page("press('stop');press('pick')");
  assert.equal(await page("getComputedStyle(document.querySelector('.fx-pick')).display"), 'none');
  assert.equal(await page("getComputedStyle(document.querySelector('.fx-overlay')).pointerEvents"), 'none');
  await page("press('pick'); window.fxFold=()=>document.querySelector('[data-lab-panel=skill-effect] .lab-card-collapse').click();true");
  mouse('mouseDown');
  await wait("instances().length>0");
  await page("fxFold()");
  await delay(350);
  mouse('mouseUp');
  await page("fxFold()");
  await wait("!document.querySelector('.fx-panel').hidden");
  assert.equal(await page("instances().length"),1);
  await page("press('stop');change('mode','click');press('cursor');press('grid');press('frame');press('axes');press('markers')");
  console.log('Fixed position, snap, markers, hold, drag, release and blur passed');
  await page("press('stop');press('center');f('inputs').querySelector('textarea').value='x = [';press('play')");
  await wait("f('status').dataset.error==='true' && !instances().length");
  await page("press('reset');press('stack');press('roll');press('play')");
  await wait("f('status').textContent.startsWith('播放中')");
  const seed=await page("f('seed').value");
  await page("press('replay')");
  await wait("instances().length===1 && f('status').textContent.startsWith('播放中')");
  assert.equal(await page("f('seed').value"),seed);
  await page("press('stop');choose('demo_shared_score')");
  await wait("!f('play').disabled && f('inputs').querySelectorAll('[data-fx-input]').length===3");
  await page("change('speed',3);press('loop');press('play')");
  await wait("f('status').textContent.startsWith('播放中')");
  const first=await page("instances()[0].dataset.instance");
  await wait("instances()[0] && instances()[0].dataset.instance!=='"+first+"'");
  await page("press('all');press('loop');f('search').value='demo_fire_power';f('search').dispatchEvent(new Event('input'))");
  await wait("f('preset').options.length===1 && !f('play').disabled && !!f('inputs').querySelector('[type=checkbox]')");
  await page("f('search').value='';press('refresh')");
  await wait("f('preset').options.length>1 && !f('play').disabled");
  await page("choose('demo_fire_volley');change('speed',0.25);press('keys');window.fxKey=(code,shiftKey=false,target=window)=>{for(const type of ['keydown','keyup'])target.dispatchEvent(new KeyboardEvent(type,{bubbles:true,code,shiftKey}))};true");
  await wait("!f('play').disabled");
  await page("press('play')");
  await wait("instances().length===1 && f('status').textContent.startsWith('播放中')");
  await page("instances()[0].firstElementChild.click();window.pinnedId=instances()[0].dataset.instance;fxKey('Space')");
  await wait("instances()[0].textContent.includes('继续')");
  await page("window.pausedAt=+f('scrub').value;fxKey('ArrowRight',true)");
  await wait("+f('scrub').value===pausedAt+10");
  await page("fxKey('ArrowRight',false,f('filter'))");
  assert.ok(await page("+f('scrub').value===pausedAt+10"));
  await page("press('play')");
  await wait("instances().length===2 && instances()[1].textContent.includes('/185') && instances()[1].textContent.includes('暂停')");
  assert.ok(await page("f('time').textContent.includes(pinnedId)"));
  await page("fxKey('Delete')");
  await wait("instances().length===1 && instances()[0].dataset.instance!==pinnedId");
  await page("press('past');f('history').firstElementChild.click();f('parameters').open=true;true");
  await wait("f('json').textContent.includes('inputs') && !f('copy').disabled");
  await page("press('copy')");
  await wait("instances().some(n=>n.textContent.includes('调试副本') && n.textContent.includes('继续'))");
  await page("fxKey('Escape');press('stop');press('past');press('clearHistory')");
  assert.ok(await page("!f('keys').checked && !f('pick').checked && !f('history').children.length"));
  console.log('Inspector selection, history, copy, shortcut routing and cleanup passed');
  await page("press('running');choose('demo_renew_guard');f('stress').open=true;true");
  await wait("!f('play').disabled && !f('startStress').disabled");
  await page("change('speed',0.5);press('play')");
  await wait("instances().length===1 && instances()[0].textContent.includes('/108')");
  await page("press('pause');window.originalFx=instances()[0].dataset.instance;change('count',2);change('period',200);change('seconds',1);if(!f('lock').checked)press('lock');change('seed',45678);press('diagnostics');press('gpu');press('startStress')");
  await wait("f('stopStress').disabled===false && f('metrics').textContent.includes('采样中')");
  await wait("!f('exportStress').disabled && f('stressResult').textContent.includes('已完成')");
  assert.ok(await page("instances().length===1 && instances()[0].dataset.instance===originalFx && instances()[0].textContent.includes('继续')"));
  assert.equal(await page("f('history').children.length"),0);
  const readReport=()=>page(`(async()=>{
    const create=URL.createObjectURL,click=HTMLAnchorElement.prototype.click;
    let data;
    try{
      URL.createObjectURL=blob=>{data=blob;return 'blob:mock'};
      HTMLAnchorElement.prototype.click=()=>{};
      press('exportStress');
      return JSON.parse(await data.text());
    }finally{URL.createObjectURL=create;HTMLAnchorElement.prototype.click=click}
  })()`);
  const report=await readReport()
  assert.equal(report.attempts+report.skippedBatches*2,10);
  assert.equal(report.failed,0);
  assert.ok(report.started>=2 && report.peak>=2 && report.metrics.samples>0 && report.metrics.fps>0 && report.metrics.draw.max>0);
  assert.ok(report.settings.muted);
  const diag=report.metrics.render;
  assert.ok(diag.frames>0 && diag.submitted.total>0 && diag.calls.total>0 && diag.drawMs.max>0);
  assert.equal(diag.saves.max,1);
  assert.ok(diag.mirror.hits>0 && diag.mirror.checks>0)
  assert.equal(diag.mirror.queries,diag.mirror.checks*9)
  assert.equal(diag.mirror.mismatches+diag.mirror.fallbacks,0)
  assert.ok(await page("f('mirrorStats').textContent.includes('镜像命中')"))
  assert.equal(diag.wipes.total,diag.saves.total);
  assert.ok(await page("!f('detailsRender').hidden && f('renderStats').textContent.includes('诊断快照')"));
  await page("press('pinReport');press('startStress')");
  await wait("!f('exportStress').disabled && f('comparison').textContent.includes('本轮减对照')");
  const compared=await readReport()
  assert.deepEqual(compared.comparison.baseline,report)
  assert.equal(compared.comparison.delta.cpuMean,compared.metrics.draw.mean-report.metrics.draw.mean)
  await page("press('clearReport');press('diagnostics')");
  assert.ok(await page("f('clearReport').disabled && !f('diagnostics').checked"));
  assert.ok(report.metrics.gpuSamples > 0 || report.metrics.gpuStatus.includes('不支持'), report.metrics.gpuStatus);
  if (report.metrics.gpuSamples) assert.equal(report.metrics.gpuBudget60Percent,report.metrics.gpu.mean*6);
  console.log('Renderer', await page(`(() => {
    const gl = document.querySelector('canvas').getContext('webgl2')
    const info = gl?.getExtension('WEBGL_debug_renderer_info')
    return info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : 'unknown'
  })()`));
  console.log('Stress report',JSON.stringify(report));
  await page("f('stress').scrollIntoView({block:'start'});true");
  await new Promise(resolve=>setTimeout(resolve,200));
  fs.writeFileSync(resolveRepoPath('node_modules/.cache/skill-effect-stress.png'),(await win.webContents.capturePage()).toPNG());
  await page("change('seconds',10);press('startStress');press('stopStress')");
  assert.ok(await page("f('stressResult').textContent.includes('手动停止') && instances()[0].dataset.instance===originalFx"));
  await page("press('startStress');fxFold()");
  await wait("f('stressResult').textContent.includes('面板折叠') || document.querySelector('.fx-panel').hidden");
  await page("fxFold()");
  await wait("f('stressResult').textContent.includes('面板折叠')");
  await page("press('stop');press('resetMeter');press('monitor')");
  await wait("f('metrics').textContent.includes('采样中')");
  await page("press('monitor')");
  assert.ok(await page("f('metrics').textContent.includes('采样关闭')"));
  await page("press('sampling');press('startStress')");
  assert.ok(await page("f('metrics').textContent.includes('采样关闭') && f('gpu').disabled && f('diagnostics').disabled && !f('stopStress').disabled"));
  await page("press('stopStress');press('sampling')");
  console.log('Stress cleanup, report and sampling passed');
  await page("document.querySelector('[data-tone=\"0.94\"]').click()");
  assert.ok(await page("document.querySelector('.effect-stage').classList.contains('light')"));
  const health=await page(`(async()=>{
    await new Promise(requestAnimationFrame)
    const gl=document.querySelector('canvas').getContext('webgl2')
    return [gl.isContextLost(),gl.getError()]
  })()`)
  assert.deepEqual(health,[false,0])
  assert.deepEqual(errors,[]);
  assert.deepEqual(network,[]);
  console.log('Panel, placement, playback, concurrent instances, parameters, loop and catalog passed');
  win.destroy();app.exit(0);
}).catch(error=>{console.error(error);app.exit(1)});
