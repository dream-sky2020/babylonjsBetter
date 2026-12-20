import {randomUUID} from 'node:crypto'
import * as fs from 'node:fs/promises'
import path from 'node:path'
import {decode} from '../labs/standalone/skill-effect-editor-lab/timeline.js'

export async function skillPresetRequest(req,res,dir) {
  const send=(code,value)=>{
    res.writeHead(code,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'})
    res.end(JSON.stringify(value))
  }
  try {
    const name=new URL(req.url,'http://localhost').searchParams.get('name')
    if (name===null && req.method==='GET') {
      const entries=await fs.readdir(dir,{withFileTypes:true}).catch(e=>{if(e.code==='ENOENT')return []; throw e})
      return send(200,entries.filter(e=>e.isFile() && e.name.endsWith('.toml')).map(e=>e.name.slice(0,-5)).sort())
    }
    if(!name || !/^[\p{L}\p{N}_ -]{1,64}$/u.test(name) || name.trim()!==name || /^(CON|NUL|COM\d|LPT\d|AUX|PRN)$/i.test(name))
      return send(400,'配置名只能包含文字、数字、空格、横线和下划线')
    const file=path.join(dir,name+'.toml')
    if(req.method==='GET'){
      if(!(await fs.lstat(file)).isFile()) return send(404,'配置不存在')
      return send(200,await fs.readFile(file,'utf8'))
    }
    if(req.method!=='PUT') return send(405,'方法不支持')
    if(req.headers.origin!=='http://'+req.headers.host && req.headers.origin!=='https://'+req.headers.host)
      return send(403,'仅允许同源保存')
    const chunks=[]
    let size=0
    for await(const chunk of req){
      if((size+=chunk.length)>512*1024) throw Error('配置文件过大')
      chunks.push(chunk)
    }
    const raw=Buffer.concat(chunks).toString('utf8')
    if(decode(raw).name!==name) throw Error('配置名称不匹配')
    await fs.mkdir(dir,{recursive:true})
    const temp=path.join(dir,randomUUID()+'.tmp')
    try {
      await fs.writeFile(temp,raw,{flag:'wx'})
      if(req.headers['if-none-match']==='*') await fs.link(temp,file)
      else await fs.rename(temp,file)
    } finally {await fs.unlink(temp).catch(()=>{})}
    send(200,name)
  } catch(e) {
    if(e.code==='EEXIST') return send(409,'已有同名配置，请改名或打开已有配置')
    send(400,e.code?'配置读写失败':e.message)
  }
}
