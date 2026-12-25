import test from 'node:test';
import assert from 'node:assert/strict';
import {ratio,zoomAround,resizeFrame} from '../../../core/editor-preview/resolution.ts';
import {isDialogueVisuals} from '../../../core/dialogue-map/dialogueVisuals.ts';
import {artworkPatch,composeScene,mergeArt,previewArtwork} from './previewArtwork.ts';

test('preview zoom preserves the scene point under the cursor',()=>{
  assert.equal(ratio({width:1920,height:1200}),'8:5');
  const view={x:31,y:78,scale:.6};
  const after=zoomAround(view,1.4,64,120);
  assert.ok(Math.abs((64-after.x)/after.scale-(64-view.x)/view.scale)<1e-8);
  assert.ok(Math.abs((120-after.y)/after.scale-(120-view.y)/view.scale)<1e-8);
  assert.equal(zoomAround(view,100,0,0).scale,4);
});

test('artwork preview edits only the chosen line and preserves inherited fields and transitions',()=>{
  const first={visuals:{characters:{a:{src:'test.png',scale:1.3}},illustration:{src:'field.png'},transition:{kind:'fade',durationMs:300}}};
  const next={};
  const doc={graph:{nodes:new Map([['n',{id:'n',lineOrder:['1','2'],lines:new Map([['1',first],['2',next]])}]])}};
  const path=['1','2'].map(lineId=>({nodeId:'n',lineId}));
  let scene,frame;
  const layer=previewArtwork(doc,{update(value){frame=value},dispose(){}},s=>{scene=s});
  for(const lineIndex of [0,1])layer.update(null,{nodeId:'n',lineIndex});
  assert.deepEqual(scene.origins.get('a'),path[0]);
  const changed={...scene.frame.characters.a,scale:2};
  layer.preview('a',changed);
  assert.equal(frame.characters.a.scale,2);
  assert.equal(first.visuals.characters.a.scale,1.3);
  layer.preview('a');
  assert.equal(frame.characters.a.scale,1.3);
  const patch=artworkPatch(scene,'a',changed);
  next.visuals=mergeArt(undefined,patch);
  assert.deepEqual(next.visuals,{characters:{a:{scale:2}}});
  layer.refresh();
  assert.equal(frame.characters.a.src,'test.png');
  assert.deepEqual(scene.origins.get('a'),path[1]);
  delete next.visuals;
  first.visuals=mergeArt(first.visuals,patch);
  layer.refresh();
  assert.equal(frame.characters.a.scale,2);
  assert.equal(first.visuals.transition.durationMs,300);
  next.visuals={characters:null,illustration:null};
  assert.equal(composeScene(doc,path).origins.size,0);
  layer.dispose();
});

test('CG transforms and opacity are bounded, old declarations remain valid',()=>{
  const illustration={src:'a.png',fit:'contain',scale:1.5,position:{x:.2,y:.8},opacity:.3};
  assert.ok(isDialogueVisuals({illustration,characters:{a:{opacity:0}}}));
  assert.ok(isDialogueVisuals({illustration:{src:'a.png'}}));
  for(const invalid of [{scale:0},{opacity:2},{position:{x:1}}])
    assert.equal(isDialogueVisuals({illustration:{...illustration,...invalid}}),false);
});

test('resize in view coordinates anchors opposite sides and locks aspect on corners',()=>{
  const size={width:1280,height:960}, view={x:30,y:-4,scale:.5};
  const left=resizeFrame(size,view,'w',-60,40,false);
  assert.equal(left.width,1400);
  assert.equal(left.height,960);
  assert.equal(left.view.x+left.width*.25,view.x+size.width*.25);
  const corner=resizeFrame(size,view,'se',80,60,true);
  assert.equal(corner.width,1440);
  assert.equal(corner.height,1080);
  assert.equal(corner.view.y-corner.height*.25,view.y-size.height*.25);
  const side=resizeFrame(size,view,'n',0,120,true);
  assert.equal(side.width/side.height,4/3);
  assert.equal(side.view.x,view.x);
  assert.equal(resizeFrame(size,view,'s',0,-9999,false).height,64);
  assert.equal(resizeFrame(size,view,'e',9999,0,false).width,8192);
});
