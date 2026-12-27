import test from 'node:test'
import assert from 'node:assert/strict'
import {compareReports,createBenchmark, EffectMeter, stressRequest} from './skillEffect.performance.ts'

const settings={count:2,interval:100,seconds:1,width:816,height:624,area:'viewport',
  minScale:50,maxScale:150,rotate:true,mirror:true,muted:true}

test('固定种子和序号复现画面位置、缩放、粒子种子和方向',()=>{
  const base={seed:11,x:-30,y:10,rotation:25,mirror:true}
  const samples=Array.from({length:64},(_,i)=>stressRequest(base,settings,i))
  assert.deepEqual(samples[5],stressRequest(base,settings,5))
  assert.notDeepEqual(samples[6],samples[5])
  assert.ok(samples.every(p=>Math.abs(p.x)<=408 && Math.abs(p.y)<=312 && p.scale>=.5 && p.scale<=1.5 && p.muted))
  const fixed=stressRequest(base,{...settings,area:'point',rotate:false,mirror:false},0)
  assert.deepEqual([fixed.x,fixed.y,fixed.rotation,fixed.mirror],[-30,10,25,true])
})

test('批次按实际时间推进，错过不补发，完成后报告冻结且可重置',()=>{
  let time=0
  const sent=[]
  const bench=createBenchmark(async req=>sent.push(req),()=>{},()=>0,()=>time)
  assert.throws(()=>bench.start({}, {...settings,minScale:180}))
  bench.start({seed:22},settings)
  assert.equal(sent.length,2)
  time=350
  bench.advance(false)
  assert.equal(sent.length,4)
  assert.equal(sent[2].seed,stressRequest({seed:22},settings,6).seed)
  time=1000
  bench.advance(false)
  assert.equal(bench.current,undefined)
  assert.equal(bench.report.skippedBatches,8)
  assert.equal(bench.report.attempts,4)
  bench.meter.draw.add(99)
  assert.equal(bench.report.metrics.draw.max,0)
  bench.reset()
  assert.equal(bench.report,undefined)
})

test('帧率排除挂起区间，P95 基于最近 1024 次，均值峰值覆盖整个采样期',()=>{
  const meter=new EffectMeter()
  meter.frame(0);meter.frame(20);meter.interrupt();meter.frame(5000);meter.frame(5020)
  for(let i=0;i<1024;i++)meter.draw.add(10)
  for(let i=0;i<1024;i++)meter.draw.add(2)
  assert.equal(meter.snapshot().fps,50)
  assert.deepEqual(meter.snapshot().draw,{mean:6,max:10,p95:2})
  meter.reset(7)
  assert.equal(meter.snapshot().peak,7)
  assert.equal(meter.snapshot().samples,0)
})

test('GPU 查询延迟读取，毫秒与预算换算，丢弃时钟中断并在关闭时释放',()=>{
  const meter=new EffectMeter()
  const timer=meter.timer
  let ready=false,disjoint=false,occupied=false,issued=0,deleted=0
  const gl={
    isContextLost:()=>false,getExtension:()=>({TIME_ELAPSED_EXT:1,GPU_DISJOINT_EXT:2}),
    getQuery:()=>occupied,getParameter:()=>disjoint,createQuery:()=>({}),deleteQuery:()=>deleted++,
    beginQuery:()=>issued++,endQuery:()=>{},QUERY_RESULT_AVAILABLE:3,
    getQueryParameter:(_,key)=>key===3?ready:2000000
  }
  const draw=()=>{
    if(timer.begin(()=>gl,true,ms=>meter.gpu.add(ms)))timer.end()
  }
  meter.setGpu(true)
  draw();draw()
  assert.equal(issued,1)
  assert.equal(meter.snapshot().gpu,null)
  ready=true
  draw()
  assert.equal(meter.snapshot().gpu.mean,2)
  assert.equal(meter.snapshot().gpuBudget60Percent,12)
  disjoint=true
  draw()
  assert.equal(meter.snapshot().gpuSamples,1)
  assert.equal(deleted,2)
  disjoint=false;occupied=true
  draw()
  assert.equal(issued,2)
  occupied=false
  draw()
  meter.setGpu(false)
  assert.equal(deleted,3)
  assert.equal(timer.begin(()=>null,true,()=>{}),false)
  assert.match(timer.status,/不支持/)
})

