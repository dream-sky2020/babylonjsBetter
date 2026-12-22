import test from 'node:test';
import assert from 'node:assert/strict';
import { parseUiDocument, encodeUiDocumentLibrary } from './uiDocument.ts';
import { UiDocumentStore } from './uiDocument.store.ts';
import { visualTransform } from './uiVisualTransform.ts';
import { panelDefaults, imageDefaults, labelDefaults, imageFields, panelFields, labelFields } from '../ui/prefabs/visualFields.ts';

test('blank UI is unsaved until explicitly saved, new visual fields survive JSON and undo', () => {
  const doc = parseUiDocument({ schemaVersion:2, presetKey:'blank', name:'空白', canvas:{width:1920,height:1080}, nodes:{}, rootIds:[] });
  const store = new UiDocumentStore(doc, false);
  assert.equal(store.dirty,true);
  assert.deepEqual(store.getDocument().rootIds,[]);
  store.markSaved();
  for (const [type,defaults] of Object.entries({panel:panelDefaults,image:imageDefaults,label:labelDefaults})) {
    store.addNode({ id:type, name:type, type, parentId:null, childIds:[], visible:true, locked:false, definitionVersion:1,
      opacity:1, layout:{mode:'absolute',x:0,y:0,width:120,height:48,zIndex:1},
      props:{...defaults,uiRotation:45,uiScaleX:2,uiFlipX:true} });
  }
  const encoded = encodeUiDocumentLibrary({blank:store.getDocument()});
  const copy = parseUiDocument(JSON.parse(JSON.stringify(encoded)).blank);
  assert.deepEqual(copy.nodes,store.getDocument().nodes);
  assert.equal(visualTransform(copy.nodes.image).transform,'rotate(45deg) scale(-2,1)');
  store.undo();
  assert.equal(store.getDocument().nodes.label,undefined);
  store.redo();
  assert.equal(store.getDocument().nodes.label.props.weight,500);
});

test('inspector only exposes applicable visual fields', () => {
  const visible = (fields:typeof imageFields, props:Record<string,unknown>) =>
    fields.filter(f => !f.when || f.when(props)).map(f => f.path);
  assert.ok(!visible(panelFields,panelDefaults).includes('src'));
  assert.ok(!visible(labelFields,labelDefaults).includes('fill'));
  assert.ok(!visible(imageFields,imageDefaults).includes('sliceTop'));
  assert.ok(visible(imageFields,{imageMode:'sliced'}).includes('sliceTop'));
  assert.ok(visible(panelFields,{backgroundMode:'image',imageMode:'filled'}).includes('direction'));
});
