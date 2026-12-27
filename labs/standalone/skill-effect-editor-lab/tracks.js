import {MAX,clamp,end,timecode,nextGap} from './timeline.js'

const $=id=>document.getElementById(id)
const px=n=>n+'px'
function node(parent,cls,text=''){
  const div=document.createElement('div')
  div.className=cls
  div.textContent=text
  parent.append(div)
  return div
}
function wave(container,c,buffer){
  if(!container.isConnected)return
  const canvas=document.createElement('canvas')
  const source=buffer.getChannelData(0)
  const samples=buffer.sampleRate*c.pitch/6000
  const offset=Math.floor((c.offset||0)*samples)
  const duration=Math.min(c.duration,(source.length-offset)/samples)
  if(duration<=0)return
  canvas.width=clamp(Math.ceil(duration*5),40,3000)
  canvas.height=26
  canvas.style.width=duration/c.duration*100+'%'
  container.prepend(canvas)
  const ctx=canvas.getContext('2d')
  ctx.fillStyle='#c4dbd1'
  const step=samples*duration/canvas.width
  for(let i=0;i<canvas.width;i++){
    let peak=0
    for(let j=Math.floor(i*step);j<(i+1)*step && offset+j<source.length;j+=Math.max(1,Math.floor(step/200))){
      peak=Math.max(peak,Math.abs(source[offset+j]))
    }
    const h=Math.max(1,Math.round(peak*13*c.volume/100))
    ctx.fillRect(i,13-h,1,h*2)
  }
}

