import {derive,validSeed} from './effectRandom.js'
import {parse} from 'smol-toml'
import {compile,run,scope} from './effectScript.js'
import {end,limits,MAX} from './timeline.js'

const record=x=>x!==null&&typeof x==='object'&&!Array.isArray(x)
export function bindInputs(definitions={},supplied={},seed=1){
  validSeed(seed)
  if(!record(definitions)||!record(supplied))throw Error('输入必须是具名数据表')
  const input=Object.create(null)
  for(const key of Object.keys(supplied))if(!Object.hasOwn(definitions,key))throw Error('未声明输入 '+key)
  for(const [name,def] of Object.entries(definitions)){
    try{
      if(!record(def))throw Error('需要输入定义表')
      let value=def.default
      if(Object.hasOwn(supplied,name))value=supplied[name]
      else if(def.random!==undefined){
        if(typeof def.random!=='string')throw Error('随机规则需要表达式文本')
        value=run(compile(def.random),scope(null,{PI:Math.PI}),{seed:derive(seed,'input:'+name),expression:true})
      }
      if(def.format){
        if(!['json','toml'].includes(def.format))throw Error('格式应为 json 或 toml')
        if(typeof value==='string')value=def.format==='toml'?parse(value):JSON.parse(value)
        if(!record(value)&&!Array.isArray(value))throw Error('需要对象或数组')
      }else if(!['number','string','boolean'].includes(def.type)||typeof value!==def.type||
        def.type==='number'&&!Number.isFinite(value))throw Error('需要 '+def.type)
      input[name]=structuredClone(value)
    }catch(e){throw Error('输入 '+name+' · '+e.message)}
  }
  return input
}

const spatial=['x','y','scale','rotation','mirror']
function check(key,value){
  if(key==='mirror'&&typeof value==='boolean')return value
  const rule=limits[key==='delay'?'frame':key]
  if(!rule||!Number.isFinite(value)||value<rule[1]||value>rule[2])throw Error(key+' 数值缺失、类型错误或越界')
  return ['delay','duration','offset'].includes(key)?Math.round(value):value
}

// Generated instances never enter the authoring tracks or the TOML serializer.
export function createEffectPlan(doc,supplied={},options={}){
  const {seed=1,onError=message=>{throw Error(message)}}=typeof options==='function'?{onError:options}:options
  validSeed(seed)
  const clips=[]
  let shared
  try{
    shared=scope(null,{input:bindInputs(doc.inputs,supplied,seed),PI:Math.PI})
    if(doc.initScript)run(compile(doc.initScript),shared,{seed:derive(seed,'init')})
  }catch(e){shared=null;onError('初始化 · '+e.message)}
  for(const [index,base] of doc.clips.entries()){
    if(!doc.tracks[base.type][base.track-1]||base.muted)continue
    if(!base.spawnScript?.trim()&&!base.updateScript?.trim()){clips.push(base);continue}
    if(!shared)continue
    const prefix='片段 '+(index+1)+' · '
    const generated=[]
    try{
      const clipSeed=derive(seed,'clip:'+(base.id??index))
      const local=scope(shared,{base})
      const update=base.updateScript?.trim()?compile(base.updateScript):null
      const spawn=(options={})=>{
        if(!record(options))throw Error('spawn 需要属性对象')
        if(clips.length+generated.length>=256)throw Error('实例上限 256')
        const instanceSeed=derive(clipSeed,generated.length)
        const clip={...base,particleSeed:derive(instanceSeed,'particles')>>>1}
        for(const [k,v] of Object.entries(options)){
          if(k==='data')continue
          if(k==='delay')clip.frame+=check(k,v)
          else if([...spatial,'speed','offset','duration'].includes(k))clip[k]=check(k,v)
          else throw Error('不支持生成属性 '+k)
        }
        if(end(clip)>MAX)throw Error('播放时长超过一小时')
        if(update){
          const initial=Object.fromEntries(spatial.map(k=>[k,clip[k]]))
          const context=scope(local,{data:options.data,index:generated.length,duration:clip.duration})
          let failed=false
          clip.sample=globalFrame=>{
            if(failed)return clip
            try{
              const frame=globalFrame-clip.frame
              const progress=clip.duration===1?1:frame/(clip.duration-1)
              const output={...initial}
              const env=scope(context,{...initial,frame,progress,time:frame/60,globalFrame,globalTime:globalFrame/60})
              run(update,env,{output,seed:instanceSeed,frame,budget:{left:1500}})
              for(const key of spatial)check(key,output[key])
              return output
            }catch(e){
              failed=true
              onError(prefix+'更新 · '+e.message)
              return clip
            }
          }
        }
        generated.push(clip)
      }
      if(base.spawnScript?.trim())run(compile(base.spawnScript),local,{spawn,seed:clipSeed})
      else spawn()
      for(const c of generated)c.sample?.(c.frame)
      clips.push(...generated)
    }catch(e){onError(prefix+e.message)}
  }
  return {seed,clips,length:Math.max(doc.length,...clips.map(end))}
}
