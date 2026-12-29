import {edges, ratios, frameHint, label, presetSize, resizeFrame} from '../shared/playerFrame.ts'
import '../shared/playerFrame.css'
import {fit,world,screen,zoomAt,stage,orientation} from './camera.js'
import {bounded,transformAt,gizmoMarkup} from './stageTools.js'

export function createViewport(api) {
  const $=id=>document.getElementById(id)
  const box=$('viewport'),frame=$('gameFrame'),pins=$('effectPins'),gizmo=$('gizmo')
  let view=fit(box.clientWidth,box.clientHeight)
  let tool='move',drag,space=false,panned=false,lastMiddle,mouse,lastHandle,lastOverlay
  let size=stage, adjusting=false
  const past=[], future=[]
  const handles=document.createElement('div')
  handles.className='player-frame-tools'
  handles.style.setProperty('--unit','1')
  handles.title=frameHint
  for(const edge of edges){
    const handle=document.createElement('span')
    handle.dataset.frameEdge=edge
    handles.append(handle)
  }
  frame.append(handles)
  handles.hidden=true
  function setAdjusting(active){
    if(drag)return
    adjusting=active
    handles.hidden=$('frameOptions').hidden=!active
    box.toggleAttribute('data-resizing-frame',active)
    $('resizeFrame').setAttribute('aria-pressed',String(active))
    box.focus({preventScroll:true})
    show()
  }
  function record(before){
    if(before.width===size.width&&before.height===size.height)return
    past.push(before)
    future.length=0
    $('frameUndo').disabled=false
    $('frameRedo').disabled=true
  }
  function restore(from,to){
    if(!from.length||drag)return
    to.push(size)
    size=from.pop()
    reset()
  }
  function apply(next){
    const before=size
    size=next
    record(before)
    reset()
  }
  $('resizeFrame').onclick=()=>setAdjusting(!adjusting)
  $('frameUndo').onclick=()=>restore(past,future)
  $('frameRedo').onclick=()=>restore(future,past)
  for(const ratio of ratios)$('frameRatio').add(new Option(ratio,ratio))
  $('frameRatio').onchange=e=>{
    if(e.target.value)apply(presetSize(size,e.target.value))
    e.target.value=''
    box.focus()
  }
  handles.ondblclick=()=>apply(stage)
  const game=()=>$('stageMode').value==='game'
  const point=e=>{
    const r=box.getBoundingClientRect()
    return {x:e.clientX-r.left-box.clientLeft,y:e.clientY-r.top-box.clientTop}
  }
  const center=()=>({x:view.width/2,y:view.height/2})
  const at=(element,p)=>Object.assign(element.style,{left:p.x+'px',top:p.y+'px'})
  const target=()=>api.effects().find(entry=>entry.selected)
  const effect=()=>drag?.value??target()?.clip
  function readout(){
    const p=mouse&&world(view,mouse), c=effect()
    $('stageReadout').textContent=adjusting?frameHint:[
      p?'X '+Math.round(p.x)+'  Y '+Math.round(p.y):'滚轮缩放 · 中键平移',
      c?'原点 '+c.x+', '+c.y+'  ·  '+c.rotation+'°  ·  '+c.scale+'%':''
    ].filter(Boolean).join('   |   ')
  }
  function overlay(){
    const entries=api.effects(), selected=entries.find(entry=>entry.selected)
    const c=drag?.value??selected?.clip
    $('focusEffect').disabled=!selected
    box.toggleAttribute('data-game',game())
    box.toggleAttribute('data-pan',space||tool==='pan'||api.solo())
    const show=!adjusting&&$('stageNames').checked&&!game()&&!api.solo()
    const guide=$('effectGuide')
    guide.hidden=adjusting||!c||game()||api.solo()||!$('showGuide').checked
    if(!guide.hidden){
      const size=Math.min(4096,Math.max(1,Number($('guideSize').value)))*view.zoom*c.scale/100
      at(guide,screen(view,c))
      Object.assign(guide.style,{width:size+'px',height:size+'px',
        transform:'translate(-50%,-50%) rotate('+(-c.rotation*orientation(c))+'deg)'})
    }
    // Skip rebuilding labels and handles on playback ticks with the same visible clips.
    const signature=JSON.stringify([show,tool,view,entries.map(v=>[v.index,v.selected,v.name,v.clip.x,v.clip.y]),c?.x,c?.y,c?.rotation,c?.scale,c?.mirror])
    if(signature===lastOverlay)return
    lastOverlay=signature
    const used=[]
    pins.replaceChildren()
    if(show)for(const entry of entries) {
      const pin=document.createElement('button'),name=document.createElement('span')
      const p=screen(view,entry.selected?c:entry.clip)
      pin.className='pin'+(entry.selected?' active':'')
      pin.dataset.index=entry.index
      pin.title=name.textContent=entry.name
      pin.append(name)
      at(pin,p)
      let y=p.y-29
      while(used.some(q=>Math.abs(q.x-p.x)<144&&Math.abs(q.y-y)<20))y-=20
      used.push({x:p.x,y})
      name.style.setProperty('--offset',y-p.y+'px')
      pins.append(pin)
    }
    gizmo.hidden=!c||tool==='pan'||!show
    if(!gizmo.hidden){
      at(gizmo,screen(view,c))
      gizmo.innerHTML=gizmoMarkup(tool,c)
    }
    readout()
  }
  function show(){
    $('frameSize').textContent=label(size)
    $('frameUndo').disabled=!past.length
    $('frameRedo').disabled=!future.length
    const topLeft=screen(view,{x:-size.width/2,y:-size.height/2})
    at(frame,topLeft)
    const {x,y}=topLeft
    box.querySelector('canvas').style.clipPath=game()
      ? 'inset('+[y,view.width-x-size.width*view.zoom,view.height-y-size.height*view.zoom,x].map(n=>n+'px').join(' ')+')'
      : ''
    const dim=game()?1:$('stageMode').value==='dim'?1-Number($('stageLight').value)/100:0
    Object.assign(frame.style,{width:size.width*view.zoom+'px',height:size.height*view.zoom+'px',
      boxShadow:'0 0 0 100vmax rgba(8,11,17,'+dim+')'})
    frame.style.setProperty('--frame-color',$('stageColor').value)
    frame.style.setProperty('--line-width',adjusting?'2px':!game()&&$('showFrame').checked?Math.max(1,Math.min(6,+$('stageLine').value))+'px':'0px')
    frame.firstElementChild.hidden=!$('stageCenter').checked
    $('stageZoom').value=Math.round(view.zoom*10000)/100
    overlay()
    api.camera({...view,frame:size})
  }
  function resize(){
    const width=box.clientWidth,height=box.clientHeight
    if(!width||!height)return
    view=view.auto?fit(width,height,size):{...view,width,height}
    show()
  }
  const reset=()=>{view=fit(view.width,view.height,size);show()}
  function zoom(z,p=center()){view=zoomAt(view,z,p);show()}
  $('fitStage').onclick=reset
  $('actualStage').onclick=()=>zoom(1)
  $('focusEffect').onclick=()=>{
    const c=target()?.clip
    if(c){view={...view,x:c.x,y:c.y,auto:false};show()}
  }
  $('stageZoom').onchange=e=>zoom(e.target.value?Number(e.target.value)/100:view.zoom)
  $('stageZoom').onkeydown=e=>{if(e.key==='Enter')e.target.blur()}
  $('stageMode').onchange=show
  $('stageSettings').oninput=show
  $('stageSettings').ontoggle=e=>{
    if(e.newState!=='open')return
    const r=$('stagePrefs').getBoundingClientRect(),s=$('stageSettings')
    s.style.top=Math.max(0,Math.min(innerHeight-s.offsetHeight,r.bottom+4))+'px'
    s.style.left=Math.max(0,r.right-s.offsetWidth)+'px'
  }
  function choose(value){
    if(adjusting)setAdjusting(false)
    tool=value
    for(const b of $('stageTools').children){
      b.classList.toggle('active',b.dataset.tool===tool)
      b.setAttribute('aria-pressed',String(b.dataset.tool===tool))
    }
    overlay()
  }
  for(const b of $('stageTools').children)b.onclick=()=>choose(b.dataset.tool)
  box.addEventListener('wheel',e=>{
    e.preventDefault()
    if(!drag)zoom(view.zoom*2**(-Math.sign(e.deltaY)*Math.min(1,Math.abs(e.deltaY)*(e.deltaMode?16:1)/500)),mouse=point(e))
  },{passive:false})
  function commit(c,patch){
    if(Object.keys(patch).some(k=>patch[k]!==c[k]))api.commit(c,patch)
  }
  box.onpointerdown=e=>{
    if(drag||e.button>1)return
    e.preventDefault()
    box.focus({preventScroll:true})
    const start=point(e)
    if(e.button===1){
      const now=performance.now()
      if(lastMiddle&&now-lastMiddle.time<350&&Math.hypot(lastMiddle.x-start.x,lastMiddle.y-start.y)<6){
        lastMiddle=null;reset();return
      }
      lastMiddle={...start,time:now}
    }
    const edge=e.target.dataset.frameEdge
    if(adjusting&&edge&&!space&&e.button===0){
      drag={id:e.pointerId,edge,start,size,view,zoom:view.zoom}
      e.target.setPointerCapture(e.pointerId)
      return
    }
    const pan=adjusting||e.button===1||space||game()||tool==='pan'||api.solo()
    const pin=e.target.closest('.pin')
    const part=pan?null:e.target.dataset.part??(pin?'move':null)
    if(space)panned=true
    const previous=lastHandle
    lastHandle=null
    if(part){
      const entry=pin?api.effects().find(v=>v.index===Number(pin.dataset.index)):target()
      if(!entry)return
      api.select(entry.index)
      const c=entry.clip
      if(part==='rotate'||part==='scale'){
        const time=performance.now()
        if(previous?.clip===c&&previous.part===part&&time-previous.time<400&&Math.hypot(previous.x-start.x,previous.y-start.y)<5){
          commit(c,part==='rotate'?{rotation:0}:{scale:100})
          return
        }
        lastHandle={...start,time,part,clip:c}
      }
      drag={id:e.pointerId,part,start,clip:c,origin:screen(view,c)}
    }else{
      drag={id:e.pointerId,start,view,deselect:!pan}
      box.classList.add('dragging')
    }
    box.setPointerCapture(e.pointerId)
    overlay()
  }
  box.onpointermove=e=>{
    mouse=point(e)
    if(!drag||e.pointerId!==drag.id){readout();return}
    if(!drag.moved&&mouse.x===drag.start.x&&mouse.y===drag.start.y)return
    drag.moved=true
    if(drag.edge){
      size=resizeFrame(drag.size,drag.edge,(mouse.x-drag.start.x)/drag.zoom,(mouse.y-drag.start.y)/drag.zoom,true,e.shiftKey).size
      view={...view,auto:false}
      show()
    }else if(!drag.clip){
      view={...view,auto:false,x:drag.view.x+(drag.start.x-mouse.x)/view.zoom,y:drag.view.y+(drag.start.y-mouse.y)/view.zoom}
      show()
    }else{
      if(Math.hypot(mouse.x-drag.start.x,mouse.y-drag.start.y)>4)lastHandle=null
      drag.patch=transformAt(drag.clip,drag.part,drag.origin,drag.start,mouse,view.zoom,e.shiftKey)
      drag.value={...drag.clip,...drag.patch}
      api.preview(drag.clip,drag.value)
      overlay()
    }
  }
  function finish(cancel){
    if(!drag)return
    const d=drag
    drag=null
    box.classList.remove('dragging')
    if(box.hasPointerCapture(d.id))box.releasePointerCapture(d.id)
    if(d.edge){
      if(cancel){size=d.size;view=d.view;show()}
      else record(d.size)
      return
    }
    if(!cancel&&d.deselect&&!d.moved)api.select(-1)
    if(d.value){
      api.preview(d.clip,null)
      if(!cancel)commit(d.clip,d.patch)
    }
    overlay()
  }
  box.onpointerup=e=>{
    if(e.pointerId!==drag?.id)return
    box.onpointermove(e)
    finish(false)
  }
  box.onpointercancel=box.onlostpointercapture=e=>{if(e.pointerId===drag?.id)finish(true)}
  box.onpointerleave=()=>{mouse=null;readout()}
  function key(e){
    if(drag){
      if(e.code==='Escape')finish(true)
      return true
    }
    if(adjusting&&(e.ctrlKey||e.metaKey)&&['KeyZ','KeyY'].includes(e.code)){
      $(e.shiftKey||e.code==='KeyY'?'frameRedo':'frameUndo').click()
      return true
    }
    if(e.ctrlKey||e.metaKey||e.altKey)return false
    if(e.code==='KeyV'&&!e.shiftKey){
      if(!e.repeat)setAdjusting(!adjusting)
      return true
    }
    if(adjusting&&e.code==='Escape'){setAdjusting(false);return true}
    if(adjusting&&e.code.startsWith('Arrow'))return true
    const tools={KeyQ:'pan',KeyW:'move',KeyE:'rotate',KeyR:'scale'}
    if(e.code==='Escape'&&!api.solo()&&!document.querySelector(':popover-open')){
      api.select(-1)
    }else if(e.code==='Space'){
      if(!space){space=true;panned=false;overlay()}
    }else if(tools[e.code]){
      box.focus({preventScroll:true})
      choose(tools[e.code])
    }
    else if(e.code==='KeyF')e.shiftKey?reset():$('focusEffect').click()
    else if(e.code==='Digit1')zoom(1)
    else if(document.activeElement===box&&tool==='move'&&!game()&&!api.solo()&&target()&&e.code.startsWith('Arrow')){
      const k=['ArrowLeft','ArrowRight'].includes(e.code)?'x':'y'
      const c=target().clip
      const step=(['ArrowRight','ArrowDown'].includes(e.code)?1:-1)*(e.shiftKey?10:1)
      commit(c,{[k]:bounded(k,c[k]+step)})
    }else return false
    return true
  }
  window.addEventListener('keyup',e=>{
    if(e.code!=='Space'||!space)return
    space=false;overlay()
    if(!panned)$('play').click()
  })
  window.addEventListener('blur',()=>{space=false;finish(true);overlay()})
  choose(tool)
  // Resize the WebGL buffer on the next frame, once the workbench has finished layout.
  // Otherwise a paused preview can lose its last draw during the compositor resize.
  let resizeRequest
  new ResizeObserver(()=>{
    cancelAnimationFrame(resizeRequest)
    resizeRequest=requestAnimationFrame(resize)
  }).observe(box)
  resize()
  return {key,overlay}
}
