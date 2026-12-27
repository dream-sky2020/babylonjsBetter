import test from 'node:test'
import assert from 'node:assert/strict'
import {measureLayout} from './layout.js'

test('像素宽度固定，比例尺寸随可用区域变化，轨道名称基于时间轴宽度',()=>{
  const prefs={library:{unit:'px',value:300},inspector:{unit:'%',value:20},
    timeline:{unit:'%',value:35},labels:{unit:'%',value:10}}
  const a=measureLayout(prefs,1500,900,1500,950)
  const b=measureLayout(prefs,1800,1000,1800,1050)
  assert.deepEqual([a.left,a.right,a.sizes.timeline,a.sizes.labels],[300,300,315,120])
  assert.deepEqual([b.left,b.right,b.sizes.timeline,b.sizes.labels],[300,360,350,150])
})

test('缩小窗口时保留预览空间，放大后恢复偏好，最大化不覆盖折叠状态',()=>{
  const prefs={library:{value:410},inspector:{value:350},timeline:{value:520}}
  const narrow=measureLayout(prefs,800,600,800,650)
  assert.ok(800-narrow.left-narrow.right>=360)
  assert.ok(600-narrow.sizes.timeline>=275)
  prefs.hideLeft=true
  const full=measureLayout(prefs,1500,900,1500,950,true)
  assert.equal(full.left+full.right,0)
  const back=measureLayout(prefs,1500,900,1500,950)
  assert.deepEqual([back.left,back.right,back.sizes.library,back.sizes.timeline],[0,350,410,520])
})

test('窄屏堆叠，脚本弹窗不溢出屏幕',()=>{
  const mobile=measureLayout({scriptWidth:{value:900},scriptHeight:{value:800}},420,1600,420,720)
  assert.equal(mobile.stacked,true)
  assert.equal(mobile.left+mobile.right,0)
  assert.deepEqual([mobile.sizes.scriptWidth,mobile.sizes.scriptHeight],[380,680])
})
