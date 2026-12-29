import test from 'node:test';
import assert from 'node:assert/strict';
import {inspectNodeCss,nodeCssRules,nodeCssLimit} from './uiNodeCss.ts';
import {parseUiDocument} from './uiDocument.ts';
import {UiDocumentStore} from './uiDocument.store.ts';

test('节点 CSS 只生成本节点的视觉和文字规则，支持多行渐变和状态',()=>{
  const css='/* base */ background: linear-gradient(\n90deg, red, blue); font-size:20px; &:hover {color: gold}';
  const a=nodeCssRules(css,'view1','label');
  assert.equal(inspectNodeCss(css).count,3);
  assert.match(a,/view1"\] > \*\{background:linear-gradient/);
  assert.match(a,/\* > span\{font-size:20px !important;/);
  assert.match(a,/\*:hover > span\{color:gold !important;/);
  assert.doesNotMatch(nodeCssRules(css,'view2','panel'),/view1|span/);
  assert.match(nodeCssRules('background:red','a','group'),/\[data-ui-skin="a"\]\{background:red/);
});

test('拒绝选择器、布局、资源和函数逃逸，保留其他有效声明与行号',()=>{
  const invalid=['body { color: red; }','@import "a";','width: 10px','pointer-events: none',
    'background: url(//invalid)','background: image-set("x" 1x)','background: u\\72l(x)',
    'filter: URL(#a)','background: var(--host)','color:red!important','font-family:"a','color:</style>',
    '&:hover, body { opacity:0 }','position:fixed','--x:1','background: linear-gradient(red,url(x))'];
  for(const rule of invalid) {
    const src='color:blue;\n'+rule;
    assert.equal(inspectNodeCss(src).issues[0]?.line,2,rule);
    assert.equal(nodeCssRules(src,'a','button'),'[data-ui-skin="a"] > *{color:blue !important;}',rule);
  }
  assert.equal(inspectNodeCss('x'.repeat(nodeCssLimit+1)).count,0);
});

test('旧预设不新增空字段，原文支持撤销、重做及序列化',()=>{
  const doc=parseUiDocument({schemaVersion:2,presetKey:'css',rootIds:['a'],nodes:{a:{id:'a',type:'label'}}});
  const store=new UiDocumentStore(doc);
  const css='color: gold;\n/* 未完成 */\nwidth:';
  store.updateNode('a','编辑 CSS 样式',n=>{n.cssText=css});
  store.undo();
  assert.ok(!('cssText' in store.getDocument().nodes.a));
  store.redo();
  assert.equal(parseUiDocument(JSON.parse(JSON.stringify(store.getDocument()))).nodes.a.cssText,css);
});

test('内部选择器只沿后代方向匹配，文字属性直接命中指定元素',()=>{
  const css = [
    '& .cb-round > b { color: gold; }',
    '& [data-ui-part="current-team"] span { font-size: 20px; }',
    '&:hover > #detail:nth-child(2) { display: flex; gap: 8px; }',
    '& .team[data-active="true"]:first-child { margin-left: 2px; }',
  ].join('\n');
  assert.deepEqual(inspectNodeCss(css).issues,[]);
  assert.equal(inspectNodeCss(css).count,5);
  assert.equal(inspectNodeCss('& [data-ui-part="unit"][data-ui-key="队伍一"] [data-ui-part="name"] {color:red}').count,1);
  assert.equal(inspectNodeCss('& [data-ui-part="arrow"] {stroke: white; stroke-width: 2}').count,2);
  const rules=nodeCssRules(css,'demo','label');
  assert.ok(rules.includes('[data-ui-skin="demo"] > * .cb-round > b{color:gold !important;}'));
  assert.ok(rules.includes(' > *:hover > #detail:nth-child(2){display:flex !important;gap:8px !important;}'));
  assert.ok(rules.includes(' > * [data-ui-part="current-team"] span{font-size:20px !important;}'));
});

test('禁止兄弟、选择器列表、嵌套与全局规则，内部布局权限不能用于宿主',()=>{
  for(const sel of ['& + div','&~*','&>span,body','& .x:is(.a,.b)','&:has(div)','& .a ~ b','& :root','& >','& &','&::before','@media screen']){
    const css=sel+' { color: red; }';
    assert.equal(inspectNodeCss(css).issues.length,1,sel);
    assert.equal(nodeCssRules(css,'a','panel'),'',sel);
  }
  for(const css of ['& { display:none }','&:hover { width: 1px }','&.root {height: 1px}', '& div { position:fixed }', '& b { & span { color:red } }']) {
    assert.equal(inspectNodeCss(css).count,0,css);
    assert.ok(inspectNodeCss(css).issues.length,css);
  }
});
