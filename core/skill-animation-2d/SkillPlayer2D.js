const viewport = 4096
const camera = [1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,-10,1]
const radians = Math.PI / 180

// One active preview. The host owns Babylon rendering and supplies a screen-space
// target in drawing-buffer pixels, measured from the upper left.
export class SkillPlayer2D {
  constructor(runtime, gl, audio, root) {
    this.runtime = runtime
    this.gl = gl
    this.audio = audio
    this.root = root
    this.fx = runtime.createContext()
    this.fx.init(gl)
    this.effects = new Map()
    this.sounds = new Map()
    this.sources = new Set()
    this.request = 0
    this.stop()
  }

  loadEffect(name) {
    if (!this.effects.has(name)) {
      const url = this.root + 'effects/' + encodeURIComponent(name) + '.efkefc'
      const promise = new Promise((resolve,reject) => {
        const effect = this.fx.loadEffect(url, 1, () => resolve(effect),
          () => reject(Error('无法加载特效 ' + name)))
      })
      this.effects.set(name, promise)
      promise.catch(() => this.effects.delete(name))
    }
    return this.effects.get(name)
  }

  loadSound(name) {
    if (!this.sounds.has(name)) {
      const promise = fetch(this.root + 'audio/se/' + encodeURIComponent(name) + '.ogg')
        .then(response => {
          if (!response.ok) throw Error('无法加载音效 ' + name)
          return response.arrayBuffer()
        }).then(bytes => this.audio.decodeAudioData(bytes))
      this.sounds.set(name, promise)
      promise.catch(() => this.sounds.delete(name))
    }
    return this.sounds.get(name)
  }

  emit(se, buffer) {
    const source = this.audio.createBufferSource()
    const gain = this.audio.createGain()
    const pan = this.audio.createPanner()
    source.buffer = buffer
    source.playbackRate.value = se.pitch / 100
    gain.gain.value = se.volume / 100
    const x = se.pan / 100
    pan.panningModel = 'equalpower'
    pan.setPosition(x, 0, 1 - Math.abs(x))
    source.connect(gain).connect(pan).connect(this.audio.destination)
    this.sources.add(source)
    source.onended = () => {
      this.sources.delete(source)
      source.disconnect()
      gain.disconnect()
      pan.disconnect()
    }
    source.start()
  }

  async audition(se) {
    this.stop()
    const ticket = this.request
    const [buffer] = await Promise.all([this.loadSound(se.name), this.audio.resume()])
    if (ticket === this.request) this.emit(se, buffer)
  }

  async prepare(animation) {
    const [effect, buffers] = await Promise.all([
      this.loadEffect(animation.effectName),
      Promise.all(animation.soundTimings.map(t => this.loadSound(t.se.name)))
    ])
    return {animation, effect, buffers}
  }

  async play(animation, mirror) {
    this.stop()
    const ticket = this.request
    const [clip] = await Promise.all([this.prepare(animation), this.audio.resume()])
    if (ticket !== this.request) return
    this.begin(clip, mirror)
  }

  begin(clip, mirror) {
    const {animation:a, effect} = clip
    // Advance the previous frame before creating a handle. Frame zero is drawn
    // before the first particle update, including sound and target flash cues.
    this.fx.update()
    const handle = this.fx.play(effect)
    if (!handle) throw Error('无法创建特效 ' + a.effectName)
    this.handle = handle
    this.clip = clip
    this.mirror = mirror
    const {x,y,z} = a.rotation
    handle.setLocation(0,0,0)
    handle.setRotation(x*radians, y*radians, z*radians)
    const scale = a.scale / 100
    handle.setScale(scale,scale,scale)
    handle.setSpeed(a.speed / 100)
    this.lastCue = Math.max(0,...a.soundTimings.map(t=>t.frame),...a.flashTimings.map(t=>t.frame))
    this.frame = 0
    this.tick()
  }

  tick() {
    if (!this.handle) return
    if (this.frame > 0) this.fx.update()
    const {animation:a, buffers} = this.clip
    a.soundTimings.forEach(({frame,se},i) => {
      if (frame === this.frame) this.emit(se,buffers[i])
    })
    for (const cue of a.flashTimings) {
      if (cue.frame !== this.frame) continue
      this.flash = cue.color.map(c => c / 255)
      this.remaining = cue.duration
    }
    this.frame++
    if (this.remaining > 0) {
      this.flash[3] *= (this.remaining - 1) / this.remaining
      this.remaining--
    } else if (this.frame > this.lastCue && !this.handle.exists) {
      this.handle = null
    }
  }

  draw(target) {
    if (!this.handle?.exists) return
    const {gl, fx, clip:{animation:a}} = this
    const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight
    const x = a.displayType === 2 ? w/2 : target.x
    const y = a.displayType === 2 ? h/2 : h-target.y
    fx.setProjectionMatrix([this.mirror?-1:1,0,0,0, 0,-1,0,0, 0,0,1,-viewport/h, 0,0,0,1])
    fx.setCameraMatrix(camera)
    gl.viewport(x+a.offsetX-viewport/2, y+a.offsetY-viewport/2, viewport,viewport)
    fx.beginDraw()
    try {
      fx.drawHandle(this.handle)
    } finally {
      fx.endDraw()
      gl.viewport(0,0,w,h)
    }
  }

  stop() {
    this.request++
    this.handle?.stop()
    this.handle = null
    this.frame = 0
    this.flash = [0,0,0,0]
    this.remaining = 0
    for (const source of this.sources) source.stop()
    this.sources.clear()
  }

  dispose() {
    this.stop()
    this.runtime.releaseContext(this.fx)
    this.effects.clear()
    this.sounds.clear()
  }
}
