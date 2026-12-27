import {derive,validSeed} from '../random/random.js'
import {bindInputs} from '../inputs/definitions.js'
export {bindInputs}
import {compile,run,scope} from '../inputs/expression.js'
import {end,limits,MAX} from './timeline.js'

const record=x=>x!==null&&typeof x==='object'&&!Array.isArray(x)
const spatial=['x','y','scale','rotation','mirror']
const sampleKeys=new Set([...spatial,'frame','progress','time','globalFrame','globalTime'])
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
  let input
  try{
    input=bindInputs(doc.inputs,supplied,seed,options)
    // Debug playback freezes live getters so a later seek samples the same inputs.
    if(options.snapshotInputs)input={...input}
  }catch(e){input=null;onError('初始化 · '+e.message)}
  if(input)options.captureInputs?.(input)
  return effectPlanFromInputs(doc,input,seed,onError)
}

// Debug copies rebuild from resolved values without keeping live variable readers.
export function effectPlanFromInputs(doc,input,seed,onError=message=>{throw Error(message)}){
  const clips=[]
  let shared
  if(input)try{
    shared=scope(null,{input,PI:Math.PI})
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
          // Reset every local (including script-defined variables and functions).
          // The parent scope keeps live input getters, even during a paused redraw.
          const env=scope(context)
          const updateOptions={seed:instanceSeed,frame:0,budget:{left:0}}
          let failed=false
          clip.sample=(globalFrame,output={})=>{
            if(failed)return clip
            try{
              const frame=globalFrame-clip.frame
              const progress=clip.duration===1?1:frame/(clip.duration-1)
              const values=env.values
              if(values.size>sampleKeys.size){
                for(const key of values.keys())if(!sampleKeys.has(key))values.delete(key)
              }
              if(env.functions.size)env.functions.clear()
              for(const key of spatial){
                output[key]=initial[key]
                values.set(key,initial[key])
              }
              values.set('frame',frame)
              values.set('progress',progress)
              values.set('time',frame/60)
              values.set('globalFrame',globalFrame)
              values.set('globalTime',globalFrame/60)
              updateOptions.budget.left=1500
              updateOptions.frame=frame
              updateOptions.output=output
              try{run(update,env,updateOptions)}finally{updateOptions.output=undefined}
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
