import {decode,encode} from './timeline.js'

const $=id=>document.getElementById(id)
const uid=()=>'fx_'+Array.from(crypto.getRandomValues(new Uint8Array(16)),v=>v.toString(16).padStart(2,'0')).join('')
const parseTags=value=>[...new Set(value.split(/[,，]/).map(t=>t.trim()).filter(Boolean))]
const join=(dir,name)=>dir?dir+'/'+name:name
const parent=path=>path.split('/').slice(0,-1).join('/')
const inside=(path,dir)=>path===dir||path.startsWith(dir+'/')
function add(host,tag,text,click){
  const el=document.createElement(tag)
  el.textContent=text
  if(click)el.onclick=click
  host.append(el)
  return el
}
async function request(params,method='GET',body,revision){
  const headers={}
  if(revision)headers['If-Match']=revision
  else if(method==='PUT')headers['If-None-Match']='*'
  const res=await fetch('/api/skill-effects?'+new URLSearchParams(params),{method,headers,body})
  if(!res.headers.get('content-type')?.includes('application/json'))throw Error('请启动项目开发服务')
  const result=await res.json()
  if(!res.ok)throw Error(result)
  return result
}
export function createLibrary(api){
  const tree=$('presetTree'),info=$('presetInfo'),dialog=$('presetDialog'),menu=$('presetMenu')
  const category=$('category'),filter=$('presetFilter'),tags=$('tagFilter'),search=$('presetSearch')
  let folders=[],items=[],opened=null,selected='',directory='',generation=0,session=0
  let requestId=0,pendingFolder=null
  const destination=()=>pendingFolder??opened?.folder??directory
  const folderField=$('configFolder')
  function syncFolder(){
    const dir=api.previewItem()?.folder??destination()
    options(folderField,folders,'未分类（根目录）')
    if(dir&&!folders.includes(dir))folderField.add(new Option(dir+'（不存在）',dir))
    folderField.value=dir
  }
  function inspect(preview){
    const data=preview??api.current()
    syncFolder()
    folderField.disabled=!!preview
    for(const [id,value] of [['configName',data.name],['configTags',data.tags?.join('，')],['configDescription',data.description]]){
      $(id).value=value??''
      $(id).readOnly=!!preview
    }
    $('configId').value=data.id??''
    $('configAction').textContent=preview?'打开编辑':'保存到项目'
    $('configAction').onclick=preview?safe(()=>open(preview.preset)):()=>$('save').click()
  }
  $('configName').oninput=e=>{
    api.current().name=e.target.value.trim()||'未命名'
    $('name').value=api.current().name
    render()
  }
  $('configName').onchange=e=>{e.target.value=api.current().name}
  $('configTags').oninput=e=>{api.current().tags=parseTags(e.target.value);render()}
  $('configDescription').oninput=e=>{api.current().description=e.target.value;render()}
  folderField.onchange=()=>{
    pendingFolder=folderField.value===opened?.folder?null:folderField.value
    render()
  }
  const prefs={star:[],recent:[],closed:[],click:'preview'}
  try{
    const data=JSON.parse(localStorage.getItem('skill.library'))
    if(data?.click==='open')prefs.click='open'
    for(const k of ['star','recent','closed'])if(Array.isArray(data?.[k]))prefs[k]=data[k]
  }catch{}
  function remember(){
    try{localStorage.setItem('skill.library',JSON.stringify(prefs))}catch{}
  }
  const modeButton=$('presetClickMode')
  function showMode(){
    const opening=prefs.click==='open'
    modeButton.textContent=opening?'切换为点击预览':'切换为点击打开'
    modeButton.title=opening?'当前点击配置会打开时间轴':'当前点击配置会立即预览，保留原时间轴'
  }
  modeButton.onclick=()=>{
    prefs.click=prefs.click==='open'?'preview':'open'
    showMode()
    remember()
  }
  showMode()
  const key=i=>i.id||i.path
  const chosen=()=>items.find(i=>i.path===selected)
  const missing=i=>(i.dependencies??[]).filter(path=>!api.assets.has(path))
  const issue=i=>i.error||(missing(i).length?'缺少素材：'+missing(i).join('、'):'')
  const safe=fn=>async(...args)=>{try{await fn(...args)}catch(e){api.warn(e.message)}}
  function options(select,list,first){
    const old=select.value
    select.replaceChildren(new Option(first,''),...list.map(v=>new Option(v,v)))
    if(list.includes(old))select.value=old
  }
  async function reload(){
    const id=++generation
    const lib=await request({library:1})
    if(id!==generation)return
    folders=lib.folders
    items=lib.items
    if(!folders.includes(directory))directory=''
    const rootOnly=category.value==='/'
    options(category,folders,'全部分类')
    category.add(new Option('未分类（根目录）','/'))
    if(rootOnly)category.value='/'
    options(tags,[...new Set(items.flatMap(i=>i.tags??[]))].sort(),'全部标签')
    render()
  }
  function select(i){
    selected=i.path
    for(const row of tree.querySelectorAll('[data-path]'))row.classList.toggle('selected',row.dataset.path===selected)
    details(i)
  }
  function details(i){
    info.replaceChildren()
    if(!i){info.textContent='双击打开 · 右键管理 · 拖入分类移动';return}
    add(info,'b',i.name)
    add(info,'div',i.path+'.toml')
    if(i.error&&!i.revision){add(info,'small',i.error);return}
    if(i.tracks){
      add(info,'div','ID · '+(i.id||'首次保存自动分配'))
      add(info,'div',i.length+' 帧 · '+i.count+' 片段 · 特效轨 '+i.tracks.effect.length+' / 音效轨 '+i.tracks.sound.length)
      if(i.tags.length)add(info,'div',i.tags.map(t=>'#'+t).join('  '))
      if(i.description)add(info,'div',i.description)
      const deps=add(info,'details','')
      add(deps,'summary','素材依赖 · '+i.dependencies.length)
      for(const path of i.dependencies)add(deps,'div',path)
    }
    if(issue(i))add(info,'small',issue(i))
  }
  function favorite(i){
    const id=key(i)
    prefs.star=prefs.star.includes(id)?prefs.star.filter(v=>v!==id):[...prefs.star,id]
    remember();render()
  }
  function dropTarget(el,dir){
    el.ondragover=e=>{e.preventDefault();el.classList.add('drop')}
    el.ondragleave=()=>el.classList.remove('drop')
    el.ondrop=safe(async e=>{
      e.preventDefault();el.classList.remove('drop')
      const i=items.find(v=>v.path===e.dataTransfer.getData('application/x-skill'))
      if(i?.tracks&&i.folder!==dir)await change(i,false,dir)
    })
  }
  function render(){
    if(!$("configPanel").hidden)syncFolder()
    if(tree.hidden)return
    const term=search.value.trim().toLowerCase(),mode=filter.value
    const rows=items.filter(i=>
      (!category.value||(category.value==='/'?!i.folder:inside(i.folder,category.value)))&&
      (!term||[i.name,i.path,i.id,i.description,...(i.tags??[])].join(' ').toLowerCase().includes(term))&&
      (!tags.value||i.tags?.includes(tags.value))&&
      (!mode||(mode==='error'?issue(i):prefs[mode].includes(key(i)))))
    $('total').textContent=rows.length+' 项'
    tree.replaceChildren()
    function row(i,depth){
      const b=add(tree,'button','',safe(e=>{
        if(e.detail>1)return
        select(i)
        return prefs.click==='open'?open(i):preview(i)
      }))
      b.dataset.path=i.path
      b.style.paddingLeft=6+depth*11+'px'
      b.className='preset-row'
      b.classList.toggle('selected',i.path===selected)
      b.classList.toggle('opened',i.path===opened?.path)
      b.title=[i.path,i.id,issue(i)].filter(Boolean).join('\n')
      b.draggable=!!i.tracks
      b.ondragstart=e=>e.dataTransfer.setData('application/x-skill',i.path)
      b.ondblclick=safe(()=>{if(prefs.click==='preview')return open(i)})
      b.oncontextmenu=e=>{select(i);context(e,i)}
      b.onkeydown=safe(async e=>{
        if(!['Space','Enter','F2'].includes(e.code))return
        e.preventDefault();e.stopPropagation()
        if(e.code==='Space')await preview(i)
        else if(e.code==='F2')await change(i)
        else await open(i)
      })
      const status=[issue(i)?'⚠':'',prefs.star.includes(key(i))?'★':'',opened?.path===i.path&&api.dirty()?'●':''].join('')
      add(b,'span',status+' '+i.name)
      add(b,'small',i.length?Number((i.length/60).toFixed(2))+'s':'异常')
    }
    const filtering=!!(term||mode||tags.value||category.value)
    function branch(dir,depth){
      const count=rows.filter(i=>inside(i.folder,dir)).length
      if(filtering&&!count&&dir!==category.value)return
      const closed=prefs.closed.includes(dir)
      const b=add(tree,'button','',()=>{
        directory=dir
        prefs.closed=closed?prefs.closed.filter(v=>v!==dir):[...new Set([...prefs.closed,dir])]
        remember();render()
      })
      b.style.paddingLeft=6+depth*11+'px'
      b.className='preset-folder'
      b.dataset.folder=dir
      b.title=dir||'未分类'
      if(directory===dir)b.classList.add('current-folder')
      add(b,'span',(closed?'▸ ':'▾ ')+(dir.split('/').at(-1)||'未分类'))
      add(b,'small',count)
      b.oncontextmenu=e=>folderMenu(e,dir)
      dropTarget(b,dir)
      if(closed)return
      if(dir)for(const child of folders.filter(d=>parent(d)===dir))branch(child,depth+1)
      for(const i of rows.filter(v=>v.folder===dir))row(i,depth+1)
    }
    if(mode==='recent')rows.sort((a,b)=>prefs.recent.indexOf(key(a))-prefs.recent.indexOf(key(b))).forEach(i=>row(i,0))
    else{
      for(const dir of folders.filter(d=>!parent(d)))branch(dir,0)
      branch('',0)
    }
    if(!rows.length)add(tree,'small',filtering?'没有匹配配置':'还没有配置，可保存当前时间轴')
    details(chosen())
  }
  function popup(e,entries){
    e.preventDefault()
    menu.replaceChildren()
    for(const [name,action] of entries)add(menu,'button',name,safe(()=>{menu.hidePopover();return action()}))
    menu.showPopover()
    menu.style.left=Math.max(0,Math.min(e.clientX,innerWidth-menu.offsetWidth))+'px'
    menu.style.top=Math.max(0,Math.min(e.clientY,innerHeight-menu.offsetHeight))+'px'
  }
  function context(e,i){
    const entries=[]
    if(i.tracks){
      entries.push(['打开配置',()=>open(i)],['快速预览',()=>preview(i)],['编辑属性 / 改名 / 移动',()=>change(i)],
        ['创建副本',()=>change(i,true)],[prefs.star.includes(key(i))?'取消收藏':'添加收藏',()=>favorite(i)])
      if(i.id)entries.push(['复制配置 ID',()=>navigator.clipboard.writeText(i.id)])
    }
    entries.push(['复制文件路径',()=>navigator.clipboard.writeText('config/skillEffects/'+i.path+'.toml')])
    if(i.revision)entries.push(['删除配置',async()=>{
      if(!confirm('确定删除 '+i.path+'.toml？此操作无法撤销。'))return
      await request({name:i.path},'DELETE',undefined,i.revision)
      if(opened?.path===i.path){opened=null;api.detach()}
      selected='';await reload()
    }])
    popup(e,entries)
  }
  function form(title,data,dir,submit,{folder=false,editable=false,exclude=''}={}){
    $('dialogTitle').textContent=title
    $('presetName').value=data.name
    const select=$('parentFolder')
    options(select,folders.filter(v=>!exclude||!inside(v,exclude)),'未分类（根目录）')
    select.value=dir
    $('presetId').value=folder?'':data.id||uid()
    $('presetId').readOnly=!editable
    $('presetTags').value=(data.tags??[]).join('，')
    $('presetDescription').value=data.description??''
    for(const id of ['presetId','presetTags','presetDescription'])$(id).parentElement.hidden=folder
    $('presetError').textContent=''
    $('presetForm').onsubmit=async e=>{
      e.preventDefault()
      const btn=$('confirmPreset')
      if(btn.disabled)return
      btn.disabled=true
      try{
        const name=$('presetName').value.trim()
        if(!name)throw Error('请填写名称')
        const next=folder?{name}:{...data,name,id:$('presetId').value.trim(),description:$('presetDescription').value.trim(),
          tags:parseTags($('presetTags').value)}
        await submit(next,select.value)
        dialog.close()
      }catch(err){$('presetError').textContent=err.message}
      finally{btn.disabled=false}
    }
    dialog.showModal()
    $('presetName').select()
  }
  function editFolder(dir,from=''){
    form(from?'重命名 / 移动分类':'新建分类',{name:from.split('/').at(-1)},dir,async(data,dest)=>{
      const folder=join(dest,data.name)
      await request({folder,from},'POST')
      if(from&&opened&&inside(opened.path,from)){
        opened.path=folder+opened.path.slice(from.length)
        opened.folder=parent(opened.path)
      }
      if(from&&inside(selected,from))selected=folder+selected.slice(from.length)
      if(from&&pendingFolder&&inside(pendingFolder,from))pendingFolder=folder+pendingFolder.slice(from.length)
      directory=folder
      category.value=''
      await reload()
    },{folder:true,exclude:from})
  }
  function folderMenu(e,dir){
    const entries=[['在此新建配置',()=>create(dir)],['新建子分类',()=>editFolder(dir)]]
    if(dir)entries.push(['重命名 / 移动分类',()=>editFolder(parent(dir),dir)],['删除空分类',async()=>{
      if(confirm('删除空分类 '+dir+'？')){
        await request({folder:dir},'DELETE')
        await reload()
      }
    }])
    popup(e,entries)
  }
  async function read(i){
    if(!i.tracks)throw Error(i.error||'配置异常')
    return decode(await request({name:i.path}))
  }
  // Only the last activation may replace the timeline or start playback.
  async function activate(i,previewOnly){
    const id=++requestId
    let doc
    try{doc=await read(i)}catch(error){
      if(id===requestId)throw error
      return
    }
    if(id!==requestId)return
    if(previewOnly){
      api.preview({...doc,clips:doc.clips.filter(c=>doc.tracks[c.type][c.track-1]),preset:i})
      return
    }
    if(!api.replace(doc))return
    opened={...i}
    selected=i.path
    directory=i.folder
    prefs.recent=[key(i),...prefs.recent.filter(v=>v!==key(i))].slice(0,20)
    remember();render()
  }
  const open=i=>activate(i,false)
  const preview=i=>activate(i,true)
  async function persist(data,dir,source,activate){
    const editing=session
    const path=join(dir,data.name)
    const raw=encode(data)
    await request(source?{name:path,from:source.path}:{name:path},'PUT',raw,source?.revision)
    await reload()
    const saved=items.find(i=>i.path===path)
    if(!saved||saved.id!==data.id)throw Error('请刷新配置库确认保存结果')
    if(activate&&editing===session){
      pendingFolder=null
      opened={...saved}
      directory=dir
      api.saved(data,raw)
    }
    selected=path
    if(source&&!source.id){
      for(const k of ['star','recent'])prefs[k]=prefs[k].map(id=>id===source.path?data.id:id)
    }
    prefs.closed=prefs.closed.filter(v=>!inside(dir,v))
    remember()
    render()
    api.notice('已保存 config/skillEffects/'+path+'.toml')
  }
  function create(dir){
    form('新建配置',api.empty(),dir,async(data,dest)=>{
      if(api.dirty()&&!confirm('新建将替换未保存的时间轴，确定继续？'))return
      await persist(data,dest,null,false)
      const created=chosen()
      api.replace(data,true)
      opened={...created}
      selected=created.path
      directory=dest
      render()
    },{editable:true})
  }
  async function change(item,copy=false,drop){
    const current=opened?.path===item.path
    const source=current?opened:item
    const data=current?api.doc():await read(item)
    const next={...data,id:copy?uid():data.id||uid()}
    if(copy)next.name+=' 副本'
    const submit=(v,dir)=>persist(v,dir,copy?null:source,current&&!copy)
    if(drop!==undefined)return submit(next,drop)
    form(copy?'创建副本':'编辑配置并保存',next,current?destination():item.folder,submit,{editable:copy||!data.id||!!item.error})
  }
  function save(as=false,edit=false){
    const data=api.doc()
    const source=as?null:opened
    const next={...data,id:as?uid():data.id||uid()}
    const dir=destination()
    const submit=(v,d)=>persist(v,d,source,true)
    if(as||edit){
      if(as)next.name+=' 副本'
      form(as?'另存为':'配置属性 · 确认后保存',next,dir,submit,{editable:as||!opened?.id||!!opened.error})
    }else return submit(next,dir)
  }
  $('dismissPreset').onclick=()=>dialog.close()
  $('newFolder').onclick=()=>editFolder(directory)
  $('newPreset').onclick=()=>create(directory)
  $('reloadPresets').onclick=safe(reload)
  $('save').onclick=safe(()=>save())
  $('saveAs').onclick=safe(()=>save(true))
  $('metadata').onclick=safe(()=>save(false,true))
  function reveal(){
    if(search.value||tags.value||filter.value||category.value)prefs.closed=[]
    render()
  }
  search.oninput=tags.onchange=filter.onchange=reveal
  category.onchange=()=>{directory=category.value==='/'?'':category.value;reveal()}
  async function openById(id){
    const item=items.find(entry=>entry.id===id)
    if(!item)throw Error('未找到特效配置 '+id)
    await open(item)
  }
  return {reload,openById,render,inspect,folderDirty:()=>pendingFolder!==null,detach(){requestId++;session++;pendingFolder=null;opened=null;selected='';directory='';render()}}
}
