import test from 'node:test';
import assert from 'node:assert/strict';
import {expression,diagnose,expandBranch,validKey} from './editing.ts';
import {parseUiDocument} from '../../../core/ui-document/uiDocument.ts';

test('number expressions use precedence, original per-node values and reject invalid input',()=>{
  assert.equal(expression('1920 / (1 + 3)',0),480);
  assert.equal(expression('+=2*3',16),22);
  assert.equal(expression('*=1.5',10),15);
  for(const raw of ['','3/0','2+','1e10','document.location','1;foo()']) assert.equal(expression(raw,1),undefined);
});
test('diagnostics check local resources and typed references, notes survive parsing',()=>{
  const doc=parseUiDocument({schemaVersion:2,presetKey:'menu',rootIds:['one'],nodes:{
    one:{type:'image',note:'图片备注',props:{src:'/a%20b.png',navRight:'missing'},childIds:['two']},
    two:{type:'image',parentId:'one',props:{src:'/absent.png'},childIds:['three']},
    three:{type:'missing',parentId:'two'}
  }});
  const errors=diagnose(doc,t=>t==='image'?{component:true,fields:[{path:'src',control:'image',label:'图片'}]}:undefined,new Set(['a b.png']));
  assert.equal(doc.nodes.one.note,'图片备注');
  assert.equal(errors.get('one').length,1);
  assert.match(errors.get('one')[0],/missing/);
  assert.match(errors.get('two')[0],/absent/);
  assert.match(errors.get('three')[0],/未注册/);
  assert.deepEqual([...expandBranch(doc.nodes,'one',new Set())],['one','two']);
});
test('new keys cannot shadow an existing file or catalog',()=>{
  assert.equal(validKey('INDEX',[]),false);
  assert.equal(validKey('shop',['Shop']),false);
  assert.equal(validKey('shop_2',['Shop']),true);
});
