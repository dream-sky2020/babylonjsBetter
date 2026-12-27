import { skillEffectActions } from './skillEffect.actions.ts';
import test from 'node:test'
import assert from 'node:assert/strict'
import {createSkillEffectManager} from './skillEffect.runtime.ts'
import {registerSkillEffectConfig} from './skillEffect.config.ts'
import {LabConfig} from '../../../kit/config/LabConfig.ts'

function fixture(overrides={},settings={}){
  const document={format:'lab-config',version:1,labId:'effect-test',modules:{
    'skill-effect':{defaultPresetId:'demo',...settings}
  }}
  const config=registerSkillEffectConfig(new LabConfig(document))
  const tracks=[]
  function makeTrack(){
    const calls=[]
    const track={length:120,plan:{seed:42,length:120,clips:[]},calls,
      seek:f=>calls.push(['seek',f]),draw:v=>calls.push(['draw',v]),
      schedule:(...args)=>calls.push(['schedule',...args]),silence:()=>calls.push(['silence']),
      dispose:()=>calls.push(['dispose'])}
    tracks.push(track)
    return track
  }
  const runtime=createSkillEffectManager(config,{
    size:1,prepare:async()=>makeTrack(),preload:async()=>{},getCatalog:async()=>[],
    dispose:async()=>{},...overrides
  })
  return {runtime,api:runtime.service,tracks,makeTrack}
}

test('同一配置独立计时、倍速、坐标、分组和音源生命周期',async()=>{
  const {runtime,api,tracks}=fixture({}, {volume:.5})
  const a=await api.play({group:'a',x:120,y:10,scale:2})
  const b=await api.play({group:'b'})
  assert.notEqual(a.id,b.id)
  assert.equal(api.getInstance(a.id),a)
  runtime.tick(.25,false)
  b.setSpeed(2)
  assert.deepEqual(tracks[1].calls.at(-1),['schedule',15,2,.5])
  a.pause()
  runtime.tick(.25,false)
  assert.deepEqual([a.inspect().frame,b.inspect().frame],[15,45])
  runtime.draw({x:0,y:0,zoom:1,width:816,height:624})
  assert.deepEqual(tracks[0].calls.at(-1),['draw',{x:-60,y:-5,zoom:2,width:816,height:624}])
  assert.equal(api.stopGroup('a'),1)
  assert.equal(api.stop(a.id),false)
  assert.equal((await a.finished).status,'cancelled')
  runtime.tick(1,false)
  assert.equal((await b.finished).status,'completed')
  assert.equal(api.inspect().activeCount,0)
  for(const track of tracks)assert.equal(track.calls.filter(([k])=>k==='dispose').length,1)
  await runtime.dispose()
})

test('手动暂停、全局暂停和宿主暂停独立，暂停期间可重绘',async()=>{
  const {runtime,api}=fixture()
  const a=await api.play()
  a.pause()
  api.pauseAll()
  const b=await api.play()
  runtime.tick(1,true)
  api.resumeAll()
  assert.equal(api.inspect().pausedCount,2)
  runtime.tick(.5,false)
  assert.deepEqual([a.inspect().frame,b.inspect().frame],[0,30])
  assert.equal(api.stopAll(),2)
  await runtime.dispose()
  await assert.rejects(api.play(),/卸载/)
})

test('加载中预留名额，停止和卸载后到达的资源不得重新播放',async()=>{
  const pending=Promise.withResolvers()
  const {runtime,api,makeTrack}=fixture({prepare:()=>pending.promise},{maxInstances:1})
  const request=api.play({group:'map'})
  assert.equal(api.inspect().loadingCount,1)
  await assert.rejects(api.play(),/上限/)
  assert.equal(api.stopGroup('map'),1)
  await runtime.dispose()
  assert.equal((await (await request).finished).status,'cancelled')
  const track=makeTrack()
  pending.resolve(track)
  await Promise.resolve()
  assert.deepEqual(track.calls,[['dispose']])
  assert.equal(api.inspect().activeCount,0)
})

