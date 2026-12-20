import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync, existsSync } from 'node:fs';
import { createTurnSession } from './turns.ts';

for (const first of [false,true]) {
  test((first ? '敌方' : '我方')+'先手，完整轮换后重新分配次数', () => {
    const session = createTurnSession(first);
    const order = ['A','B','C','spider','dragon','skeleton'];
    if (first) order.push(...order.splice(0,3));
    for (const [i,id] of order.entries()) {
      const view = session.bindings();
      assert.equal(view['turn.index'],i);
      assert.equal(view[id+'.active'],1);
      assert.equal(view[id+'.normal'],1);
      session.advance();
      if (i < 5) assert.equal(session.bindings()[id+'.normal'],0);
    }
    assert.deepEqual(session.bindings(),{...createTurnSession(first).bindings(),'turn.round':2,
      'turn.count':'累计行动 6 次','turn.previous':(first?'角色 C':'骷髅兵')+' 已结束行动。'});
  });
}
test('预设中的图片、绑定与空头像',()=>{
  const root = new URL('../../../../', import.meta.url);
  const doc = JSON.parse(readFileSync(new URL('config/uiPreviewPresets/combat_turns.json',root),'utf8'));
  const data = {...createTurnSession().bindings(),'turn.next':'下一行动'};
  for(const node of Object.values(doc.nodes)) {
    if(node.type==='combat-monster') assert.ok(existsSync(new URL('public/'+node.props.image,root)));
    if(node.type==='combat-player') assert.equal(node.props.portraitText,'');
    for(const binding of Object.values(node.bindings)) assert.ok(Object.hasOwn(data,binding.source));
  }
});