export function createTracks(api){
  const box=$('tracks')
  let side=parseFloat(getComputedStyle(box).getPropertyValue('--side'))
  const elements=new Map()
  const sheet=node(box,'sheet')
  let scale=1, autoFit=true, ruler, needle, drag=null, scrollRAF, lastWidth=0
  const width=()=>Math.max(1,box.clientWidth-side-24)
  const format=n=>$('unit').value==='frames'?String(n):timecode(n)
  function size(length){
    sheet.style.width=px(side+Math.ceil(length*scale)+24)
    sheet.style.setProperty('--end',px(length*scale))
  }
  function ticks(){
    if(!ruler)return
    const steps=[1,2,5,10,15,30,60,120,300,600,900,1800,3600,7200,18000,36000,72000,108000]
    const step=steps.find(n=>n*scale>=($('unit').value==='frames'?62:86))||MAX
    const minor=step%5===0?step/5:step%2===0?step/2:step
    sheet.style.setProperty('--major',px(step*scale))
    sheet.style.setProperty('--minor',px(minor*scale))
    const first=Math.floor(box.scrollLeft/(step*scale))*step
    const last=Math.min(api.length,(box.scrollLeft+box.clientWidth)/scale)
    ruler.replaceChildren()
    for(let frame=first;frame<=last;frame+=step){
      const label=node(ruler,'tick',format(frame))
      label.style.left=px(frame*scale)
    }
  }
  box.addEventListener('scroll',ticks)
  function moveHead(follow=false){
    if(!needle)return
    const x=api.position*scale
    needle.style.left=px(side+x)
    if(follow && (x<box.scrollLeft || x>box.scrollLeft+width())){
      box.scrollLeft=Math.max(0,x-width()*.22)
    }
  }
  function layout(element,c){
    element.style.left=px(c.frame*scale)
    element.style.width=px(Math.max(3,c.duration*scale))
    element.title=element.dataset.name+' · '+format(c.frame)+' → '+format(end(c))+' · '+c.duration+' F'
    element.classList.toggle('tiny',c.duration*scale<26)
  }
  function zoom(value,anchor){
    if(drag)return
    const center=anchor??clamp(api.position*scale-box.scrollLeft,0,width())
    const frame=(box.scrollLeft+center)/scale
    autoFit=false
    scale=clamp(value,Math.min(width()/api.length,1/64),64)
    render()
    box.scrollLeft=frame*scale-center
    ticks()
  }
  $('plus').onclick=()=>zoom(scale*1.5)
  $('minus').onclick=()=>zoom(scale/1.5)
  $('fit').onclick=()=>{autoFit=true;render();box.scrollLeft=0}
  $('zoom').oninput=e=>zoom(2**Number(e.target.value))
  box.onwheel=e=>{
    if(e.ctrlKey||e.metaKey){
      e.preventDefault()
      zoom(scale*2**clamp(-e.deltaY/400,-1,1),Math.max(0,e.clientX-box.getBoundingClientRect().left-side))
    }else if(e.shiftKey){
      e.preventDefault()
      box.scrollLeft+=e.deltaY||e.deltaX
    }
  }
  let resizeFrame
  new ResizeObserver(()=>{
    cancelAnimationFrame(resizeFrame)
    resizeFrame=requestAnimationFrame(resize)
  }).observe(box)
  function resize(){
    if(!box.clientWidth){lastWidth=0;return}
    if(drag || !ruler)return
    const nextSide=parseFloat(getComputedStyle(box).getPropertyValue('--side'))
    if(lastWidth===box.clientWidth && side===nextSide)return
    lastWidth=box.clientWidth
    side=nextSide
    updateScale()
    size(api.length)
    if(autoFit)for(const [clip,element] of elements)layout(element,clip)
    ticks()
    moveHead()
  }
  function snap(n,skip,alt){
    if(!$('snap').checked||alt)return n
    let best=n, distance=7/scale
    const points=[0,api.position]
    for(const c of api.doc.clips)if(c!==skip)points.push(c.frame,end(c))
    for(const point of points){
      if(Math.abs(point-n)<distance){distance=Math.abs(point-n);best=point}
    }
    return best
  }
  function laneAt(y,type){
    return [...sheet.querySelectorAll('.lane[data-type="'+type+'"]')].find(lane=>{
      const rect=lane.getBoundingClientRect()
      return y>=rect.top && y<rect.bottom
    })
  }
  function bindAsset(button,asset,preview){
    button.onclick=e=>{if(!e.detail)preview()}
    button.onpointerdown=e=>{
      if(e.button!==0 || drag)return
      button.setPointerCapture(e.pointerId)
      let marker,target,frame,ghost
      function move(ev){
        if(!ghost && Math.hypot(ev.clientX-e.clientX,ev.clientY-e.clientY)<5)return
        if(!ghost)ghost=node(document.body,'dragAsset',asset.name)
        ghost.style.left=px(ev.clientX+12)
        ghost.style.top=px(ev.clientY-30)
        marker?.remove()
        target?.classList.remove('drop')
        const rect=box.getBoundingClientRect()
        target=null
        if(ev.clientX<rect.left+side || ev.clientX>rect.right ||
           ev.clientY<rect.top+31 || ev.clientY>=rect.bottom)return
        if(ev.clientX>rect.right-25)box.scrollLeft+=14
        if(ev.clientX<rect.left+side+18)box.scrollLeft-=14
        if(ev.clientY>rect.bottom-18)box.scrollTop+=10
        if(ev.clientY<rect.top+45)box.scrollTop-=10
        target=laneAt(ev.clientY,asset.type)
        if(!target){ghost.textContent='请放到'+(asset.type==='effect'?'特效':'音效')+'轨';return}
        const x=ev.clientX-target.getBoundingClientRect().left
        const at=clamp(snap(Math.round(x/scale),null,ev.altKey),0,MAX-1)
        frame=nextGap(api.doc,{duration:1,type:asset.type},+target.dataset.track,at)
        target.classList.add('drop')
        marker=node(target,'dropMarker')
        marker.style.left=px(frame*scale)
        ghost.textContent=asset.name+' · '+format(frame)
      }
      function finish(ev){
        window.removeEventListener('pointerup',finish,true)
        window.removeEventListener('blur',finish)
        button.onpointermove=button.onlostpointercapture=button.onpointercancel=null
        marker?.remove()
        ghost?.remove()
        target?.classList.remove('drop')
        if(ev.type!=='pointerup')return
        if(!ghost)preview()
        else if(target)api.add(asset,frame,+target.dataset.track)
      }
      button.onpointermove=move
      window.addEventListener('pointerup',finish,true)
      window.addEventListener('blur',finish)
      button.onpointercancel=button.onlostpointercapture=finish
    }
  }
  function startDrag(e,clip,c,index){
    if(e.button!==0||drag)return
    e.preventDefault()
    e.stopPropagation()
    api.select(index)
    sheet.querySelector('.clip.selected')?.classList.remove('selected')
    clip.classList.add('selected')
    const edge=e.target.dataset.edge
    const start=e.clientX, left=box.scrollLeft, old={...c}, length=api.doc.length
    let changed=false
    drag=clip
    clip.setPointerCapture(e.pointerId)
    function update(ev){
      const delta=Math.round((ev.clientX-start+box.scrollLeft-left)/scale)
      const rect=box.getBoundingClientRect()
      const target=!edge && laneAt(clamp(ev.clientY,rect.top+34,rect.bottom-12),c.type)
      const track=target?+target.dataset.track:old.track
      if(!changed && !delta && track===old.track)return
      if(!changed){api.mark();changed=true;autoFit=false}
      let f=old.frame+delta
      if(edge==='right'){
        const to=snap(end(old)+delta,c,ev.altKey)
        const limit=Math.min(MAX,...api.doc.clips.filter(b=>b.type===c.type && b.track===c.track && b.frame>c.frame).map(b=>b.frame))
        c.duration=clamp(to-c.frame,1,limit-c.frame)
      }else if(edge==='left'){
        const limit=Math.max(0,...api.doc.clips.filter(b=>b.type===c.type && b.track===c.track && b.frame<old.frame).map(end))
        c.frame=clamp(snap(f,c,ev.altKey),Math.max(limit,old.frame-old.offset),end(old)-1)
        c.offset=old.offset+c.frame-old.frame
        c.duration=end(old)-c.frame
      }else{
        const a=snap(f,c,ev.altKey), b=snap(f+old.duration,c,ev.altKey)-old.duration
        const at=nextGap(api.doc,c,track,clamp(a!==f?a:b,0,MAX-c.duration))
        if(at+c.duration<=MAX){
          c.frame=at
          c.track=track
          const dy=target?target.getBoundingClientRect().top-clip.parentElement.getBoundingClientRect().top:0
          clip.style.transform='translateY('+dy+'px)'
          clip.style.zIndex=3
        }
      }
      api.doc.length=Math.max(length,end(c))
      size(api.doc.length)
      layout(clip,c)
      api.dragInfo(c)
      ticks()
    }
    function move(ev){
      cancelAnimationFrame(scrollRAF)
      update(ev)
      if(!changed)return
      const rect=box.getBoundingClientRect()
      const speed=ev.clientX>rect.right-25?14:ev.clientX<rect.left+side+16?-14:0
      const vertical=edge?0:ev.clientY>rect.bottom-16?7:ev.clientY<rect.top+45?-7:0
      if(speed || vertical){
        scrollRAF=requestAnimationFrame(()=>{
          if(!drag)return
          if(speed>0)size(Math.min(MAX,Math.max(api.doc.length,Math.ceil((box.scrollLeft+width()+60)/scale))))
          box.scrollLeft+=speed
          box.scrollTop+=vertical
          move(ev)
        })
      }
    }
    clip.onpointermove=move
    function finish(){
      window.removeEventListener('pointerup',finish,true)
      window.removeEventListener('blur',finish)
      clip.onpointermove=clip.onpointerup=clip.onpointercancel=clip.onlostpointercapture=null
      cancelAnimationFrame(scrollRAF)
      drag=null
      api.done(c,changed)
    }
    window.addEventListener('pointerup',finish,true)
    window.addEventListener('blur',finish)
    clip.onpointercancel=clip.onlostpointercapture=finish
  }
  function updateScale(){
    if(autoFit && box.clientWidth)scale=Math.min(64,width()/api.length)
    $('zoom').min=Math.log2(Math.min(width()/api.length,1/64))
    $('zoom').value=Math.log2(scale)
    $('zoom').title=Math.round(60*scale*100)/100+' px / 秒'
    $('fit').classList.toggle('active',autoFit)
  }
  box.addEventListener('labelresize',resize)
  function render(){
    if(drag)return
    const {doc,selected}=api
    $('clipCount').textContent=doc.clips.length+' 片段'
    const top=box.scrollTop, left=box.scrollLeft
    lastWidth=box.clientWidth
    updateScale()
    elements.clear()
    sheet.replaceChildren()
    size(api.length)
    const row=node(sheet,'row ruler')
    node(row,'trackLabel',$('unit').value==='frames'?'帧 · 60 FPS':'分:秒:帧')
    ruler=node(row,'lane')
    for(const type of ['effect','sound']){
      const title=type==='effect'?'特效':'音效'
      const lanes=doc.tracks[type].map((enabled,index)=>{
        const row=node(sheet,'row'+(!enabled?' muted':''))
        const label=node(row,'trackLabel',title+' '+(index+1))
        const mute=document.createElement('button')
        mute.title=enabled?'禁用整轨':'启用整轨'
        mute.textContent=enabled?'开':'关'
        mute.onclick=()=>api.toggle(type,index)
        label.append(mute)
        const lane=node(row,'lane')
        lane.dataset.type=type
        lane.dataset.track=index+1
        if(!doc.clips.some(c=>c.type===type && c.track===index+1)){
          node(lane,'emptyText','拖入'+title+'片段')
          if(doc.tracks[type].length>1){
            const remove=document.createElement('button')
            remove.textContent='−'
            remove.title='删除空轨道'
            remove.onclick=()=>api.lane(type,index)
            label.append(remove)
          }
        }
        return lane
      })
      doc.clips.forEach((c,i)=>{
        if(c.type!==type)return
        const lane=lanes[c.track-1]
        const asset=api.asset(c.path)
        const clip=node(lane,'clip '+type+(i===selected?' selected':''))
        clip.dataset.name=asset?.name||c.path
        node(clip,'clipName',clip.dataset.name+'   ·   '+format(c.duration)+(type==='effect'&&c.speed!==100?' · '+c.speed/100+'×':''))
        const right=document.createElement('i'),left=document.createElement('i')
        right.dataset.edge='right'
        left.dataset.edge='left'
        clip.append(right,left)
        elements.set(c,clip)
        layout(clip,c)
        clip.onpointerdown=e=>startDrag(e,clip,c,i)
        if(type==='sound' && asset)api.load(asset).then(b=>wave(clip,c,b)).catch(()=>{})
      })

    }
    needle=node(sheet,'playhead')
    needle.id='needle'
    box.scrollTop=top
    box.scrollLeft=autoFit?0:left
    ticks()
    moveHead()
    if(box.clientWidth && autoFit && Math.abs(width()-api.length*scale)>1 && scale<64){
      lastWidth=0
      cancelAnimationFrame(resizeFrame)
      resizeFrame=requestAnimationFrame(resize)
    }
  }
  box.onpointerdown=e=>{
    if(e.button!==0||!e.target.closest('.lane')||drag)return
    e.preventDefault()
    if(e.target.closest('.lane[data-track]')){
      api.select(-1)
      sheet.querySelector('.clip.selected')?.classList.remove('selected')
    }
    box.setPointerCapture(e.pointerId)
    function scrub(ev){
      const x=ev.clientX-box.getBoundingClientRect().left-side+box.scrollLeft
      api.scrub(clamp(Math.round(x/scale),0,api.length-1))
    }
    box.onpointermove=scrub
    box.onpointerup=box.onpointercancel=box.onlostpointercapture=()=>{box.onpointermove=null}
    scrub(e)
  }
  $('newEffect').onclick=()=>api.lane('effect')
  $('newSound').onclick=()=>api.lane('sound')
  return {bindAsset,render,moveHead,fit:()=>$('fit').click(),format}
}
