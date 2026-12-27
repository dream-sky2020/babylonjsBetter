import {writeProjection} from './projection.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import {initializeEffekseer,makeClip,createEffectPlan,projection} from './index.js'
import {createEffectPlayback} from './playback.js'
import {createEffectResources} from './resources.js'
import {createEffectAudio} from './audio.js'

const asset={type:'effect',path:'fx.efkefc',name:'test'}
const assetMap=new Map([[asset.path,asset]])
const clip={...makeClip(asset,4,8),track:1,offset:2}
const doc={clips:[clip],tracks:{effect:[true]},length:12}
function harness(load=async()=>asset){
  const stats={updates:0,draws:[],seeds:[],released:0}
  const fx={
    stopAll(){},update(){stats.updates++},
    play(){
      return {exists:true,setRandomSeed(n){stats.seeds.push(n)},setScale(){},setRotation(){},setSpeed(){},stop(){}}
    }
  }
  const player=createEffectPlayback({fx,assetMap,load,
    render(view,handles,frame){stats.draws.push([frame,handles.size])},
    release(){stats.released++}})
  return {player,stats}
}

test('独立宿主按绝对帧驱动，重复绘制不推进，回退保留随机种子',async()=>{
  const {player,stats}=harness()
  const plan=await player.prepareEffect(doc,{},5,{seed:15})
  assert.deepEqual(plan,createEffectPlan(doc,{},{seed:15}))
  assert.equal(player.frame,5)
  assert.deepEqual(stats.draws,[])
  const before=stats.updates
  player.draw({})
  player.draw({})
  assert.deepEqual(stats.draws,[[5,1],[5,1]])
  assert.equal(stats.updates,before)
  player.seek(12)
  assert.ok(player.finished())
  player.seek(5)
  assert.equal(stats.seeds.length,2)
  assert.equal(stats.seeds[0],stats.seeds[1])
  assert.throws(()=>player.seek(NaN),RangeError)
  await Promise.all([player.dispose(),player.dispose()])
  assert.equal(stats.released,1)
  assert.throws(()=>player.draw({}),/释放/)
})

test('动态变换逐帧作用于下一次粒子更新，跳帧、预热、回退与独立或共享播放一致',async()=>{
  for(const shared of [false,true]){
    const ticks=[],frames=[]
    let handle
    const fx={
      beginUpdate(){},endUpdate(){},stopAll(){handle=null},
      updateHandle(h){ticks.push([h.scale,Math.round(h.angle*180/Math.PI)])},
      update(){if(handle)this.updateHandle(handle)},
      play(){return handle={exists:true,setRandomSeed(){},setSpeed(){},stop(){this.exists=false},
        setScale(x){this.scale=x},setRotation(x,y,z){this.angle=z}}}
    }
    const dynamic={...clip,sample(f,out){
      frames.push(f)
      return Object.assign(out,{scale:f*100,rotation:f*10})
    }}
    const player=createEffectPlayback({fx,assetMap,shared,load:async()=>asset,release(){},
      render(view,handles,f,draft,samples){assert.equal(samples.get(dynamic).value.scale,f*100)}})
    for(const stride of [1,2,8]){
      frames.length=ticks.length=0
      await player.prepare([dynamic],0)
      for(let f=0;f<8;f+=stride){player.seek(f);player.draw({})}
      player.seek(8)
      player.draw({})
      assert.deepEqual(frames,[4,5,6,7,8])
      assert.deepEqual(ticks,[[1,0],[1,0],[4,40],[5,50],[6,60],[7,70]])
      frames.length=0
      player.seek(6)
      assert.deepEqual(frames,[4,5,6])
      player.seek(12)
      assert.deepEqual(frames,[4,5,6,7,8,9,10,11])
    }
    await player.dispose()
  }
})

