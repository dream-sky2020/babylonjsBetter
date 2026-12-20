const $ = selector => document.querySelector(selector)
const frame = $('iframe')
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
  // Keep MZ prototype extensions and PIXI globals inside the preview document.
  const scripts = ['libs/pixi','libs/effekseer.min','libs/vorbisdecoder','rmmz_core','rmmz_managers','rmmz_sprites']
  await new Promise(resolve => {
    frame.onload = resolve
    frame.srcdoc = '<!doctype html><base href="'+root+'"><style>body{margin:0;overflow:hidden}</style><body>'+
      scripts.map(name => '<script src="js/'+name+'.js"></script>').join('')
  })
  const mz = frame.contentWindow
  const { Graphics, AudioManager, WebAudio, SceneManager, ImageManager } = mz
  // Flash colors need MZ's own Array.prototype.clone.
  const [animations, skills] = data.map(raw => mz.JSON.parse(raw).filter(Boolean))
  await new Promise((ok, fail) => mz.effekseer.initRuntime('js/libs/effekseer.wasm',ok,()=>fail(Error('Effekseer 加载失败'))))
  if (!Graphics.initialize() || !Graphics.effekseer || !WebAudio.initialize()) throw Error('请启用 WebGL 和 Web Audio')
  Graphics._stretchEnabled = true
  Graphics.resize(816,624)
  const stage = new mz.Stage()
  Graphics.setStage(stage)
  function sprite(bitmap,y) {
    const s = new mz.Sprite(bitmap)
    s.anchor.set(0.5,0.5)
    s.move(408,y)
    stage.addChild(s)
    return s
  }
  const forest = [sprite(ImageManager.loadBattleback1('Grassland'),312),sprite(ImageManager.loadBattleback2('Forest'),312)]
  const enemy = sprite(ImageManager.loadEnemy('Goblin'),312)
  enemy.anchor.y = 1
  function syncVisibility() {
    for (const layer of forest) layer.visible = $('#scene').checked
    enemy.visible = $('#target').checked
  }
  $('#scene').onchange = $('#target').onchange = syncVisibility
  status.textContent = '正在加载背景和目标…'
  const layers = [...forest, enemy]
  const retried = new Set()
  const deadline = performance.now() + 20000
  while (layers.some(s => !s.bitmap.isReady())) {
    for (const {bitmap} of layers) {
      if (bitmap.isReady()) continue
      if (performance.now() >= deadline || (bitmap.isError() && retried.has(bitmap))) {
        throw Error('舞台图片加载失败：' + bitmap.url + '，请刷新或重新导入资源')
      }
      if (bitmap.isError()) {
        retried.add(bitmap)
        bitmap.retry()
      }
    }
    await new Promise(resolve => setTimeout(resolve, 50))
  }
  enemy.y = 312 + enemy.bitmap.height/2
  syncVisibility()
  Graphics.app.render()

  let selected, current, filtered
  function stop() {
    if (current) {
      stage.removeChild(current)
      current.destroy()
      current = null
    }
    enemy.setBlendColor(mz.Array.of(0,0,0,0))
    AudioManager.stopSe()
    status.textContent = '已停止'
  }
  function play() {
    stop()
    WebAudio._onUserGesture()
    current = new mz.Sprite_Animation()
    current.setup(mz.Array.of(enemy),selected,$('#mirror').checked,0,null)
    stage.addChild(current)
    status.textContent = '准备播放…'
  }
  Graphics.setTickHandler(delta => {
    try {
      const steps = SceneManager.determineRepeatNumber(delta)
      for(let i=0;i<steps;i++) {
        Graphics.frameCount++
        Graphics.effekseer.update()
        AudioManager.checkErrors()
        if (!current) continue
        if (current.isPlaying()) {
          current.update()
          status.textContent = current._started ? '播放中　'+current._frameIndex+' F' : '加载特效…'
        } else {
          stage.removeChild(current)
          current.destroy()
          current = null
          status.textContent = '播放完成'
          if ($('#loop').checked) play()
        }
      }
    } catch(error) {
      stop()
      status.textContent = '播放失败，请检查本地资源'
      console.error(error)
    }
  })
  Graphics.startGameLoop()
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
        WebAudio._onUserGesture()
        AudioManager.playSe(se)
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