test('加载与渲染错误清理实例并报告，其他实例继续播放',async()=>{
  const {runtime,api,tracks,makeTrack}=fixture({prepare:async({presetId})=>{
    if(presetId==='bad')throw Error('素材缺失')
    return makeTrack()
  }})
  await assert.rejects(api.play({presetId:'bad'}),/素材缺失/)
  assert.equal(api.inspect().lastError,'素材缺失')
  const a=await api.play(),b=await api.play()
  tracks[0].draw=()=>{throw Error('绘制失败')}
  runtime.draw({x:0,y:0,zoom:1,width:816,height:624})
  assert.deepEqual(await a.finished,{status:'failed',error:'绘制失败'})
  assert.equal(b.inspect().status,'playing')
  await runtime.dispose()
  assert.equal((await b.finished).status,'cancelled')
})

test('配置校验、禁用及无效请求不分配实例',async()=>{
  assert.throws(()=>fixture({},{maxInstances:0}))
  const {api}=fixture()
  await assert.rejects(api.play({scale:NaN}))
  await assert.rejects(api.play({speed:0}))
  await assert.rejects(api.play({presetId:'../invalid'}))
  assert.equal(api.inspect().activeCount,0)
  await assert.rejects(fixture({},{enabled:false}).api.play(),/禁用/)
})

test('服务动作支持立即继续、等待完成和按组取消，校验失败不会启动实例',async()=>{
  const {runtime,api}=fixture()
  const actions=skillEffectActions(api)
  const play=actions['skill-effect.play'], stop=actions['skill-effect.stop-group']
  for(const invalid of [{presetId:''},{speed:0},{scale:-1},{seed:1.1},{inputs:[]},{mirror:1},{waitForCompletion:'false'}]){
    await assert.rejects(play({presetId:'demo',...invalid}))
  }
  assert.equal(api.inspect().activeCount,0)
  assert.throws(()=>stop({group:' '}))
  assert.equal(await play({presetId:'demo',group:'other'}),true)
  const waiting=play({presetId:'demo',group:'fx',waitForCompletion:true})
  assert.equal(stop({group:'fx'}),true)
  assert.equal(await waiting,false)
  assert.equal(api.inspect().activeCount,1)
  const done=play({presetId:'demo',waitForCompletion:true})
  await new Promise(resolve=>setImmediate(resolve))
  runtime.tick(3,false)
  assert.equal(await done,true)
  assert.equal(api.inspect().activeCount,0)
  runtime.dispose()
})

test('暂停定位和区间循环保留超出尾帧的余量，其他实例照常推进',async()=>{
  const {runtime,api,tracks}=fixture()
  const a=await api.play({}, {paused:true,frame:30,range:{start:20,end:39}})
  const b=await api.play()
  assert.equal(a.inspect().frame,30)
  assert.deepEqual(tracks[0].calls,[['seek',30],['silence']])
  a.seek(99)
  assert.equal(a.inspect().frame,39)
  a.resume()
  runtime.tick(42.5/60,false)
  assert.equal(a.inspect().frame,21)
  assert.deepEqual(tracks[0].calls.at(-1),['schedule',21.5,1,1,40])
  assert.equal(b.inspect().frame,42)
  a.pause()
  a.seek(-1)
  runtime.tick(.25,false)
  assert.equal(a.inspect().frame,20)
  assert.throws(()=>a.seek(1.5))
  assert.throws(()=>a.setLoopRange({start:2,end:120}))
  a.setLoopRange({start:50,end:50})
  a.resume()
  runtime.tick(2,false)
  assert.equal(a.inspect().frame,50)
  assert.equal((await b.finished).status,'completed')
  a.setLoopRange()
  a.seek(119)
  runtime.tick(1/60,false)
  assert.equal((await a.finished).status,'completed')
  await runtime.dispose()
})