test('暂停重绘刷新实时引用但不推进粒子，精确重播仍用冻结输入',async()=>{
  for(const snapshotInputs of [true,false]){
    let value=30
    const {player,stats}=harness()
    const source={...doc,inputs:{score:{type:'integer',ref:true}},
      clips:[{...clip,updateScript:'scale = input.score'}]}
    const inputs={score:{kind:'shared-variable',variableId:'score',valueType:'integer',read:()=>value}}
    const plan=await player.prepareEffect(source,inputs,5,{snapshotInputs})
    const item=plan.clips[0],sample=item.sample
    const scales=[]
    item.sample=(f,out)=>{const result=sample(f,out);scales.push(result.scale);return result}
    const before=stats.updates
    player.draw({})
    value=70
    player.draw({})
    assert.deepEqual(scales,[snapshotInputs?30:70])
    assert.equal(stats.updates,before)
    await player.dispose()
  }
})

test('被覆盖、停止或卸载的异步请求不能恢复旧特效',async()=>{
  for(const mode of ['replace','stop','dispose']){
    const pending=Promise.withResolvers()
    const {player,stats}=harness(()=>pending.promise)
    const first=player.prepareEffect(doc,{},5)
    if(mode==='replace')await player.prepare([],10)
    if(mode==='stop')player.stop()
    if(mode==='dispose')await player.dispose()
    if(mode==='stop')pending.reject(Error('cancelled'))
    else pending.resolve(asset)
    assert.equal(await first,null)
    assert.equal(player.frame,mode==='replace'?10:-1)
    assert.deepEqual(stats.seeds,[])
    await player.dispose()
  }
})

test('同一运行库共用 WASM 初始化，失败后可重试',async()=>{
  let count=0
  const runtime={initRuntime(_,resolve,reject){++count===1?reject():resolve()}}
  await assert.rejects(initializeEffekseer(runtime),/WASM/)
  await Promise.all([initializeEffekseer(runtime),initializeEffekseer(runtime)])
  assert.equal(count,2)
})

test('加载复用、失败重试、释放时等待在途素材',async()=>{
  let count=0,finish
  const released=[]
  const fx={
    loadEffect(_,scale,ok,fail){
      if(++count===1)fail()
      else finish=ok
      return count
    },
    releaseEffect(effect){released.push(effect)}
  }
  const resources=createEffectResources(fx,assetMap)
  await assert.rejects(resources.load(asset),/资源缺失/)
  const loads=Promise.all([resources.load(asset),resources.load(asset)])
  const cleanup=resources.dispose()
  finish()
  assert.deepEqual(await loads,[2,2])
  await cleanup
  assert.deepEqual(released,[2])
  await assert.rejects(resources.load(asset),/释放/)
})

test('音频按帧截取，停止时只清理本播放器的音源',()=>{
  const events=[]
  const node=()=>({connect:n=>n,disconnect(){},gain:{},pan:{}})
  const audio={currentTime:10,createGain:node,createStereoPanner:node,
    createBufferSource:()=>({...node(),playbackRate:{},start:(...args)=>events.push(args),stop:t=>events.push(t)})}
  const a=createEffectAudio(audio)
  const b=createEffectAudio(audio)
  const clips=[{clip:{type:'sound',pitch:200,pan:0,volume:80,frame:60,duration:120,offset:15},resource:{duration:8}}]
  a.schedule(clips,90)
  b.schedule(clips,0,2,.5)
  a.silence()
  assert.deepEqual(events,[[10,1.5],11.5,[10.5,.5],11.5,undefined])
  b.silence()
  assert.equal(events.length,6)
  events.length=0
  a.schedule(clips,0,1,1,60)
  assert.deepEqual(events,[])
  a.schedule(clips,90,2,1,120)
  assert.deepEqual(events,[[10,1.5],10.25])
})

test('整体镜像后顺时针旋转，矩形视口中的原点和粒子方向使用同一变换',()=>{
  const view={x:0,y:0,zoom:1,width:1200,height:480,mirror:true,rotation:90}
  const m=projection(view,{...clip,x:70,y:20})
  const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-6)
  near(m[12]*600,-20)
  near(-m[13]*240,-70)
  near(m[0],0)
  near(m[1]*480,4096)
  near(m[4]*1200,4096)
  near(m[5],0)
})

