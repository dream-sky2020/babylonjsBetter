import { Engine } from '@babylonjs/core/Engines/engine'
import { Scene } from '@babylonjs/core/scene'
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera'
import { Camera } from '@babylonjs/core/Cameras/camera'
import { Vector3 } from '@babylonjs/core/Maths/math.vector'
import { Color4 } from '@babylonjs/core/Maths/math.color'
import { CreatePlane } from '@babylonjs/core/Meshes/Builders/planeBuilder'
import { Texture } from '@babylonjs/core/Materials/Textures/texture'
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial'
import { SkillPlayer2D } from '../../../core/skill-animation-2d/SkillPlayer2D.js'

const shader = {
  vertexSource: `
    attribute vec3 position;
    attribute vec2 uv;
    uniform mat4 worldViewProjection;
    varying vec2 texCoord;
    void main() {
      texCoord = uv;
      gl_Position = worldViewProjection * vec4(position,1.);
    }`,
  fragmentSource: `
    precision highp float;
    uniform sampler2D image;
    uniform vec4 flash;
    varying vec2 texCoord;
    void main() {
      vec4 c = texture2D(image,texCoord);
      gl_FragColor = vec4(mix(c.rgb, flash.rgb, flash.a),c.a);
    }`
}

export async function createStage(canvas, root) {
  const runtime = window.effekseer
  if (!runtime) throw Error('未找到本地 Effekseer 播放器')
  await new Promise((ok,fail) => runtime.initRuntime(root+'js/libs/effekseer.wasm',ok,
    () => fail(Error('Effekseer 初始化失败'))))
  const gl = canvas.getContext('webgl2', {alpha:false, antialias:false, stencil:true}) ?? canvas.getContext('webgl', {alpha:false, antialias:false, stencil:true})
  if (!gl) throw Error('请启用 WebGL')
  const engine = new Engine(gl, false)
  engine.setSize(816,624)
  const scene = new Scene(engine)
  scene.clearColor = new Color4(0,0,0,1)
  const camera = new FreeCamera('2D', new Vector3(0,0,-10), scene)
  camera.mode = Camera.ORTHOGRAPHIC_CAMERA
  camera.orthoLeft = -408
  camera.orthoRight = 408
  camera.orthoTop = 312
  camera.orthoBottom = -312
  const audio = new AudioContext()
  const player = new SkillPlayer2D(runtime, gl, audio, root)

  async function layer(path, order) {
    const texture = await new Promise((resolve,reject) => {
      const t = new Texture(root+'img/'+path+'.png',scene,true,true,Texture.BILINEAR_SAMPLINGMODE,
        () => resolve(t), () => reject(Error('图片加载失败 '+path)))
    })
    const {width,height} = texture.getBaseSize()
    const plane = CreatePlane(path,{width,height},scene)
    plane.position.z = 2-order
    plane.alphaIndex = order
    const material = new ShaderMaterial(path,scene,shader,{
      attributes:['position','uv'], uniforms:['worldViewProjection','flash'],
      samplers:['image'], needAlphaBlending:true
    })
    material.setTexture('image',texture)
    material.setColor4('flash',new Color4(0,0,0,0))
    material.disableDepthWrite = true
    plane.material = material
    return plane
  }
  const [ground,trees,enemy] = await Promise.all([
    layer('battlebacks1/Grassland',0),layer('battlebacks2/Forest',1),layer('enemies/Goblin',2)
  ])
  await scene.whenReadyAsync()
  function render() {
    enemy.material.setColor4('flash',new Color4(...player.flash))
    scene.render()
    if (player.handle?.exists) {
      player.draw({x:408+enemy.position.x, y:312-enemy.position.y})
      // Effekseer draws on the same WebGL canvas after Babylon's alpha pass.
      engine.wipeCaches(true)
    }
  }
  function move(x,y) {
    enemy.position.x = x-408
    enemy.position.y = 312-y
    render()
  }
  function visible(background,target) {
    ground.setEnabled(background)
    trees.setEnabled(background)
    enemy.setEnabled(target)
    render()
  }
  window.addEventListener('pagehide',event=>{
    if (event.persisted) return
    player.dispose()
    audio.close()
    engine.dispose()
  },{once:true})
  return {player,render,visible,move}
}

