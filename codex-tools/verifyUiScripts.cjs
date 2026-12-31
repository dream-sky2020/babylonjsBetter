const { resolveRepoPath } = require('./electronWorkspace.cjs');
const keys = require('node:fs')
  .readdirSync(resolveRepoPath('config/uiPreviewPresets'))
  .filter((f) => f.endsWith('.json') && f !== 'index.json')
  .map((f) => f.slice(0, -5));
const { app, BrowserWindow } = require('electron');
const assert = require('node:assert/strict');
app.whenReady().then(async () => {
  const win = new BrowserWindow({
    show: false,
    width: 1650,
    height: 1000,
    webPreferences: { offscreen: true, backgroundThrottling: false, partition: 'ui-scripts-' + process.pid },
  });
  const page = (s) => win.webContents.executeJavaScript(s);
  const wait = async (s) => {
    for (let i = 0; i < 200; i++) {
      if (await page(s)) return;
      await new Promise((r) => setTimeout(r, 120));
    }
    require('node:fs').writeFileSync(
      resolveRepoPath('node_modules/.cache/ui-scripts-timeout.png'),
      (await win.webContents.capturePage()).resize({ width: 1150 }).toPNG(),
    );
    throw Error('等待超时 ' + s);
  };
  const click = async (label, root = '') => {
    const get =
      '[...document.querySelectorAll(' +
      JSON.stringify(root + ' button') +
      ')].find(b=>b.textContent.trim()===' +
      JSON.stringify(label) +
      ')';
    await wait('!!' + get);
    await page(get + '.click()');
  };
  win.webContents.on('console-message', (e) => {
    if (e.level === 'error') console.error(e.message.slice(0, 450));
  });
  try {
    await win.loadURL(
      (process.argv[2] || 'http://127.0.0.1:1184') +
        '/labs/standalone/ui-preview-canvas-lab/index.html?preset=party_attributes',
    );
    const shot = async (name) =>
      require('node:fs').writeFileSync(
        resolveRepoPath('node_modules/.cache/ui-scripts-' + name + '.png'),
        (await win.webContents.capturePage()).resize({ width: 1150 }).toPNG(),
      );
    await wait(
      "document.querySelectorAll('.script-card').length===2 && !!document.querySelector('.member-group')",
    );
    await shot('inspector');
    const toolbarSize = "['.stage-toolbar','.script-transport'].map(s=>document.querySelector(s).offsetHeight)";
    const beforePreview = await page(toolbarSize);
    await page("document.querySelector('[data-object-id=attributes]').click()");
    await wait("document.querySelector('.preset-root').getAttribute('aria-pressed')==='false'");
    await click('＋ 添加脚本', '.script-inspector');
    await page(`(()=>{const s=document.querySelector('.script-add-form select'),i=document.querySelector('.script-add-form input[placeholder]')
      s.value='shared/TogglePanel.ts';s.dispatchEvent(new Event('change',{bubbles:true}))
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(i,'toggle')
      i.dispatchEvent(new Event('input',{bubbles:true}))})()`);
    await click('挂载', '.script-add-form');
    await wait("!!document.querySelector('[data-kind=property] input')");
    await page("document.querySelector('[data-kind=property] input').click()");
    await wait("!document.querySelector('[data-kind=property] input').checked");
    await click('撤销', '.toolbar-actions');
    await wait("document.querySelector('[data-kind=property] input')?.checked");
    await click('撤销', '.toolbar-actions');
    await wait("!document.querySelector('.script-card')");
    await page("document.querySelector('.preset-root').click()");
    await wait("document.querySelectorAll('.script-card').length===2");
    await click('预览', '.script-transport');
    await wait("!!document.querySelector('.script-inspector [data-kind=state]')");
    const text = "document.querySelector('[data-ui-node=character-name]')?.textContent";
    await wait(text + "?.includes('艾莉西亚')");
    const picking = "document.querySelector('.ui-react-editor').dataset.uiEditorMode==='edit'";
    await page("window.dispatchEvent(new KeyboardEvent('keydown',{key:'Alt',altKey:true}))");
    await wait(picking);
    await click('雷恩', '[data-ui-node=roster]');
    assert.ok(await page(text + "?.includes('艾莉西亚')"));
    await page("window.dispatchEvent(new KeyboardEvent('keyup',{key:'Alt'}))");
    await wait('!(' + picking + ')');
    await click('雷恩', '[data-ui-node=roster]');
    await wait(text + "?.includes('雷恩')");
    await click('战斗属性', '[data-ui-document]');
    await wait("document.querySelector('[data-ui-document]').textContent.includes('攻击力')");
    await click('运行时', '.script-tools');
    await wait("document.querySelector('.script-output')?.textContent.includes('selectedId')");
    await click('控制台', '.script-tools');
    await wait("!!document.querySelector('.script-output .script-record')");
    await click('收起', '.script-bottom');
    await click('暂停', '.script-transport');
    await wait(picking);
    const drag = async (selector, dx, dy) => {
      const { x, y } = await page(
        `(()=>{const r=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();return {x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2)}})()`,
      );
      win.webContents.debugger.attach();
      try {
        for (const [type, a, b] of [
          ['mousePressed', x, y],
          ['mouseMoved', x + dx, y + dy],
          ['mouseReleased', x + dx, y + dy],
        ]) {
          await win.webContents.debugger.sendCommand('Input.dispatchMouseEvent', {
            type,
            x: a,
            y: b,
            buttons: type === 'mouseReleased' ? 0 : 1,
            button: 'left',
            clickCount: 1,
          });
        }
      } finally {
        win.webContents.debugger.detach();
      }
    };
    const nameNode = '[data-ui-node=character-name]';
    const nameRect = "document.querySelector('[data-ui-node=character-name]').getBoundingClientRect()";
    const originalX = await page(nameRect + '.x');
    await drag(nameNode, 20, 10);
    await wait("!!document.querySelector('[data-ui-selection=character-name]')");
    await wait(nameRect + '.x>' + originalX + '+8');
    const width = await page(nameRect + '.width');
    await drag('[data-ui-resize=character-name][data-handle=se]', 25, 15);
    await wait(nameRect + '.width>' + width + '+8');
    await wait("!!document.querySelector('.preview-inspector [title=content] textarea')");
    await page(`(()=>{const el=document.querySelector('.preview-inspector [title=content] textarea')
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(el,'临时角色文字')
      el.dispatchEvent(new Event('input',{bubbles:true}))})()`);
    await wait(text + "?.includes('临时角色文字')");
    await wait("document.querySelector('.preview-field-status')?.textContent.includes('attributes.character')");
    await shot('preview-properties');
    await page("document.querySelector('.preview-field-status button').click()");
    await wait(text + "?.includes('雷恩') && " + nameRect + '.x>' + originalX + '+8');
    await page("document.querySelector('.preview-node button').click()");
    await wait(text + "?.includes('雷恩') && Math.abs(" + nameRect + '.x-' + originalX + ')<1');
    await click('视图设置', '.ui-inspector-tabs');
    const chooseView = async (index, value) => {
      await page(`(()=>{const el=document.querySelectorAll('#ui-workbench-view-settings select')[${index}]
        el.value=${JSON.stringify(value)}
        el.dispatchEvent(new Event('change',{bubbles:true}))})()`);
      await page('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true))))');
    };
    const aligned = `(()=>{
      const node=${nameRect}
      const overlay=document.querySelector('[data-ui-selection=character-name]').getBoundingClientRect()
      const handle=document.querySelector('[data-ui-resize=character-name][data-handle=se]').getBoundingClientRect()
      return ['left','top','width','height'].every(k=>Math.abs(node[k]-overlay[k])<1.5)
        && Math.abs(handle.x+handle.width/2-node.right)<2 && Math.abs(handle.y+handle.height/2-node.bottom)<2
    })()`;
    await chooseView(0, '960x720');
    await wait("document.querySelector('.ui-react-editor').dataset.uiRuntimePreview==='viewport'");
    assert.ok(await page(aligned), 'viewport handles');
    await chooseView(1, 'fit');
    await wait("document.querySelector('.ui-react-editor').dataset.uiRuntimePreview==='fit'");
    assert.ok(await page(aligned), 'fit handles');
    const fitWidth = await page(nameRect + '.width');
    await drag('[data-ui-resize=character-name][data-handle=se]', 20, 12);
    await wait(nameRect + '.width>' + fitWidth + '+8');
    assert.ok(await page(aligned), 'fit resize');
    await chooseView(0, '');
    await click('节点属性', '.ui-inspector-tabs');
    await page("document.querySelector('.preview-node button').click()");
    await wait('Math.abs(' + nameRect + '.x-' + originalX + ')<1');
    console.log('Preview canvas: 960x720 responsive and fit selection, handle alignment and resize OK');
    await click('交互', '.preview-tools');
    await wait('!(' + picking + ')');
    await click('↖ 选择', '.preview-tools');
    await wait(picking);
    console.log('Preview inspector: Alt, pause, drag, resize, component text, reset and interaction OK');
    const treeRow = "document.querySelector('.dialogue-hierarchy [data-object-id=character-name]')";
    const search = async (value) =>
      page(`(()=>{
      const i=document.querySelector('.dialogue-hierarchy .editor-hierarchy-search input')
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(i,${JSON.stringify(value)})
      i.dispatchEvent(new Event('input',{bubbles:true}))
    })()`);
    await click('折叠全部', '.ui-tree-tools');
    await wait('!' + treeRow);
    await search('character-name');
    await wait('!!' + treeRow);
    await page(treeRow + '.click()');
    await wait("document.querySelector('.preview-node')?.textContent.includes('character-name')");
    await click('定位所选', '.ui-tree-tools');
    await wait(
      treeRow +
        "?.classList.contains('selected') && !document.querySelector('.editor-hierarchy-search input').value",
    );
    await page(treeRow + ".querySelector('.ui-row-action').click()");
    await wait(treeRow + "?.classList.contains('disabled')");
    await page(treeRow + ".dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,clientX:110,clientY:350}))");
    await click('复制子树', '.command-menu');
    await wait("document.querySelector('.preview-node')?.textContent.includes('character-name_')");
    await page(
      "document.querySelector('.editor-hierarchy-row.selected').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,clientX:110,clientY:350}))",
    );
    await click('删除节点', '.command-menu');
    await wait("!document.querySelector('.preview-node')");
    await click('添加 UI', '.ui-tree-tools');
    await wait('!!document.querySelector(\'[data-command-menu-item="ui-prefab:label"]\')');
    await page('document.querySelector(\'[data-command-menu-item="ui-prefab:label"]\').click()');
    await wait("!!document.querySelector('.editor-hierarchy-row.selected[data-object-id^=label-]')");
    const added = await page("document.querySelector('.editor-hierarchy-row.selected').dataset.objectId");
    await page(`(()=>{
      window.previewDrag = new DataTransfer()
      document.querySelector('.editor-hierarchy-row.selected').dispatchEvent(new DragEvent('dragstart',{bubbles:true,dataTransfer:window.previewDrag}))
    })()`);
    await page(`(()=>{
      const target=document.querySelector('[data-object-id=attributes]')
      const rect=target.getBoundingClientRect()
      target.dispatchEvent(new DragEvent('drop',{bubbles:true,dataTransfer:window.previewDrag,clientY:rect.top+rect.height/2}))
      delete window.previewDrag
    })()`);
    await wait(`!!document.querySelector('[data-ui-node=attributes] [data-ui-node="${added}"]')`);
    await click('模拟数据', '.script-tools');
    await wait("!!document.querySelector('.script-output .live-panel')");
    await click('收起', '.script-bottom');
    await click('单步', '.script-transport');
    await click('继续', '.script-transport');
    await click('重启', '.script-transport');
    await wait(text + "?.includes('艾莉西亚')");
    await click('停止', '.script-transport');
    await click('展开全部', '.ui-tree-tools');
    await wait(
      treeRow + ' && !' + treeRow + ".classList.contains('disabled') && !document.querySelector('.ui-dirty')",
    );
    assert.ok(await page(`!document.querySelector('[data-ui-node="${added}"]')`));
    await click('PartyAttributes.ts', '.script-inspector');
    await wait("!!document.querySelector('.monaco-editor')");
    await click('Preview.ts', '.script-inspector');
    await wait("document.querySelectorAll('.file-tabs>div').length===2");
    await wait("document.querySelector('.monaco-editor')?.textContent.includes('PartyPreview')");
    await shot('source');
    const height = await page("document.querySelector('.script-bottom').offsetHeight");
    await page(
      "document.querySelector('.script-grip').dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowUp',bubbles:true}));void 0",
    );
    await wait("document.querySelector('.script-bottom').offsetHeight>" + height);
    await click('最大化', '.script-bottom');
    await wait("!!document.querySelector('.script-bottom.maximized')");
    await click('收起', '.script-bottom');
    await click('源码', '.script-tools');
    await wait("document.querySelectorAll('.file-tabs>div').length===2");
    await click('收起', '.script-bottom');
    await win.loadURL(win.webContents.getURL().split('?')[0] + '?preset=party_inventory');
    await wait("document.querySelectorAll('.script-card').length>=2");
    await click('预览', '.script-transport');
    await wait("document.querySelector('.editor-hierarchy-heading em')?.textContent.includes('预览')");
    await search('test_item_004');
    await wait("document.querySelector('.preview-key')?.textContent.includes('test_item_004')");
    assert.equal(await page("document.querySelectorAll('.preview-key').length"), 1);
    await search('');
    await click('折叠全部', '.ui-tree-tools');
    await page("document.querySelector('.editor-hierarchy-chevron').click()");
    await wait("!!document.querySelector('[data-object-id=items]')");
    await page("document.querySelector('[data-object-id=items] .editor-hierarchy-chevron').click()");
    await wait("!!document.querySelector('.preview-key')");
    assert.ok(
      await page(
        "[...document.querySelectorAll('.preview-key')].every(el=>!el.closest('.editor-hierarchy-row').querySelector('.editor-hierarchy-chevron.open'))",
      ),
    );
    assert.deepEqual(await page(toolbarSize), beforePreview);
    assert.ok(await page("document.querySelector('.script-transport').offsetHeight<40"));
    await shot('hierarchy');
    await click('展开全部', '.ui-tree-tools');
    await page("document.querySelector('[data-object-id^=item-key_]').click()");
    await wait("!!document.querySelector('.preview-inspector [title=content] textarea')");
    await page(`(()=>{const el=document.querySelector('.preview-inspector [title=content] textarea')
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(el,'临时物品')
      el.dispatchEvent(new Event('input',{bubbles:true}))})()`);
    await wait("document.querySelector('[data-ui-document]').textContent.split('临时物品').length===2");
    await wait("document.querySelector('.preview-field-status')?.textContent.includes('$item.name')");
    await page("document.querySelector('.preview-field-status button').click()");
    await wait("!document.querySelector('[data-ui-document]').textContent.includes('临时物品')");
    console.log('Preview list: row edit, binding and individual reset OK');
    console.log(
      'UI hierarchy: search, preview selection, visibility, duplication, removal, reset and row keys OK',
    );
    const results = await page(`(async()=>{
      const {startScripts}=await import('/core/ui-script/registry.ts')
      const {UiRuntimeTree}=await import('/core/ui-document/uiRuntimeTree.ts')
      const issues=[]
      for(const key of ${JSON.stringify(keys)}){
        const doc=await (await fetch('/config/uiPreviewPresets/'+key+'.json')).json()
        const tree=new UiRuntimeTree(doc,doc.previewContext??{},true)
        const rt=await startScripts(doc,tree,true,{},d=>{if(d.level==='错误')issues.push(key+' '+d.message)},()=>false)
        if(!rt?.controller)throw Error('missing runtime '+key)
        const check=(ok,why)=>{if(!ok)throw Error(key+' '+why+' '+JSON.stringify(rt.records.slice(0,3)))}
        const values=()=>{rt.flush();return tree.getSnapshot().values}
        if(key.includes('dialogue')){
          rt.action('dialogue.next');check(values()['dialogue.text'].includes('雨停'),'advance')
          rt.action('preview.choices');rt.action('dialogue.choose:'+encodeURIComponent('钟楼'))
          check(values()['dialogue.lastChoice']==='钟楼','choice')
        }
        if(key==='lab_save_default'){
          rt.action('save.input','测试');rt.action('save.create')
          check(values()['save.view'].selected?.name==='测试','create')
          rt.action('save.beginDelete');check(values()['save.view'].pendingDelete,'confirm dialog')
          rt.action('save.cancelDelete');check(!values()['save.view'].pendingDelete,'cancel')
          rt.action('save.beginDelete');rt.action('save.confirmDelete')
          check(values()['save.view'].selected?.name!=='测试','delete')
        }
        if(key==='combat_turns'){rt.action('turn:next');check(values()['turn.index']===1,'advance')}
        if(key==='combat_turn_manager'){rt.action('preview.advance');check(values()['turn.currentTeamName']==='守卫','team')}
        if(key==='dungeon_hud_demo'){rt.action('map.next');check(values()['map.name']==='地图：遗迹','map')}
        if(key==='dungeon_minimap'){rt.setInputs({sourceModel:{width:3,height:1,blockedTiles:[0]}});rt.action('minimap.mirror');check(JSON.parse(values()['minimap.model']).blockedTiles[0]===2,'flip')}
        if(key==='input_hints_default'){rt.call('press',['KeyW']);check(values()['input-hints.rows'][0].pressed.includes('KeyW'),'pressed')}
        if(key==='message_bar_default'){rt.action('messages.clear');rt.call('append','你好');check(values()['message-bar.items'][0].text==='你好','message')}
        if(key.startsWith('layout_demo')){
          const layout=()=>JSON.stringify(rt.controller.node.data.layout),original=layout()
          rt.action('layout.compact');check(layout()!==original,'resize');rt.action('layout.restore');check(layout()===original,'restore')
        }
        if(key==='bottom_pixel_panel'){rt.action('panel.toggle');check(rt.controller.node.data.props.pixelScale===2,'scale')}
        if(key==='party_equipment'){
          if(typeof rt.controller.replace!=='function')throw Error(JSON.stringify([typeof rt.controller.replace,rt.controller.members,rt.records]))
          rt.call('slot','hand01');rt.flush()
          if(!tree.getSnapshot().values['equipment.candidates'].length)throw Error('no candidates')
          rt.action('equipment.equip',undefined,{key:'ironSword',listId:'equipment-candidates'})
          rt.flush()
          if(rt.controller.party.characters[0].equipment?.hand01!=='ironSword')throw Error('equip failed '+JSON.stringify([rt.records.slice(0,5),rt.controller.slotId,rt.controller.selectedId]))
        }
        if(key==='party_inventory'){
          rt.action('inventory.select',undefined,{key:'ironSword',listId:'items'})
          if(rt.controller.selectedItemKey!=='ironSword')throw Error('item not selected')
          rt.action('inventory.row-down')
          if(rt.controller.firstRow!==1)throw Error('scroll failed')
        }
        if(key==='equipment_ui'&&!tree.getSnapshot().values['actor.name'])throw Error('missing actor')
        if(key==='runtime_demo_nodes'){
          rt.action('demo:spawn');const size=tree.getChildren('stack').length
          rt.action('demo:copy');check(tree.getChildren('stack').length===size+1,'manual copy')
        }
        if(key==='runtime_demo_inventory'){
          const bag=rt.requireNode('bag').list
          const first=bag.getByKey('potion'),slot=first.getScript('slot')
          check(slot.entry.count===2,'row input')
          rt.action(first.findNode('use').data.props.action)
          check(slot.clicks===1&&slot.entry.count===1,'row action')
          rt.action('demo:reverse')
          check(bag.getByKey('potion')===first&&slot.clicks===1,'reorder')
          rt.action('demo:empty')
          check(!slot.isValid&&!first.isValid&&bag.instances.length===0,'remove rows')
        }
        rt.dispose();tree.dispose()
      }
      return issues
    })()`);
    assert.deepEqual(results, []);
    console.log('UI scripts: ' + keys.length + ' presets OK');
    const overlay = await page(`(async()=>{
      const {createLabUiRuntime}=await import('/labs/modules/shared/ui-runtime/uiRuntime.labModule.tsx')
      const host=document.createElement('div')
      document.body.append(host)
      const runtime=createLabUiRuntime({viewport:{openHtmlLayer(){return {content:host,show(){},hide(){},dispose(){host.remove()}}}},ui:{setStatus(message){console.warn(message)}}})
      const doc=await (await fetch('/config/uiPreviewPresets/party_attributes.json')).json()
      const layer=await runtime.service.open({id:'test',presetDocument:doc,presetKey:doc.presetKey,inputs:{
        roster:[{id:'a',name:'甲'},{id:'b',name:'乙'}],definitions:{groups:{},attributes:{}},getAttributes:()=>({})
      }})
      let selected=''
      layer.on('characterChanged',v=>selected=v)
      layer.selectCharacter('b')
      layer.switchPage('combat')
      await Promise.resolve()
      const data=layer.nodes.getSnapshot().values
      layer.hide();layer.show()
      const result=[selected,data['attributes.character'],data['attributes.combatActive'],layer.scripts.scripts.size]
      layer.dispose();runtime.dispose()
      return result
    })()`);
    assert.deepEqual(overlay, ['b', '乙', true, 1]);
    const commands = await page(`(async()=>{
      const {createLabUiRuntime}=await import('/labs/modules/shared/ui-runtime/uiRuntime.labModule.tsx')
      const results=[],errors=[]
      const host=document.createElement('div')
      host.style.cssText='position:absolute;inset:0'
      document.body.append(host)
      const runtime=createLabUiRuntime({viewport:{openHtmlLayer(){return {content:host,show(){},hide(){},dispose(){}}}},ui:{setStatus(m){console.warn(m)}}})
      const tick=()=>new Promise(r=>setTimeout(r,45))
      const find=async selector=>{
        for(let i=0;i<30;i++){const el=host.querySelector(selector);if(el)return el;await tick()}
        throw Error(selector+' missing '+host.textContent.slice(0,120))
      }
      for(const key of ${JSON.stringify(keys)}){
        const doc=await (await fetch('/config/uiPreviewPresets/'+key+'.json')).json()
        const inputs=key.startsWith('party_')?{party:{id:'empty',名称:'空队伍',characters:[],sharedInventory:{}},definitions:{},rules:{},replace(){},getAttributes(){return {}}}:{}
        const layer=await runtime.service.open({inputs,id:'test-'+key,presetDocument:doc,presetKey:key,inputMode:'modal',context:doc.previewContext,onAction:a=>results.push(a)})
        await find('[data-ui-document]')
        if(!layer.scripts?.controller||[...layer.scripts.scripts.values()].filter(s=>!s.instance).length!==doc.metadata.scripts.filter(m=>!m.preview&&(!m.node||!layer.scripts.instances.isTemplate(m.node))).length)errors.push(key)
        if(key==='lab_save_default'){
          const input=await find('[data-ui-part=name-input]')
          Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'测试输入')
          input.dispatchEvent(new Event('input',{bubbles:true}))
          await tick()
          if(input.value!=='测试输入')throw Error('draft lost')
          ;(await find('[data-ui-part=create]')).click()
          ;(await find('[data-ui-part=row]')).click()
          ;(await find('[data-ui-part=delete]')).click()
          ;(await find('[data-ui-part=cancel-delete]')).click()
        }
        if(key==='default_dialogue_ui'){
          layer.call('showLine',{text:'测试',choices:[{id:'a/b',text:'选项'}],canAdvance:false})
          ;(await find('[data-dialogue-choice]')).click()
        }
        if(key==='dungeon_hud_demo')layer.call('next')
        if(layer.scripts.records.some(d=>d.level==='错误'))errors.push(key)
        layer.dispose()
      }
      runtime.dispose();host.remove()
      return {results,errors}
    })()`);
    assert.deepEqual(commands.errors, []);
    assert.deepEqual(commands.results, [
      'dialogue.choose:a%2Fb',
      'map.next',
      'create:测试输入',
      'select:example.json',
    ]);
    console.log('Game overlay: all presets rendered, mock host commands OK');
    console.log('Game overlay: inputs, exposed calls, events and preview exclusion OK');
    console.log('UI scripts: party selection, combat tab, pause, step, restart, Monaco OK');
  } catch (e) {
    console.error(
      await page(
        "document.querySelector('.ui-inspector-host')?.innerText.slice(-1500)??document.body.innerText.slice(0,400)",
      ),
    );
    console.error(e);
    process.exitCode = 1;
  } finally {
    win.destroy();
    app.exit(process.exitCode || 0);
  }
});
