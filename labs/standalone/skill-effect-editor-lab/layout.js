const storageKey='skill-effect-editor.layout.v1'
const names={
  library:'素材库宽度',inspector:'属性栏宽度',timeline:'时间轴高度',
  labels:'轨道名称宽度',scriptWidth:'脚本窗口宽度',scriptHeight:'脚本窗口高度'
}
const clamp=(x,min,max)=>Math.round(Math.max(Math.min(min,max),Math.min(x,max)))

// Keep preferred sizes intact when a smaller window temporarily constrains a pane.
export function measureLayout(prefs,w,h,vw,vh,maximized=false){
  const stacked=vw<=760
  const ranges={}
  function size(key,base,initial,min,max){
    const {value,unit}=prefs[key]??{}
    ranges[key]={base,min:Math.min(min,max),max}
    return clamp(Number.isFinite(value)?value*(unit==='%'?base/100:1):initial,min,max)
  }
  const budget=Math.max(0,w-360)
  const compact=vw<=950
  const defaultWidth=(small,min,max)=>compact?small:vw<=1150?205:clamp(w*.18,min,max)
  let library=size('library',w,defaultWidth(182,235,310),178,budget)
  let inspector=size('inspector',w,defaultWidth(185,228,290),182,budget)
  const showLeft=!maximized&&!prefs.hideLeft
  const showRight=!maximized&&!prefs.hideRight
  if(showLeft && showRight && !stacked){
    if(library+inspector>budget){
      library=clamp(library*budget/(library+inspector),178,budget-182)
      inspector=budget-library
    }
    ranges.library.max=budget-inspector
    ranges.inspector.max=budget-library
  }
  const left=showLeft&&!stacked?library:0
  const right=showRight&&!stacked?inspector:0
  const timeline=size('timeline',stacked?vh:h,stacked?300:clamp(vh*.29,195,400),160,stacked?Math.max(200,vh):Math.max(130,h-275))
  const labels=size('labels',w-left,92,80,Math.max(80,w-left-220))
  const scriptWidth=size('scriptWidth',vw,Math.min(820,vw*.9),330,vw-40)
  const scriptHeight=size('scriptHeight',vh,vh*.72,230,vh-40)
  return {ranges,left,right,showLeft,showRight,stacked,
    sizes:{library,inspector,timeline,labels,scriptWidth,scriptHeight}}
}