test('关闭统计后压测仍发射，但不记录耗时',()=>{
  let time=0
  const bench=createBenchmark(async()=>{},()=>{},()=>0,()=>time)
  bench.setMonitoring(true)
  bench.setSampling(false)
  bench.start({},settings)
  assert.equal(bench.meter.enabled,false)
  time=1000
  bench.advance(false)
  assert.equal(bench.report.attempts,2)
  assert.equal(bench.report.submit,null)
  assert.equal(bench.report.metrics.gpu,null)
  bench.setSampling(true)
  assert.equal(bench.meter.enabled,true)
})

test('渲染诊断默认关闭、空帧参与统计、快照独立且可重置',()=>{
  const meter=new EffectMeter()
  meter.setEnabled(true)
  assert.equal(meter.beginRender(),undefined)
  meter.diagnostics=true
  Object.assign(meter.beginRender(),{submitted:4,calls:9,saveMs:1,drawMs:2,prewarm:2,expired:1})
  meter.endRender()
  const first=meter.snapshot().render
  meter.beginRender()
  meter.endRender()
  const next=meter.snapshot().render
  assert.equal(first.frames,1)
  assert.equal(next.empty,1)
  assert.deepEqual(next.calls,{last:0,mean:4.5,max:9,total:9})
  assert.equal(next.submitted.mean,2)
  assert.equal(next.prewarm.total,2)
  assert.equal(next.expired.total,1)
  assert.equal(next.active.total,4)
  assert.equal(next.skipped.total,3)
  assert.equal(next.drawMs.mean,1)
  meter.setEnabled(false)
  assert.equal(meter.beginRender(),undefined)
  meter.reset(0)
  assert.equal(meter.snapshot().render,null)
})

test('仅比较配置匹配的完整报告，实际负载不同时提示',()=>{
  const meter=new EffectMeter()
  meter.frame(100);meter.frame(110);meter.draw.add(3)
  const base={settings,seed:1,reason:'已完成',metrics:meter.snapshot()}
  meter.draw.add(5)
  const next={...base,metrics:meter.snapshot()}
  assert.equal(compareReports(base,next).cpuMean,1)
  assert.equal(compareReports(base,next,false).cpuMean,undefined)
  assert.equal(compareReports(base,{...next,maxInstances:12}).cpuMean,undefined)
  assert.equal(compareReports(base,{...next,changedMode:true}).cpuMean,undefined)
  assert.equal(compareReports(base,{...next,seed:55}).cpuMean,undefined)
  assert.equal(compareReports(base,{...next,reason:'手动停止'}).cpuMean,undefined)
  assert.match(compareReports(base,{...next,rejected:2}).warning,/负载/)
})

test('镜像校验周期只按有效批次推进，回归报告警告并保留快照',()=>{
  const meter=new EffectMeter()
  meter.setEnabled(true)
  meter.diagnostics=true
  meter.frame(100);meter.frame(120)
  const checked=[]
  for(let i=0;i<122;i++){
    meter.beginRender();meter.endRender()
    const stats=meter.beginRender()
    stats.saves=1
    if(stats.verifyMirror){
      checked.push(i)
      stats.mirrorChecks++
      stats.stateReads+=9
    }else stats.mirrorHits++
    meter.endRender()
  }
  assert.deepEqual(checked,[0,120])
  const base={settings,reason:'已完成',metrics:meter.snapshot()}
  const summary=base.metrics.render.mirror
  assert.deepEqual([summary.hits,summary.queries,summary.checks],[120,18,2])
  Object.assign(meter.beginRender(),{statePath:'fallback',mirrorFallbacks:1,mirrorMismatches:1,lastMismatch:'DEPTH_FUNC'})
  meter.endRender()
  const run={...base,metrics:meter.snapshot()}
  assert.equal(summary.fallbacks,0)
  assert.equal(run.metrics.render.mirror.path,'fallback')
  assert.match(compareReports(base,run).warning,/偏差/)
  meter.reset(0)
  assert.equal(meter.snapshot().render,null)
})
