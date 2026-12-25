import test from 'node:test';
import assert from 'node:assert/strict';
import {applyDialogueVisuals, isDialogueVisuals} from '../../../core/dialogue-map/dialogueVisuals.ts';
import {category, editLayout, repivot, resolveArt, stageRect} from '../../../core/dialogue-visuals/layout.ts';

const art={src:'a.png',position:{x:.5,y:1},scale:1,zIndex:0};
const view={width:1920,height:1080};
const image={width:400,height:800};
const place=layout=>resolveArt({...art,layout},view,image);

test('stage anchors and ratio bands use logical viewport dimensions',()=>{
  const tall={width:1080,height:1920};
  assert.equal(stageRect(tall,{anchor:[.5,1]}).top,1312.5);
  assert.equal(stageRect(tall,{fit:'cover'}).height,1920);
  assert.deepEqual([.56,1,1.5,2].map(width=>category({width,height:1})),['portrait','narrow','standard','ultrawide']);
  assert.equal(category(view,{breakpoints:[1,1.3,1.7]}),'ultrawide');
  assert.equal(resolveArt(art,tall,image).py,1920);
  assert.equal(resolveArt({...art,layout:{}},tall,image).py,1263.75);
});

test('all six size modes preserve source aspect and support pivot changes without displacement',()=>{
  for(const [mode,height] of Object.entries({referenceHeight:540,referenceWidth:1920,viewportHeight:1080,viewportWidth:3840,designPixels:1,native:800})){
    const layout={reference:'custom',rect:[.1,.1,.5,.5],size:{mode,value:1}};
    const p=place(layout);
    assert.equal(p.height,height);
    assert.equal(p.width,height/2);
    const next=place({...layout,...repivot(p,[.3,.2])});
    assert.ok(Math.abs(next.left-p.left)<1e-5 && Math.abs(next.top-p.top)<1e-5);
  }
});

test('safe area, measured dialogue edge and conflicting limits',()=>{
  const dialogue={left:0,top:0,width:1920,height:710};
  assert.equal(resolveArt({...art,layout:{reference:'dialogueArea'}},{...view,dialogue},image).py,710);
  const p=place({reference:'safeArea',anchor:[2,1],constraints:{minHeight:1,maxWidth:.2,keepPivotVisible:true,pivotSafeMargin:.1}});
  assert.equal(p.ay,1026);
  assert.equal(p.px,1728);
  assert.equal(p.conflict,true);
  assert.equal(p.width,384);
});

test('portrait edits and partial line updates keep other bands intact, null restores base',()=>{
  const layout={size:{mode:'viewportHeight',value:.6},anchor:[.1,.2]};
  const a=editLayout({...art,layout},'portrait',{size:{value:.4}});
  const first=applyDialogueVisuals(undefined,{characters:{a}});
  const second=applyDialogueVisuals(first,{characters:{a:{variants:{portrait:{anchor:[.4,.3]}}}}});
  const tall={width:500,height:1000};
  assert.equal(resolveArt(second.characters.a,tall,image).height,400);
  assert.equal(resolveArt(second.characters.a,view,image).height,648);
  const reset=applyDialogueVisuals(second,{characters:{a:{variants:{portrait:null}}}});
  assert.equal(resolveArt(reset.characters.a,tall,image).height,600);
  assert.deepEqual(first.characters.a.variants.portrait,{size:{value:.4}});
});

test('reject degenerate references, malformed dimensions and unknown variants',()=>{
  for(const stage of [{breakpoints:[1,1,2]},{safeInsets:[.6,0,.4,0]},{referenceSize:{width:0,height:1}}])
    assert.equal(isDialogueVisuals({stage}),false);
  for(const a of [{layout:{rect:[0,0,-1,1]}},{layout:{size:{value:0}}},{variants:{wide:{}}}])
    assert.equal(isDialogueVisuals({characters:{a}}),false);
});

test('named points inherit, follow stage updates, and safely fall back after removal',()=>{
  const stage={points:{left:[.25,.3]}};
  const layout={anchorPoint:'left',pivotPoint:'eyes',points:{eyes:[.35,.2]},anchor:[.4,.6]};
  const initial=applyDialogueVisuals(undefined,{stage,characters:{a:{...art,layout}}});
  const moved=applyDialogueVisuals(initial,{stage:{points:{left:[.75,.3]}}});
  const p=resolveArt(moved.characters.a,view,image,moved.stage);
  assert.equal(p.px,1440);
  assert.equal(p.top+p.height*.2,324);
  assert.deepEqual(repivot(p,[.5,.3]).points,{eyes:[.5,.3]});
  const clear=applyDialogueVisuals(moved,{stage:{points:{left:null}}});
  assert.equal(resolveArt(clear.characters.a,view,image,clear.stage).px,768);
  assert.deepEqual(initial.stage.points.left,[.25,.3]);
});

test('cast reflows in stable order on entry and exit, fixed actors stay outside the queue',()=>{
  const stage={autoLayout:{mode:'row',reference:'viewport',gap:40}};
  const item=order=>({...art,layout:{order}});
  const cast={a:item(2),fixed:item(null),b:item(1),c:item(2)};
  const pos=k=>resolveArt(cast[k],view,image,stage,cast,k);
  assert.equal(pos('fixed').slot,undefined);
  assert.equal(pos('b').slot.left,0);
  assert.ok(pos('a').left<pos('c').left);
  delete cast.b;
  assert.equal(pos('a').slot.width,940);
  delete cast.c;
  assert.equal(pos('a').px,960);
});

test('grid centers incomplete rows within measured dialogue subregion and honors variant opt-out',()=>{
  const stage={autoLayout:{mode:'grid',columns:2,reference:'dialogueArea',rect:[.25,0,.75,1],gap:0}};
  const cast={a:art,b:art,c:{...art,variants:{portrait:{order:null}}}};
  const screen={...view,dialogue:{left:0,top:0,width:1920,height:800}};
  const p=resolveArt(cast.c,screen,image,stage,cast,'c');
  assert.deepEqual(p.slot,{left:840,top:400,width:720,height:400});
  assert.equal(p.py,800);
  assert.equal(resolveArt(cast.c,{width:400,height:800},image,stage,cast,'c').slot,undefined);
});

test('reject invalid points and auto-layout settings',()=>{
  for(const stage of [{points:{bad:[0]}},{autoLayout:{columns:0}},{autoLayout:{gap:-1}},{autoLayout:{rect:[0,0,0,1]}}])
    assert.equal(isDialogueVisuals({stage}),false);
  for(const layout of [{points:{bad:'x'}},{anchorPoint:' '},{order:false}])
    assert.equal(isDialogueVisuals({characters:{a:{layout}}}),false);
});
