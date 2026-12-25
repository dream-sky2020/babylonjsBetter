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