test('精确重播复用已解析计划、散布落点和初始速度，结束后仍可暂停定位',async()=>{
  const seen=[]
  const {api,runtime,makeTrack}=fixture({prepare:async(req,signal,plan)=>{
    seen.push(plan)
    const track=makeTrack()
    track.plan=plan??{seed:123,length:120,clips:[{x:17}]}
    return track
  }})
  const request={presetId:'demo',x:17.4,y:30,group:'preview',speed:2}
  const a=await api.play(request)
  request.x=99
  a.setSpeed(4)
  runtime.tick(2,false)
  const b=await a.replay({paused:true,frame:7})
  assert.deepEqual(seen[1],{seed:123,length:120,clips:[{x:17}]})
  assert.notEqual(b.id,a.id)
  assert.deepEqual([b.inspect().x,b.inspect().speed,b.inspect().frame,b.inspect().status],[17.4,2,7,'paused'])
  await runtime.dispose()
})

test('历史只保存最近 50 条，8 个计划可重播，清空和关闭记录不影响现有实例', async()=>{
  const {runtime,api,makeTrack}=fixture({prepare:async(req,signal,plan)=>{
    const track=makeTrack()
    track.plan=plan??track.plan
    track.capture={inputs:{score:7},build:()=>({seed:42,length:120,clips:[]})}
    return track
  }})
  const log=runtime.debug
  const origin={context:{mapPresetKey:'test',dialoguePresetKey:'story',dialogueNodeId:'cast'},source:'chest'}
  const action=skillEffectActions(api)['skill-effect.play']
  const waiting=action({presetId:'demo',waitForCompletion:true},origin)
  await new Promise(resolve=>setImmediate(resolve))
  const first=api.inspect().instances[0].id
  assert.equal(log.active.get(first).origin.context.dialogueNodeId,'cast')
  const copy=await log.copy(first)
  assert.equal(copy.inspect().group,'skill-effect.panel')
  assert.equal(copy.inspect().status,'paused')
  runtime.tick(3,false)
  assert.equal(await waiting,true)
  assert.equal(log.history.get(first).result.status,'completed')
  assert.deepEqual(log.history.get(first).inputs,{score:7})
  assert.equal(log.active.get(copy.id).origin.copyOf,first)
  for(let i=0;i<55;i++)(await api.play()).stop()
  assert.equal(log.history.size,50)
  assert.equal([...log.history.keys()].filter(id=>log.canCopy(id)).length,8)
  assert.ok(log.canCopy(copy.id))
  await assert.rejects(log.copy(first))
  log.clear()
  assert.equal(log.history.size,0)
  assert.equal(log.active.size,1)
  log.recording=false
  copy.stop()
  assert.equal(log.history.size,0)
  assert.equal(log.canCopy(copy.id),false)
  await runtime.dispose()
})

test('准备失败留下错误摘要，无面板时不创建诊断记录',async()=>{
  const {api,runtime}=fixture({prepare:async()=>{throw Error('missing asset')}})
  await assert.rejects(api.play())
  const [failed]=runtime.debug.history.values()
  assert.deepEqual(failed.result,{status:'failed',error:'missing asset'})
  assert.equal(runtime.debug.canCopy(failed.id),false)
  await runtime.dispose()
  const disabled=fixture({},{panelEnabled:false})
  assert.equal(disabled.runtime.debug,undefined)
  await disabled.runtime.dispose()
})

const loadSettings={count:3,interval:100,seconds:2,width:816,height:624,area:'viewport',
  minScale:50,maxScale:150,rotate:true,mirror:true,muted:true}

