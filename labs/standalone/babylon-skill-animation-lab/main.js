import {createStage} from './stage.js'
const $ = selector => document.querySelector(selector)
const canvas = document.querySelector('canvas')
const status = $('output')
const root = new URL('/mz-local/', location.href)
const groups = [['全部动画',120],['普通攻击',20],['特殊攻击',40],['恢复与复活',50],['强化与异常',65],
  ['火',70],['冰',75],['雷',80],['水',85],['土',90],['风',95],['光',100],['暗',105],['无属性',110],['射击与光束',120]]
const pad = n => String(n).padStart(3,'0')

async function start() {
  const data = await Promise.all(['Animations','Skills'].map(async name => {
    const response = await fetch(new URL('data/'+name+'.json', root))
    if (!response.ok) throw Error('请先运行 node codex-tools/importMzAnimations.mjs')
    return response.text()
  }))
  const [animations, skills] = data.map(raw=>JSON.parse(raw).filter(Boolean))
  const stage = await createStage(canvas,root.href)
  const {player} = stage
  function showLayers() {
    stage.visible($('#scene').checked,$('#target').checked)
  }
  $('#scene').onchange = $('#target').onchange = showLayers
  showLayers()
  canvas.onclick = e => stage.move(Math.round(e.offsetX*816/canvas.clientWidth),Math.round(e.offsetY*624/canvas.clientHeight))
  canvas.ondblclick = () => stage.move(408,312)
  let selected, filtered, raf, startTime
  function stop() {
    cancelAnimationFrame(raf)
    player.stop()
    stage.render()
    status.textContent = '已停止'
  }
  function report(error) {
    stop()
    status.textContent = error.message
    console.error(error)
  }
  function advance(now) {
    try {
      const due = Math.floor((now-startTime)*60/1000)
      while (player.handle && player.frame <= due) player.tick()
      stage.render()
      if (!player.handle) {
        status.textContent = '播放完成'
        if ($('#loop').checked) play()
        return
      }
      status.textContent = '播放中　'+player.frame+' F'
      raf = requestAnimationFrame(advance)
    } catch (error) { report(error) }
  }
  async function play() {
    stop()
    status.textContent = '准备播放…'
    const pending = player.play(selected,$('#mirror').checked)
    const ticket = player.request
    try {
      await pending
      if (player.request !== ticket) return
      startTime = performance.now()
      advance(startTime)
    } catch (error) {
      if (player.request === ticket) report(error)
    }
  }
  const names = a => skills.filter(s=>s.animationId===a.id).map(s=>s.name).join(' / ')
  function select(a, autoplay=true) {
    selected = a
    $('h2').textContent = '#'+pad(a.id)+'　'+a.name
    const {x,y,z} = a.rotation
    $('#info').style.whiteSpace = 'pre-line'
    $('#info').textContent = [a.effectName+'.efkefc',['单体','全体中心','屏幕中心'][a.displayType],
      '缩放 '+a.scale+'%　速度 '+a.speed+'%', '旋转 '+[x,y,z].join('° / ')+'°',
      '偏移 '+a.offsetX+' / '+a.offsetY, '关联技能　'+(names(a)||'—')].join('\n')
    $('#cues').replaceChildren(...a.soundTimings.map(({frame,se})=>{
      const button = document.createElement('button')
      button.innerHTML = '<span>F'+pad(frame)+'</span><b></b><small>'+[se.volume,se.pitch,se.pan].join(' · ')+'</small>'
      button.querySelector('b').textContent = se.name
      button.onclick = () => {
        stop()
        player.audition(se).catch(report)
        status.textContent = '试听 '+se.name
      }
      return button
    }))
    $('#flashes').replaceChildren(...a.flashTimings.map(({frame,color,duration})=>{
      const row = document.createElement('div')
      row.textContent = 'F'+pad(frame)+'　持续 '+duration+' 帧'
      row.style.borderLeft = '8px solid rgb('+color.slice(0,3).join(',')+')'
      row.style.paddingLeft = '10px'
      return row
    }))
    if (!a.flashTimings.length) $('#flashes').textContent = '无'
    for (const b of $('nav').children) b.classList.toggle('active',b.value===String(a.id))
    $('nav .active')?.scrollIntoView({block:'nearest'})
    if (autoplay) play()
  }
  groups.forEach(([name],i)=>$('#group').add(new Option(name,i)))
  function filter() {
    const index = Number($('#group').value)
    const q = $('#query').value.trim().toLowerCase()
    filtered = animations.filter(a => (!index || (a.id>(index===1?0:groups[index-1][1]) && a.id<=groups[index][1])) &&
      [pad(a.id),a.name,a.effectName,names(a),...a.soundTimings.map(t=>t.se.name)].join(' ').toLowerCase().includes(q))
    $('#count').textContent = filtered.length+' / '+animations.length
    $('nav').replaceChildren(...filtered.map(a=>{
      const b = document.createElement('button')
      b.value = a.id
      b.innerHTML = '<span>'+pad(a.id)+'</span>'
      b.append(a.name)
      b.classList.toggle('active',a===selected)
      b.onclick = () => select(a)
      return b
    }))
    if (!filtered.length) $('nav').textContent = '没有匹配的动画'
  }
  $('#query').oninput = $('#group').onchange = filter
  $('#play').onclick = play
  $('#stop').onclick = stop
  $('#mirror').onchange = play
  document.addEventListener('keydown',e=>{
    if (e.target.matches('input,select') || e.altKey || e.ctrlKey) return
    if (e.code==='Space') {e.preventDefault(); play()}
    if (filtered.length && ['ArrowDown','ArrowUp'].includes(e.key)) {
      e.preventDefault()
      const i = filtered.indexOf(selected)
      select(filtered[i<0?0:(i+(e.key==='ArrowDown'?1:-1)+filtered.length)%filtered.length])
    }
  })
  filter()
  select(animations[65],false)
  $('#play').disabled = false
  status.textContent = '就绪'
}
start().catch(error => {status.textContent=error.message; console.error(error)})


