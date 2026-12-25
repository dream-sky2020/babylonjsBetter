import {inputTables,parseDeclarations,normalizeInputs,formatBindings} from '../../../core/inputs/definitions.js'
import {parse,stringify} from 'smol-toml'
import {bindInputs,createEffectPlan} from './effectPlan.js'

const $=id=>document.getElementById(id)
const labels={inputs:'外部输入 · TOML',initScript:'初始化脚本',spawnScript:'生成脚本',updateScript:'更新脚本'}
const hints={
  inputs:'[inputs.damage]\ntype = "number"\ndefault = 100\n\n[inputs.roll]\ntype = "integer"\nrandom = "randomInt(1, 6)"\n\n[inputs.score]\ntype = "integer"\nref = true',
  initScript:'const power = sqrt(input.damage)',
  spawnScript:'for (const p of input.positions) {\n  spawn({x: p[0], y: p[1]})\n}',
  updateScript:'x = lerp(0, data.x, progress)'
}
const drafts=new WeakMap()
const expanded=new Set()
function fieldText(owner,key){
  if(key==='inputs')return formatBindings(normalizeInputs(owner.inputs))
  return owner[key]??''
}
function writeField(owner,key,text){
  if(key==='inputs'){
    const bindings=parseDeclarations(text)
    if(Object.keys(bindings).length)owner.inputs=inputTables(bindings)
    else delete owner.inputs
  }else if(text.trim())owner[key]=text
  else delete owner[key]
}

export function createScriptEditor(api){
  const modal=$('scriptDialog'),source=$('scriptSource'),error=$('scriptError')
  let overrides={}
  function open(title,text,hint,apply,simulation=false){
    $('scriptTitle').textContent=title
    $('scriptHelp').textContent=hint
    $('scriptReset').hidden=!simulation
    $('scriptApply').textContent=simulation?'应用并试播':'应用'
    error.textContent=''
    source.value=text
    $('scriptApply').onclick=()=>{
      try{apply(source.value);modal.close()}catch(e){error.textContent=e.message}
    }
    $('scriptReset').onclick=()=>{source.value='';$('scriptApply').click()}
    modal.showModal()
    source.focus()
  }
  $('scriptClose').onclick=()=>modal.close()
  modal.onkeydown=e=>{
    if((e.ctrlKey||e.metaKey)&&['s','Enter'].includes(e.key)){e.preventDefault();$('scriptApply').click()}
  }
  $('simulate').onclick=()=>{
    const doc=api.doc()
    try{
      const values=bindInputs(doc.inputs,overrides,api.seed(),{preview:true})
      const notes=[]
      for(const [name,def] of Object.entries(doc.inputs??{})){
        if(def.ref||def.key)notes.push('# '+name+' 是共享引用，试播时使用本地模拟值')
        if(def.random&&!Object.hasOwn(overrides,name)){
          notes.push('# 随机值，去掉下一行的 # 可固定此输入')
          notes.push(stringify({[name]:values[name]}).trim().split('\n').map(line=>'# '+line).join('\n'))
          delete values[name]
        }
      }
      const text=[...notes,stringify(values)].join('\n')
      open('模拟输入 · '+doc.name,text,'直接编辑运行值，无需 inputs 前缀。每个具名输入整体替换，空白恢复默认。仅影响当前时间轴试播。',raw=>{
        const next=parse(raw)
        createEffectPlan(doc,next,{seed:api.seed(),preview:true})
        overrides=raw.trim()?next:{}
        $('simulate').classList.toggle('active',!!Object.keys(overrides).length)
        api.replay()
      },true)
    }catch(e){api.warn(e.message)}
  }
  function reset(){
    overrides={}
    $('simulate').classList.remove('active')
  }
  function pendingChanges(){
    const doc=api.doc()
    return [doc,...doc.clips].filter(owner=>Object.keys(drafts.get(owner)??{}).length)
  }
  function applyDrafts(){
    const changes=pendingChanges()
    if(!changes.length)return
    const doc=api.doc(),next=structuredClone(doc)
    const resetInputs=Object.hasOwn(drafts.get(doc)??{},'inputs')
    const assignments=[]
    for(const owner of changes){
      const target=owner===doc?next:next.clips[doc.clips.indexOf(owner)]
      for(const [key,text] of Object.entries(drafts.get(owner))){
        writeField(target,key,text)
        assignments.push({owner,target,key})
      }
    }
    next.version=2
    createEffectPlan(next,resetInputs?{}:overrides,{seed:api.seed(),preview:true})
    api.mark()
    for(const {owner,target,key} of assignments){
      if(key in target)owner[key]=target[key]
      else delete owner[key]
      delete drafts.get(owner)[key]
    }
    doc.version=2
    if(resetInputs)reset()
    api.refresh()
  }
  function render(host,clip){
    const doc=api.doc(), owner=clip??doc
    if(!drafts.has(owner))drafts.set(owner,{})
    const pending=drafts.get(owner)
    for(const key of clip?['spawnScript','updateScript']:['inputs','initScript']){
      const group=document.createElement('details')
      group.className='scriptField'
      group.innerHTML='<summary></summary><textarea spellcheck="false" rows="6"></textarea><div><button>放大</button><button>应用</button></div><small role="status"></small>'
      const [summary,area,zoom,apply,status]=group.querySelectorAll('summary,textarea,button,small')
      summary.textContent=labels[key]
      area.id=key+'Editor'
      area.setAttribute('aria-label',labels[key])
      area.placeholder=hints[key]
      area.value=pending[key]??fieldText(owner,key)
      group.open=expanded.has(key)||key in pending
      group.ontoggle=()=>{if(group.isConnected)group.open?expanded.add(key):expanded.delete(key)}
      area.oninput=()=>{pending[key]=area.value;status.textContent='草稿 · Ctrl+Enter 应用后保存'}
      if(key in pending)area.oninput()
      function commit(text){
        pending[key]=text
        expanded.add(key)
        applyDrafts()
      }
      apply.onclick=()=>{
        try{commit(area.value)}catch(e){status.textContent=e.message}
      }
      area.onkeydown=e=>{
        if((e.ctrlKey||e.metaKey)&&e.key==='Enter'){e.preventDefault();apply.click()}
      }
      zoom.onclick=()=>open(labels[key],area.value,hints[key],text=>{
        const old=pending[key]
        try{commit(text)}catch(e){
          if(old===undefined)delete pending[key]
          else pending[key]=old
          throw e
        }
      })
      host.append(group)
    }
  }
  return {render,reset,applyDrafts,dirty:()=>pendingChanges().length>0,inputs:()=>overrides}
}
