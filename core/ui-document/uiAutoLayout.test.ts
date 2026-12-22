import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveUiNodeLayout } from './uiDocument.layout.ts';
import { parseUiDocument } from './uiDocument.ts';
import { planFlow } from './uiAutoLayout.ts';

function example(flow:string) {
  const nodes = Object.fromEntries(['parent','a','b','c'].map(id => [id,{
    id,name:id,type:id==='parent'?'group':'image',parentId:id==='parent'?null:'parent',
    childIds:id==='parent'?['a','b','c']:[],visible:true,opacity:1,locked:false,
    layout:{mode:'absolute',x:10,y:20,width:id==='parent'?300:40,height:id==='parent'?200:25,zIndex:0},
    props:id==='parent'?{flow,gapX:5,gapY:6,paddingTop:3,paddingLeft:2,paddingRight:4,paddingBottom:7}:{},
  }]));
  return parseUiDocument({schemaVersion:2,name:'test',presetKey:'test',canvas:{},rootIds:['parent'],nodes});
}

test('row and column use hierarchy order, skip hidden and detached nodes, leave free positions intact',()=>{
  const doc=example('horizontal');
  const rect=(id:string)=>resolveUiNodeLayout(doc,id)!.layout;
  assert.equal(rect('b').x,57);
  doc.nodes.parent.childIds.reverse();
  doc.nodes.b.visible=false;
  assert.equal(rect('a').x,57);
  doc.nodes.c.props.ignoreLayout=true;
  assert.equal(rect('a').x,12);
  assert.equal(rect('c').x,20);
  doc.nodes.parent.props.flow='vertical';
  doc.nodes.c.props.ignoreLayout=false;
  assert.equal(rect('a').y,54);
  doc.nodes.parent.props.flow='free';
  assert.equal(rect('a').y,40);
});
test('grid, padding, content sizing and scroll extent agree',()=>{
  const doc=example('grid');
  Object.assign(doc.nodes.parent.props,{columns:2,cellWidth:30,cellHeight:40,fitWidth:true,fitHeight:true});
  const parent=resolveUiNodeLayout(doc,'parent')!.layout;
  assert.deepEqual([parent.width,parent.height],[71,96]);
  const c=resolveUiNodeLayout(doc,'c')!.layout;
  assert.deepEqual([c.x,c.y,c.width,c.height],[12,69,30,40]);
  assert.deepEqual(planFlow(doc,doc.nodes.parent,parent).extent,{width:71,height:96});
});
test('nested fitted container contributes to parent size and sibling position',()=>{
  const doc=example('vertical');
  const {parent,a,b,c}=doc.nodes;
  parent.props.fitHeight=true;
  parent.childIds=['a','c'];
  a.type='group'; a.props={flow:'horizontal',fitHeight:true,paddingTop:10};
  a.childIds=['b']; b.parentId='a';
  assert.equal(resolveUiNodeLayout(doc,parent)!.layout.height,76);
  assert.equal(resolveUiNodeLayout(doc,c)!.layout.y,64);
});
