import {randomUUID,createHash} from 'node:crypto'
import * as fs from 'node:fs/promises'
import path from 'node:path'
import {decode} from '../labs/standalone/skill-effect-editor-lab/timeline.js'

const limit=512*1024
const revision=raw=>createHash('sha256').update(raw).digest('hex')
const missing=e=>{if(e.code!=='ENOENT')throw e}
const conflict=message=>{throw Object.assign(Error(message),{status:409})}
function segment(value){
  if(typeof value!=='string'||!/^[\p{L}\p{N}_ -]{1,64}$/u.test(value)||value.trim()!==value||/^(CON|NUL|COM\d|LPT\d|AUX|PRN)$/i.test(value))
    throw Error('名称仅可使用 1–64 个文字、数字、空格、横线和下划线')
  return value
}
async function folder(root,key='',create=false){
  if(typeof key!=='string')throw Error('分类无效')
  const parts=key===''?[]:key.split('/').map(segment)
  if(create)await fs.mkdir(root,{recursive:true})
  let dir=root
  for(const part of ['',...parts]){
    dir=path.join(dir,part)
    if(create&&part)await fs.mkdir(dir).catch(e=>{if(e.code!=='EEXIST')throw e})
    if(!(await fs.lstat(dir)).isDirectory())throw Error('无效目录或符号链接')
  }
  return dir
}
async function filePath(root,name,create=false){
  const parts=name.split('/'),base=segment(parts.pop())
  return path.join(await folder(root,parts.join('/'),create),base+'.toml')
}
async function load(file){
  const st=await fs.lstat(file)
  if(!st.isFile()||st.size>limit)throw Error('不是普通文件或超过 512 KB')
  return fs.readFile(file,'utf8')
}

export async function skillLibrary(root){
  const folders=[],items=[]
  async function visit(key){
    const dir=await folder(root,key)
    for(const entry of await fs.readdir(dir,{withFileTypes:true})){
      const name=key?key+'/'+entry.name:entry.name
      if(entry.isDirectory()){
        try{segment(entry.name)}catch{continue}
        folders.push(name)
        await visit(name)
      }else if(entry.isFile()&&entry.name.endsWith('.toml')){
        const item={path:name.slice(0,-5),folder:key,name:entry.name.slice(0,-5)}
        items.push(item)
        try{
          segment(item.name)
          const raw=await load(path.join(dir,entry.name))
          item.revision=revision(raw)
          const doc=decode(raw)
          Object.assign(item,{id:doc.id,name:doc.name,description:doc.description??'',tags:doc.tags??[],
            length:doc.length,tracks:doc.tracks,dependencies:[...new Set(doc.clips.map(c=>c.path))],count:doc.clips.length})
        }catch(e){item.error=e.code?'读取失败':e.message}
      }
    }
  }
  if(await fs.lstat(root).catch(missing))await visit('')
  const ids=new Map()
  for(const item of items){
    if(!item.id)continue
    const other=ids.get(item.id)
    if(other)item.error=other.error='配置 ID 重复：'+item.id
    ids.set(item.id,item)
  }
  return {folders:folders.sort(),items:items.sort((a,b)=>a.path.localeCompare(b.path,'zh-CN'))}
}

export async function skillManifest(root){
  const {folders,items}=await skillLibrary(root)
  const byId=Object.fromEntries(items.filter(i=>i.id&&!i.error).map(i=>[i.id,'skillEffects/'+i.path+'.toml']))
  return {folders,items,byId}
}

async function checkSource(root,key,expected){
  const src=await filePath(root,key)
  if(!expected||revision(await load(src))!==expected)conflict('磁盘文件已改变，请刷新配置库后重新打开')
  return src
}
async function mutate(root,method,q,headers,raw){
  const name=q.get('name'),from=q.get('from'),expected=headers['if-match']
  if(q.has('folder')){
    const key=q.get('folder')
    if(!key)throw Error('不能操作根目录')
    if(method==='DELETE')return fs.rmdir(await folder(root,key))
    if(method!=='POST')throw Error('分类操作无效')
    const parts=key.split('/'),base=segment(parts.pop())
    const dst=path.join(await folder(root,parts.join('/'),true),base)
    if(!from)return fs.mkdir(dst)
    const src=await folder(root,from)
    if(await fs.lstat(dst).catch(missing))conflict('分类已存在')
    return fs.rename(src,dst)
  }
  if(!name)throw Error('缺少文件名')
  if(method==='DELETE')return fs.unlink(await checkSource(root,name,expected))
  if(method!=='PUT')throw Error('操作无效')
  const doc=decode(raw)
  if(doc.name!==name.split('/').at(-1))throw Error('配置名称不匹配')
  const source=from||name
  const src=expected?await checkSource(root,source,expected):null
  if(from&&!src)conflict('移动配置需要版本信息')
  const library=await skillLibrary(root)
  const existing=library.items.find(i=>i.path===source)
  if(doc.id&&library.items.some(i=>i.id===doc.id&&i.path!==source))conflict('已有相同配置 ID')
  if(existing?.id&&doc.id!==existing.id&&!existing.error)conflict('配置 ID 已改变，请另存为')
  const file=await filePath(root,name,true)
  const temp=path.join(path.dirname(file),randomUUID()+'.tmp')
  try{
    await fs.writeFile(temp,raw,{flag:'wx'})
    if((src&&src!==file)||headers['if-none-match']==='*'){
      await fs.link(temp,file)
      if(src&&src!==file){
        try{await fs.unlink(src)}catch(e){await fs.unlink(file);throw e}
      }
    }else await fs.rename(temp,file)
  }finally{await fs.unlink(temp).catch(()=>{})}
  return name
}

// Serialize local writes so duplicate checks and file moves cannot race other editor tabs.
let pending=Promise.resolve()
export async function skillPresetRequest(req,res,dir){
  const send=(code,value)=>{
    res.writeHead(code,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'})
    res.end(JSON.stringify(value??true))
  }
  try{
    const q=new URL(req.url,'http://localhost').searchParams
    if(req.method==='GET'){
      await pending
      if(q.has('name'))return send(200,await load(await filePath(dir,q.get('name'))))
      const lib=await skillLibrary(dir)
      if(q.has('id')){
        const item=lib.items.find(i=>i.id===q.get('id'))
        if(!item)return send(404,'配置不存在')
        if(item.error)conflict(item.error)
        return send(200,await load(await filePath(dir,item.path)))
      }
      return send(200,q.has('library')?lib:lib.items.map(i=>i.path))
    }
    if(!['PUT','POST','DELETE'].includes(req.method))return send(405,'方法不支持')
    if(req.headers.origin!=='http://'+req.headers.host&&req.headers.origin!=='https://'+req.headers.host)
      return send(403,'仅允许同源操作')
    const chunks=[]
    let size=0
    for await(const chunk of req){
      if((size+=chunk.length)>limit)throw Error('配置文件过大')
      chunks.push(chunk)
    }
    const job=pending.then(()=>mutate(dir,req.method,q,req.headers,Buffer.concat(chunks).toString('utf8')))
    pending=job.catch(()=>{})
    send(200,await job)
  }catch(e){
    if(e.code==='EEXIST')return send(409,'已有同名配置或分类')
    if(e.code==='ENOTEMPTY')return send(409,'只能删除空分类')
    send(e.status??(e.code==='ENOENT'?404:400),e.code?'配置读写失败，请刷新后检查文件或目录':e.message)
  }
}
