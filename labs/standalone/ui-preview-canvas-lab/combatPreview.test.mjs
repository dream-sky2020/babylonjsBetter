import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseUiDocument } from '../../../core/ui-document/uiDocument.ts';
import { listUiNodesInPaintOrder } from '../../../core/ui-document/uiDocument.renderer.ts';
import { createCombatPreview, runCombatPreview, combatPreviewContext } from './combatPreview.ts';
const run = (...actions) => actions.reduce((s,a)=>runCombatPreview(s,'combat:'+a), createCombatPreview());
test('战斗预设绑定完整，各预览尺寸下组件位于视口内', () => {
  const file = new URL('../../../config/uiPreviewPresets/combat_hud.json', import.meta.url);
  const doc = parseUiDocument(JSON.parse(readFileSync(file, 'utf8')));
  const context = combatPreviewContext(createCombatPreview());
  assert.equal(doc.metadata.runtime, 'combat-preview');
  const timeline = doc.nodes.turn.childIds.map(id => doc.nodes[id]);
  assert.equal(timeline.filter(node => node.type === 'combat-order-track').length, 1);
  assert.deepEqual(timeline.filter(node => node.type === 'combat-portrait').map(node => node.props.side),
    ['ally', 'ally', 'enemy', 'ally', 'ally', 'enemy']);
  assert.equal(doc.nodes.player.childIds.filter(id => doc.nodes[id].type === 'combat-stat-bar').length, 2);
  assert.equal(doc.nodes['enemy-vitals'].childIds.filter(id => doc.nodes[id].type === 'combat-stat-bar').length, 3);
  for (const [width, height] of [[490,677],[960,720],[1280,720],[1600,900],[1920,1080],[2560,1080]]) {
    const preview = { ...doc, canvas: { ...doc.canvas, width, height } };
    for (const node of listUiNodesInPaintOrder(preview)) {
      for (const {source} of Object.values(node.bindings ?? {})) assert.ok(Object.hasOwn(context,source),source);
      const r = node.layout;
      assert.ok(r.x >= 0 && r.y >= 0 && r.x+r.width <= width && r.y+r.height <= height,node.id);
    }
  }
});
test('横向行动轴依次高亮普通、额外和敌方行动，并滚动到下一回合', () => {
  const timeline = (state) => {
    const context = combatPreviewContext(state);
    return ['timelineNormal', 'timelineExtra', 'timelineEnemy', 'timelineCursor', 'timelineNextRound']
      .map(key => context['combat.' + key]);
  };
  assert.deepEqual(timeline(createCombatPreview()), ['active', 'normal', 'normal', 0.5, 'R2']);
  const attack = ['select:attack', 'target:1', 'confirm'];
  const afterAttack = run(...attack);
  assert.deepEqual(timeline(afterAttack), ['done', 'active', 'normal', 1.5, 'R2']);
  assert.equal(combatPreviewContext(afterAttack)['combat.body'], 80);
  const afterExtra = run(...attack, ...attack);
  assert.deepEqual(timeline(afterExtra), ['done', 'done', 'active', 2.5, 'R2']);
  const next = runCombatPreview(afterExtra, 'combat:confirm');
  assert.deepEqual(timeline(next), ['active', 'normal', 'normal', 0.5, 'R3']);
  assert.equal(combatPreviewContext(next)['combat.flesh'], 66);
  assert.deepEqual(timeline(run('select:escape', 'confirm')), ['done', 'done', 'done', 3, '']);
});
test('切换部位，消耗油脂，交接与重置行动',()=>{
  const s=run('menu:skills','select:fire','target:0','confirm','menu:skills','select:fire','target:0','confirm');
  assert.deepEqual(s.hp,[0,100,50]);
  assert.equal(s.grease,0);
  assert.equal(s.target,-1);
  assert.equal(s.enemyTurn,true);
  assert.equal(combatPreviewContext(s)['combat.fireReady'],0);
  const next=runCombatPreview(s,'combat:confirm');
  assert.deepEqual([next.round,next.normal,next.extra,next.loss],[2,1,1,34]);
});
test('药水只恢复自身，满血时不可再次使用',()=>{
  const s=run('menu:items','select:potion','confirm','menu:items','select:potion');
  assert.deepEqual([s.loss,s.potions,s.selected],[0,2,null]);
  assert.deepEqual(s.hp,[60,100,50]);
});
test('击败所有部位后可重新开始',()=>{
  let s=createCombatPreview();
  for(let i=0;i<30 && s.hp.some(Boolean);i++){
    if (!s.enemyTurn) {
      s=runCombatPreview(s,'combat:select:attack');
      s=runCombatPreview(s,'combat:target:'+s.hp.findIndex(h=>h>0));
    }
    s=runCombatPreview(s,'combat:confirm');
  }
  assert.deepEqual(s.hp,[0,0,0]);
  assert.deepEqual(runCombatPreview(s,'combat:confirm'),createCombatPreview());
});
test('打开菜单、未选中确认和返回不消耗行动，主菜单不能直接施放技能',()=>{
  assert.deepEqual(run('menu:skills','confirm','menu:main','select:fire'),createCombatPreview());
  assert.equal(combatPreviewContext(run('menu:items'))['combat.canConfirm'],0);
});
test('物品和技能分别选择，执行后回到主菜单',()=>{
  const s=run('menu:skills','select:fire','target:0','confirm','menu:items','select:bottle','confirm');
  assert.deepEqual([s.grease,s.bottles,s.menu],[20,1,'main']);
});
test('防御持续到反击结束，逃跑结束演示并可重新开始',()=>{
  const s=run('select:guard','confirm','confirm');
  assert.deepEqual([s.loss,s.guarding,s.round],[26,false,2]);
  const escaped=run('select:escape','confirm');
  assert.equal(escaped.escaped,true);
  assert.deepEqual(runCombatPreview(escaped,'combat:confirm'),createCombatPreview());
});
test('只有选定需指定目标的行动才显示部位，未选目标不能确认',()=>{
  const context = (...steps) => combatPreviewContext(run(...steps));
  for (const steps of [[],['menu:skills'],['menu:items'],['select:guard'],['select:escape'],
    ['menu:items','select:potion'],['menu:skills','select:fire','menu:main']]) {
    assert.equal(context(...steps)['combat.showTargets'],0);
  }
  assert.equal(context('menu:skills','select:fire')['combat.showTargets'],1);
  assert.equal(context('select:attack')['combat.showTargets'],1);
  assert.equal(context('select:attack')['combat.canConfirm'],0);
  assert.equal(run('target:1','select:attack','confirm').normal,1);
  assert.equal(context('select:attack','target:1')['combat.canConfirm'],1);
  const done=run('select:attack','target:1','confirm');
  assert.equal(done.hp[1],80);
  assert.equal(combatPreviewContext(done)['combat.showTargets'],0);
});