export function setupLayout(){
  const $=id=>document.getElementById(id)
  const main=document.querySelector('main')
  const dialog=$('scriptDialog')
  const panel=$('layoutPanel')
  const fields={}
  let prefs={}, maximized=false, state, drag, frame
  try{
    const saved=JSON.parse(localStorage.getItem(storageKey))
    if(saved && typeof saved==='object' && !Array.isArray(saved))prefs=saved
  }catch{}
  const save=()=>{try{localStorage.setItem(storageKey,JSON.stringify(prefs))}catch{}}
  const tip=document.createElement('output')
  tip.id='splitSize'
  const px=n=>n+'px'
  function write(key,value,unit=prefs[key]?.unit){
    const {base,min,max}=state.ranges[key]
    const pixels=Math.max(min,Math.min(value,max))
    prefs[key]=unit==='%'?{unit,value:pixels*100/base}:{unit:'px',value:pixels}
  }
  function draw(){
    frame=0
    if(drag?.moved)write(drag.key,drag.start+drag.delta)
    const before=state
    state=measureLayout(prefs,main.clientWidth,main.clientHeight,innerWidth,innerHeight,maximized)
    const {sizes,left,right,showLeft,showRight,stacked,ranges}=state
    main.querySelector('aside').hidden=!showLeft
    main.querySelector('article').hidden=!showRight
    main.querySelector('footer').hidden=maximized
    main.classList.toggle('maximized',maximized)
    for(const [id,on] of [['toggleLibrary',showLeft],['toggleInspector',showRight],['maximizeStage',maximized]]){
      $(id).setAttribute('aria-pressed',String(on))
    }
    $('maximizeStage').textContent=maximized?'还原预览':'最大化预览'
    for(const [key,value] of Object.entries({left,right,'timeline-height':maximized?0:sizes.timeline,side:sizes.labels})){
      main.style.setProperty('--'+key,px(value))
    }
    for(const key of ['scriptWidth','scriptHeight'])dialog.style.setProperty('--'+key,px(sizes[key]))
    for(const [key,{input,unit,grip}] of Object.entries(fields)){
      const {min,max,base}=ranges[key]
      const lateral=key==='library'||key==='inspector'
      grip.hidden=lateral && (stacked || !(key==='library'?showLeft:showRight))
      grip.setAttribute('aria-valuenow',sizes[key])
      grip.setAttribute('aria-valuemin',min)
      grip.setAttribute('aria-valuemax',max)
      input.disabled=unit.disabled=lateral && stacked
      if(document.activeElement!==input){
        unit.value=prefs[key]?.unit==='%'?'%':'px'
        const requested=prefs[key]?.value
        const percentage=Number.isFinite(requested) && Math.round(requested*base/100)===sizes[key]
          ? requested : sizes[key]*100/base
        input.value=unit.value==='%'?+percentage.toFixed(2):sizes[key]
      }
    }
    if(before?.sizes.labels!==sizes.labels)$('tracks').dispatchEvent(new Event('labelresize'))
    if(drag){
      tip.textContent=sizes[drag.key]+' px'
      tip.style.left=px(Math.min(innerWidth-84,drag.x+14))
      tip.style.top=px(Math.max(4,drag.y-34))
    }
  }
  function schedule(){if(!frame)frame=requestAnimationFrame(draw)}
  function commit(){
    cancelAnimationFrame(frame)
    draw()
    save()
  }
  for(const grip of document.querySelectorAll('[data-split]')){
    const key=grip.dataset.split
    const horizontal=key==='timeline'||key==='scriptHeight'
    const factor=()=>key.startsWith('script')?2:key==='inspector'||(key==='timeline'&&!state.stacked)?-1:1
    const axis=horizontal?'clientY':'clientX'
    grip.role='separator'
    grip.tabIndex=0
    grip.setAttribute('aria-label',names[key])
    grip.setAttribute('aria-orientation',horizontal?'horizontal':'vertical')
    grip.title='拖动调整'+names[key]+'，双击恢复默认'
    const row=document.createElement('div')
    const input=document.createElement('input')
    const unit=document.createElement('select')
    input.type='number'
    input.step='any'
    input.setAttribute('aria-label',names[key])
    unit.setAttribute('aria-label',names[key]+'单位')
    unit.add(new Option('px','px'))
    unit.add(new Option('%','%'))
    row.append(names[key],input,unit)
    $('layoutFields').append(row)
    fields[key]={input,unit,grip}
    input.onkeydown=e=>{if(e.key==='Enter')input.blur()}
    input.onchange=()=>{
      if(Number.isFinite(input.valueAsNumber)){
        write(key,input.valueAsNumber*(unit.value==='%'?state.ranges[key].base/100:1),unit.value)
      }
      input.blur()
      commit()
    }
    unit.onchange=()=>{write(key,state.sizes[key],unit.value);commit()}
    grip.ondblclick=()=>{delete prefs[key];commit()}
    grip.onkeydown=e=>{
      const keys=horizontal?['ArrowUp','ArrowDown']:['ArrowLeft','ArrowRight']
      if(!keys.includes(e.key))return
      e.stopPropagation()
      e.preventDefault()
      write(key,state.sizes[key]+(e.shiftKey?10:1)*Math.sign(factor())*(e.key===keys[0]?-1:1))
      commit()
    }
    grip.onpointerdown=e=>{
      if(e.button!==0||drag)return
      e.preventDefault()
      grip.setPointerCapture(e.pointerId)
      grip.classList.add('resizing')
      drag={key,start:state.sizes[key],delta:0,x:e.clientX,y:e.clientY}
      const host=grip.closest('dialog')||document.body
      host.append(tip)
      schedule()
      const controller=new AbortController()
      const options={capture:true,signal:controller.signal}
      function move(ev){
        if(ev.pointerId!==e.pointerId)return
        drag.x=ev.clientX
        drag.y=ev.clientY
        drag.moved=true
        drag.delta=(ev[axis]-e[axis])*factor()
        schedule()
      }
      function finish(ev){
        if(ev.type!=='blur' && ev.pointerId!==e.pointerId)return
        if(ev.type==='pointerup' && (drag.moved || ev[axis]!==e[axis]))move(ev)
        controller.abort()
        if(grip.hasPointerCapture(e.pointerId))grip.releasePointerCapture(e.pointerId)
        try{commit()}finally{
          drag=null
          tip.remove()
          grip.classList.remove('resizing')
        }
      }
      // A native host may deliver pointerup to the canvas after it changes size.
      window.addEventListener('pointermove',move,options)
      window.addEventListener('pointerup',finish,options)
      window.addEventListener('pointercancel',finish,options)
      window.addEventListener('blur',finish,options)
      grip.addEventListener('lostpointercapture',finish,options)
    }
  }
  for(const [id,key] of [['toggleLibrary','hideLeft'],['toggleInspector','hideRight']]){
    $(id).onclick=()=>{
      prefs[key]=maximized?false:!prefs[key]
      maximized=false
      commit()
    }
  }
  $('maximizeStage').onclick=()=>{maximized=!maximized;commit()}
  $('resetLayout').onclick=()=>{prefs={};maximized=false;panel.hidePopover();commit()}
  document.addEventListener('keydown',e=>{
    if(e.key==='Escape' && maximized && !document.getElementById("viewport")?.hasAttribute("data-resizing-frame") && !document.querySelector('dialog[open],:popover-open')){
      e.preventDefault()
      e.stopPropagation()
      maximized=false
      commit()
    }
  },true)
  window.addEventListener('resize',schedule)
  new ResizeObserver(schedule).observe(main)
  draw()
}
