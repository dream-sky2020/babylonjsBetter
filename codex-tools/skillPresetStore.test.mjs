import test from 'node:test'
import assert from 'node:assert/strict'
import * as fs from 'node:fs/promises'
import path from 'node:path'
import {tmpdir} from 'node:os'
import {Readable} from 'node:stream'
import {skillPresetRequest,skillLibrary,skillManifest} from './skillPresetStore.mjs'
import {encode,decode} from '../labs/standalone/skill-effect-editor-lab/timeline.js'

const raw=(name,id)=>encode({name,...(id?{id}:{}),version:1,fps:60,length:12,clips:[],tags:['近战','物理']})
async function setup(t){
  const dir=await fs.mkdtemp(path.join(tmpdir(),'skill-library-'))
  t.after(()=>fs.rm(dir,{recursive:true,force:true}))
  async function call(method,params,body='',headers={}){
    const req=Object.assign(Readable.from([Buffer.from(body)]),{url:'/?'+new URLSearchParams(params),
      method,headers:{host:'localhost',origin:'http://localhost',...headers}})
    const result={}
    await skillPresetRequest(req,{writeHead(n){result.status=n},end(s){result.data=JSON.parse(s)}},dir)
    return result
  }
  return {dir,call}
}
test('nested folders, legacy IDs, moves, stale revisions and non-empty folders',async t=>{
  const {dir,call}=await setup(t)
  assert.equal((await call('PUT',{name:'斩击'},raw('斩击'))).status,200)
  const first=(await skillLibrary(dir)).items[0]
  assert.equal(first.id,undefined)
  assert.equal((await call('POST',{folder:'技能/剑术'})).status,200)
  const move={name:'技能/剑术/强斩',from:first.path}
  assert.equal((await call('PUT',move,raw('强斩','slash'),{'if-match':'stale'})).status,409)
  assert.equal((await call('PUT',move,raw('强斩','slash'),{'if-match':first.revision})).status,200)
  assert.equal((await call('DELETE',{folder:'技能/剑术'})).status,409)
  assert.equal((await call('POST',{folder:'技能/刀术',from:'技能/剑术'})).status,200)
  const item=(await skillLibrary(dir)).items[0]
  assert.equal(item.path,'技能/刀术/强斩')
  assert.equal((await skillManifest(dir)).byId.slash,'skillEffects/技能/刀术/强斩.toml')
  assert.deepEqual(item.tags,['近战','物理'])
  assert.equal(decode((await call('GET',{id:'slash'})).data).name,'强斩')
  assert.equal((await call('DELETE',{name:item.path},'',{'if-match':item.revision})).status,200)
  assert.equal((await call('DELETE',{folder:item.folder})).status,200)
})
test('duplicate IDs, damaged files, origin and directory checks',async t=>{
  const {dir,call}=await setup(t)
  await fs.writeFile(path.join(dir,'bad.toml'),'[[bad')
  const results=await Promise.all(['a','b'].map(name=>call('PUT',{name},raw(name,'same'))))
  assert.deepEqual(results.map(r=>r.status).sort(),[200,409])
  assert.ok((await skillLibrary(dir)).items.find(i=>i.name==='bad').error)
  await fs.writeFile(path.join(dir,'extra.toml'),raw('extra','same'))
  assert.equal((await call('GET',{id:'same'})).status,409)
  assert.deepEqual((await skillManifest(dir)).byId,{})
  assert.equal((await call('POST',{folder:'../outside'})).status,400)
  assert.equal((await call('POST',{folder:'test'},'',{origin:'http://other'})).status,403)
  assert.throws(()=>decode(raw('a','valid').replace('valid','invalid id')))
})
