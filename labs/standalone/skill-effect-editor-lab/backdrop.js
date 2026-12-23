import {stage} from './camera.js'
import { Scene } from '@babylonjs/core/scene'
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera'
import { Camera } from '@babylonjs/core/Cameras/camera'
import { Vector3 } from '@babylonjs/core/Maths/math.vector'
import { Color4 } from '@babylonjs/core/Maths/math.color'
import { CreatePlane } from '@babylonjs/core/Meshes/Builders/planeBuilder'
import { Texture } from '@babylonjs/core/Materials/Textures/texture'
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial'

const vertexSource = `
  attribute vec3 position;
  attribute vec2 uv;
  uniform mat4 worldViewProjection;
  varying vec2 texCoord;
  void main(){
    texCoord=uv;
    gl_Position=worldViewProjection*vec4(position,1.);
  }`
const checkerSource = `
  precision highp float;
  varying vec2 texCoord;
  void main(){
    vec2 cell=floor(vec2(texCoord.x,1.-texCoord.y)*vec2(816.,624.)/24.);
    float shade=mix(0.19,0.27,mod(cell.x+cell.y,2.));
    gl_FragColor=vec4(vec3(shade),1.);
  }`
const imageSource = `
  precision highp float;
  varying vec2 texCoord;
  uniform sampler2D picture;
  void main(){ gl_FragColor=texture2D(picture,texCoord); }`

export async function createBackdrop(engine, redraw) {
  const scene=new Scene(engine)
  const workspaceColor=new Color4(29/255,30/255,33/255,1)
  scene.clearColor=workspaceColor
  const camera=new FreeCamera('preview',new Vector3(0,0,-10),scene)
  camera.mode=Camera.ORTHOGRAPHIC_CAMERA
  camera.orthoLeft=-408
  camera.orthoRight=408
  camera.orthoTop=312
  camera.orthoBottom=-312
  function plane(name,order,checker=false){
    const mesh=CreatePlane(name,{size:1},scene)
    mesh.position.z=2-order
    mesh.alphaIndex=order
    mesh.material=new ShaderMaterial(name,scene,{
      vertexSource,fragmentSource:checker?checkerSource:imageSource
    },{
      attributes:['position','uv'], uniforms:['worldViewProjection'],
      samplers:checker?[]:['picture'], needAlphaBlending:!checker
    })
    mesh.material.disableDepthWrite=true
    mesh.setEnabled(checker)
    return mesh
  }
  const checker=plane('checker',0,true)
  checker.scaling.set(stage.width,stage.height,1)
  const layers={background:plane('background',1),actor:plane('actor',2)}
  const textures={}, revisions={background:0,actor:0}
  let mode='checker'
  await scene.whenReadyAsync()

  function background(value){
    mode=value
    const gray=value==='white'?1:value==='gray'?128/255:0
    scene.clearColor=value==='checker'?workspaceColor:new Color4(gray,gray,gray,1)
    checker.setEnabled(value==='checker')
    layers.background.setEnabled(value==='custom' && !!textures.background)
    redraw()
  }
  async function loadImage(key,file){
    const id=++revisions[key]
    const url=URL.createObjectURL(file)
    let texture
    try {
      await new Promise((ok,fail)=>{
        texture=new Texture(url,scene,true,true,Texture.BILINEAR_SAMPLINGMODE,ok,
          ()=>fail(Error('无法读取图片，请选择 PNG、JPEG 或 WebP 文件')))
      })
    } catch(e) {
      texture?.dispose()
      throw e
    } finally {URL.revokeObjectURL(url)}
    if(id!==revisions[key]) {texture.dispose();return false}
    texture.wrapU=texture.wrapV=Texture.CLAMP_ADDRESSMODE
    const {width,height}=texture.getBaseSize()
    const scale=key==='background'?Math.max(816/width,624/height):Math.min(1,816/width,624/height)
    const mesh=layers[key]
    mesh.scaling.set(width*scale,height*scale,1)
    mesh.material.setTexture('picture',texture)
    textures[key]?.dispose()
    textures[key]=texture
    mesh.setEnabled(key==='actor'||mode==='custom')
    await mesh.material.forceCompilationAsync(mesh)
    if(id!==revisions[key])return false
    redraw()
    return true
  }
  return {
    background,loadImage,
    showActor(visible){layers.actor.setEnabled(visible && !!textures.actor);redraw()},
    render(view){
      const halfW=view.width/(2*view.zoom), halfH=view.height/(2*view.zoom)
      camera.orthoLeft=view.x-halfW
      camera.orthoRight=view.x+halfW
      camera.orthoTop=-view.y+halfH
      camera.orthoBottom=-view.y-halfH
      scene.render()
    }
  }
}