test('时间轴预览冻结引用输入，常规播放仍实时读取',()=>{
  let value=7
  const source={...doc, inputs:{score:{type:'integer',ref:true}},
    clips:[{...clip,updateScript:'x = input.score'}]}
  const inputs={score:{kind:'shared-variable',variableId:'score',valueType:'integer',read:()=>value}}
  const preview=createEffectPlan(source,inputs,{snapshotInputs:true})
  const live=createEffectPlan(source,inputs)
  value=11
  assert.equal(preview.clips[0].sample(6).x,7)
  assert.equal(live.clips[0].sample(6).x,11)
})

test('投影缓冲在旋转、镜像和普通视图之间复用，覆盖所有矩阵元素',()=>{
  const matrix=new Float32Array(16).fill(NaN)
  const view={width:960,height:540,x:3,y:-4,zoom:1.2}
  const point={...clip,x:-35,y:60,mirror:true,path:'DreamsCircle/fx'}
  for(const v of [{...view,rotation:36,mirror:true},view,{...view,rotation:180},view]){
    assert.equal(writeProjection(matrix,v,point,point.path),matrix)
    assert.deepEqual(matrix,new Float32Array(projection(v,point)))
    assert.ok(matrix.every(Number.isFinite))
  }
  assert.equal(matrix[1],0)
  assert.equal(matrix[4],0)
})

test('脚本重用采样缓冲，但独立读取不共享结果，倒放时重置空间属性与计算预算',()=>{
  const source={...doc,clips:[{...clip,updateScript:'if(frame>0) x=77; y=frame; scale=scale+1'}]}
  const item=createEffectPlan(source).clips[0]
  const first=item.sample(4)
  const out={}
  for(let i=0;i<500;i++)assert.equal(item.sample(5,out),out)
  assert.equal(out.x,77)
  assert.equal(out.y,1)
  assert.equal(out.scale,clip.scale+1)
  item.sample(4,out)
  assert.deepEqual(out,first)
  assert.notEqual(item.sample(4),first)
  assert.equal(first.x,clip.x)
})

test('重复采样不会读到上一帧声明的局部变量与函数',()=>{
  for(const script of ['if(frame>0)x=temp; const temp=3','if(frame>0)x=local(); function local(){return 3}']){
    const source={...doc,clips:[{...clip,updateScript:script}]}
    const item=createEffectPlan(source).clips[0]
    assert.throws(()=>item.sample(5),/未知/)
  }
})

test('预热、间隔和结束帧跳过绘制，回退重新预热并保留粒子种子',async()=>{
  const {player,stats}=harness()
  await player.prepare([clip,{...clip,frame:22}],2,13)
  const frames=[2,3,4,11,12,19,20,21,22,30,3,4]
  for(const frame of frames){
    player.seek(frame)
    assert.equal(player.hasVisual(),[4,11,22].includes(frame))
    player.draw({})
  }
  assert.deepEqual(stats.draws.map(row=>row[0]),[4,11,22,4])
  assert.equal(stats.seeds.length,3)
  assert.equal(stats.seeds[0],stats.seeds[2])
  player.stop()
  assert.equal(player.hasVisual(),false)
  await player.dispose()
})

test('远处的发射点仍生成完整投影，保留视口外的坐标',()=>{
  const view={width:800,height:400,x:0,y:0,zoom:2}
  const matrix=new Float32Array(16)
  for(const x of [-10000,10000]){
    assert.equal(writeProjection(matrix,view,{x,y:0},clip.path),matrix)
    assert.equal(matrix[12],x/200)
    writeProjection(matrix,{...view,rotation:90,mirror:true},{x,y:0},clip.path)
    assert.equal(matrix[13],x/100)
    assert.ok(matrix.every(Number.isFinite))
  }
})

test('纯音效仍按原时间轴结束，不进入特效绘制',async()=>{
  const audioAsset={type:'sound',path:'probe.wav'}
  const player=createEffectPlayback({
    fx:{stopAll(){},update(){}},audio:{},assetMap:new Map([[audioAsset.path,audioAsset]]),
    load:async()=>({duration:1}),render:()=>assert.fail('音频不应进入绘制'),release(){}
  })
  await player.prepare([makeClip(audioAsset,0,60)],0,1)
  assert.equal(player.hasVisual(),false)
  assert.equal(player.finished(),false)
  player.draw({})
  player.seek(60)
  assert.equal(player.finished(),true)
  await player.dispose()
})
