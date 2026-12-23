import test from 'node:test'
import assert from 'node:assert/strict'
import {fit,screen,world,zoomAt,projection} from './camera.js'
import {transformAt} from './stageTools.js'

const clip={path:'spark',x:120,y:-35,rotation:0,scale:100}
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-7,a+' vs '+b)

test('fit centers the stage and wheel zoom keeps the pointer anchored, including at limits',()=>{
  let view=fit(930,440)
  const point={x:120,y:80}
  const start=world(view,point)
  near(screen(view,{x:0,y:0}).x,465)
  for(const zoom of [2,200,0.001,1]){
    view=zoomAt(view,zoom,point)
    near(screen(view,start).x,point.x)
    near(screen(view,start).y,point.y)
    near(view.zoom,Math.max(.05,Math.min(16,zoom)))
  }
})

test('projection preserves legacy 4096 viewport and maps off-frame particles at every depth',()=>{
  for(const view of [{x:0,y:0,width:816,height:624,zoom:1},{x:-51,y:97,width:1240,height:560,zoom:.62}]){
    for(const mirror of [true,false])for(const path of ['DreamsCircle/test','spark']){
      const m=projection(view,{...clip,path,mirror})
      for(const [x,y,z] of [[0,0,-10],[0.6,0.4,-1],[0.8,-.65,-.4]]){
        const w=1-4096*z/624
        const p=screen(view,{x:clip.x+(mirror?-1:1)*2048*x/w,y:clip.y+(path==='spark'?-1:1)*2048*y/w})
        near((1+(x*m[0]+z*m[8]+m[12])/w)*view.width/2,p.x)
        near((1-(y*m[5]+z*m[9]+m[13])/w)*view.height/2,p.y)
      }
    }
  }
})

test('drag uses logical distances, axis constraints, angle snapping, mirror direction and clip limits',()=>{
  const origin={x:0,y:0},from={x:50,y:0},to={x:60,y:100}
  assert.deepEqual(transformAt(clip,'move',origin,from,to,.5,true),{x:120,y:165})
  assert.deepEqual(transformAt(clip,'x',origin,from,to,.5,true),{x:140,y:-35})
  assert.deepEqual(transformAt(clip,'y',origin,from,to,.05,false),{x:120,y:1200})
  assert.equal(transformAt(clip,'rotate',origin,from,to,1,true).rotation,-60)
  assert.equal(transformAt({...clip,mirror:true},'rotate',origin,from,to,1,true).rotation,60)
  assert.equal(transformAt(clip,'scale',origin,from,{x:100,y:0},1).scale,200)
  assert.equal(transformAt(clip,'scale',origin,from,origin,1).scale,1)
})
