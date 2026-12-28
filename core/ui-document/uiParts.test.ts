import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join, relative } from 'node:path';
import ts from 'typescript';

const core = fileURLToPath(new URL('../', import.meta.url));
const files = ['ui/prefabs', 'ui-document'].flatMap(folder =>
  readdirSync(join(core,folder), { recursive:true, encoding:'utf8' })
    .filter(name => name.endsWith('.tsx') && !name.endsWith('.test.tsx'))
    .map(name => join(core,folder,name)));
files.push(join(core,'dialogue-preview/DialoguePortraitImage.tsx'));

test('预制件和共享渲染器的 DOM 与 SVG 元素声明部件名，重复项提供定位键',()=>{
  const failures:string[]=[];
  for(const file of files){
    const tree=ts.createSourceFile(file,readFileSync(file,'utf8'),ts.ScriptTarget.Latest,true);
    function check(node:ts.Node) {
      if(ts.isJsxOpeningElement(node)||ts.isJsxSelfClosingElement(node)){
        const tag=node.tagName.getText();
        if(/^[a-z]/.test(tag)){
          const attrs=new Map(node.attributes.properties.filter(ts.isJsxAttribute).map(a=>[a.name.getText(),a.initializer]));
          const where=relative(core,file)+':'+(tree.getLineAndCharacterOfPosition(node.getStart()).line+1)+' <'+tag+'>';
          const part=attrs.get('data-ui-part');
          if(!part)failures.push(where+' 缺少 data-ui-part');
          else if(ts.isStringLiteral(part)&&!/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(part.text))
            failures.push(where+' 部件名应使用小写短横线格式');
          // A key on an uncontrolled form input may just reset its state.
          const repeated = attrs.has('key') && ts.findAncestor(node, ancestor =>
            ts.isCallExpression(ancestor) && ts.isPropertyAccessExpression(ancestor.expression)
            && ['map','flatMap'].includes(ancestor.expression.name.text));
          if(repeated&&!attrs.get('data-ui-key'))failures.push(where+' 缺少 data-ui-key');
        }
      }
      ts.forEachChild(node,check);
    }
    // The document's positioning wrappers, scroll extents and stylesheet
    // are outside prefab ownership. Check the basic renderer below them.
    for(const statement of tree.statements){
      if(file.endsWith('UiDocumentView.tsx') && ts.isVariableStatement(statement)
        && statement.declarationList.declarations.some(d=>d.name.getText()==='UiDocumentView'))continue;
      check(statement);
    }
  }
  assert.deepEqual(failures,[]);
});