test('压测在同一实例上限内独立停止，不抢占原实例、不写历史，计数含加载占位',async()=>{
  const {runtime,api}=fixture({}, {maxInstances:3})
  const live=await api.play({group:'skill-effect.stress.1'})
  const bench=runtime.benchmark
  bench.start({presetId:'demo',seed:42},loadSettings)
  assert.equal(runtime.summary().loadingCount,2)
  assert.equal(runtime.summary().playingCount,1)
  await new Promise(resolve=>setImmediate(resolve))
  assert.equal(bench.current.started,2)
  assert.equal(bench.current.rejected,1)
  assert.equal(bench.meter.peak,3)
  assert.equal(runtime.debug.active.size,1)
  bench.finish('手动停止')
  assert.equal(bench.report.cancelled,2)
  assert.equal(bench.report.rejected,1)
  assert.equal(bench.report.peak,2)
  assert.equal(runtime.summary().activeCount,1)
  assert.equal(runtime.debug.history.size,0)
  assert.equal(api.getInstance(live.id),live)
  bench.start({presetId:'demo'},loadSettings)
  runtime.tick(0,true)
  assert.equal(bench.report.reason,'宿主暂停')
  assert.equal(runtime.summary().loadingCount,0)
  assert.equal(runtime.summary().pausedCount,1)
  await runtime.dispose()
})

test('压测失败终止，正常实例加载、全局暂停和单实例暂停计数一致',async()=>{
  const {runtime,api,makeTrack}=fixture({prepare:async req=>{
    if(req.presetId==='bad')throw Error('bad preset')
    return makeTrack()
  }})
  const item=await api.play({}, {paused:true})
  const bench=runtime.benchmark
  bench.start({presetId:'bad'},loadSettings)
  await new Promise(resolve=>setImmediate(resolve))
  runtime.tick(0,false)
  assert.equal(bench.report.failed,3)
  assert.equal(bench.report.reason,'播放失败')
  assert.equal(runtime.summary().pausedCount,1)
  api.pauseAll()
  item.resume()
  assert.equal(runtime.summary().pausedCount,1)
  api.resumeAll()
  assert.equal(runtime.summary().playingCount,1)
  await runtime.dispose()
})

test('各实例单独复用绘制视图，切换宿主尺寸后不残留旋转与镜像',async()=>{
  const {runtime,api,tracks}=fixture()
  await api.play({x:8,y:4,scale:2})
  await api.play({rotation:75,mirror:true})
  runtime.draw({x:0,y:0,zoom:1,width:816,height:624,rotation:30,mirror:true})
  const first=tracks[0].calls.at(-1)[1],second=tracks[1].calls.at(-1)[1]
  assert.notEqual(first,second)
  assert.equal(first.rotation,30)
  runtime.draw({x:2,y:4,zoom:2,width:1200,height:700})
  assert.equal(tracks[0].calls.at(-1)[1],first)
  assert.deepEqual(first,{x:-3,y:0,zoom:4,width:1200,height:700})
  assert.equal(second.rotation,75)
  assert.equal(second.mirror,true)
  await runtime.dispose()
})

test('空轨道和零尺寸视口不发起 GPU 查询，最后一帧结果仍可回收',async()=>{
  let ready=false,issued=0,reads=0
  const gl={isContextLost:()=>false,getExtension:()=>({TIME_ELAPSED_EXT:1,GPU_DISJOINT_EXT:2}),
    getQuery:()=>null,getParameter:()=>false,createQuery:()=>({}),deleteQuery:()=>{},
    beginQuery:()=>issued++,endQuery:()=>{},QUERY_RESULT_AVAILABLE:3,
    getQueryParameter:(_,key)=>key===3?true:1000000}
  let notify
  const {runtime,api,tracks}=fixture({
    gpuContext(){reads++;return gl},
    drawBatch(draw,firstDraw){notify=firstDraw;draw()}
  })
  const fx=await api.play()
  tracks[0].hasVisual=()=>ready
  tracks[0].draw=()=>{assert.ok(ready);notify()}
  const b=runtime.benchmark
  b.setMonitoring(true)
  b.meter.setGpu(true)
  const view={width:816,height:624,x:0,y:0,zoom:1}
  runtime.draw(view)
  ready=true
  runtime.draw({...view,width:0})
  assert.equal(reads,0)
  runtime.draw(view)
  fx.stop()
  runtime.draw(view)
  assert.equal(issued,1)
  assert.equal(b.meter.snapshot().gpuSamples,1)
  await runtime.dispose()
})
