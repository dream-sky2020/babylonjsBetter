# 共享技能特效运行核心

入口为 `index.js`。配置工具和宿主可以直接使用 `decode`、`encode`、`createEffectPlan`，导入模块不会初始化 WebGL、WASM 或音频设备。输入绑定和脚本沿用 `core/inputs`，随机种子沿用 `core/random`。

## 宿主接入

宿主先加载 `/resources/SkillEffects/runtime/effekseer.min.js`，提供同一个 Babylon.js Engine 和 WebGL 上下文、素材目录，以及可选的 AudioContext。以下示例绘制第 35 帧。

```js
import {createBabylonEffectPlayer,decode,root} from './index.js'

const catalog=await (await fetch(root+'catalog.json')).json()
const assetMap=new Map(catalog.map(asset=>[asset.path,asset]))
const player=await createBabylonEffectPlayer({engine,gl,runtime:window.effekseer,assetMap,audio})
try {
  const plan=await player.prepareEffect(decode(toml),inputs,0,{seed:1})
  if(plan){
    player.seek(Math.min(35,plan.length-1))
    scene.render()
    player.draw({width:816,height:624,x:0,y:0,zoom:1})
  }
} finally {
  await player.dispose()
}
```

- 一个播放器对应一条时间轴和一个独立的 Effekseer 上下文。WASM 初始化按运行库对象复用，素材缓存仅在播放器内部共享。重复准备、停止或卸载都会使旧的异步准备失效，过期的 `prepareEffect` 返回 null。
- 由宿主按 60 FPS 计算绝对帧号并调用 `seek(frame)`。每次场景重绘后调用 `draw(view)`，包括暂停期间。绘制不会推进模拟。坐标原点在视口中心，Y 轴向下，宽高为逻辑像素。当前支持屏幕空间，默认参考尺寸为 816 × 624。
- 动态片段在每个有效逻辑帧计算变换。第 N 帧的缩放与旋转用于当前画面以及从 N 到 N+1 的粒子更新。跳帧和倍速仍逐帧模拟，中间帧不提交绘制。预热沿用初始变换，进入显示区间后才按片段时间采样。
- 每帧第一次绘制复用模拟结果。暂停重绘时重新读取实时输入，不推进粒子。回退时用相同种子重建粒子，若依赖随时间变化的外部变量，使用 `snapshotInputs: true` 固定输入。普通实时播放无法还原外部变量的历史值。
- 宿主在用户手势中恢复 AudioContext。播放时调用 `schedule(frame)`，以返回的音频时间为起点推进。暂停时调用 `silence()`，跳转后重新调度。未传入音频上下文时跳过音效，由宿主提供时钟。
- `stop()` 清除当前播放并保留缓存。卸载时先等待 `dispose()`，随后由宿主决定何时释放 Engine 和 AudioContext。素材目录和特效 TOML 由宿主读取，核心不挂载 DOM 面板或启动帧循环。
- 渲染入口用于 Babylon 场景渲染完成后的叠加绘制。沿用当前视口，统一保护特效绘制改动的 WebGL 状态，完成后使 Babylon 状态缓存失效。当前验证覆盖 WebGL2 默认帧缓冲区，不包含 WebGPU、多相机、其他渲染目标或三维遮挡。

## 组合式 Lab 多实例

[skill-effect 模块](../../labs/modules/shared/skill-effect/README.md) 通过 createBabylonEffectPool 共用 Effekseer 上下文、素材缓存和音频设备。pool.create() 为每个实例分配独立时间轴，使用 beginUpdate、updateHandle 和 endUpdate 只推进该实例的粒子。暂停时保留手柄，停止时只清理所属手柄和音源。先释放各时间轴，再释放资源池。独立编辑器仍使用拥有完整上下文的单播放器，以便测量素材时长和编辑时间轴。

### 统一渲染状态

组合式模块在同一个同步的 `pool.drawBatch(() => { ... })` 中按原顺序调用各播放器的 draw。批次内仅绘制此资源池的特效，不切换渲染目标或穿插宿主绘制。单播放器 draw 自动建立独立批次。首个实际绘制请求保存状态并设置相机矩阵。每个片段仍各自设置投影并执行 beginDraw、drawHandle 和 endDraw。退出最外层批次时统一清理 Babylon 缓存并恢复宿主状态，异常也执行清理。

[renderPass.js](renderPass.js) 适配当前随资源提供的 Effekseer contextStates。批次内暂时让运行库继续绑定自己的 VAO，避免关闭自动保护后改写宿主默认 VAO。WebGL1、非默认帧缓冲或缺少必要接口的运行库自动沿用逐实例路径。可在创建播放器或池时传入 `unifiedState: false` 强制使用原路径。更新运行库后需复测状态和像素一致性。

### WebGL 状态镜像

[webglStateMirror.js](webglStateMirror.js) 为支持统一状态保护的 WebGL2 播放器和资源池默认提供状态镜像。创建时获取，释放时归还。每批只在首个有效片段前将九项状态复制到本渲染器独有的快照，避免后续写入覆盖宿主的原始值。着色程序、纹理、缓冲区等其他状态仍实时读取。

创建播放器或池时传入 `stateMirror: false` 可只关闭镜像，继续使用每批一次的状态保护。`unifiedState: false` 则完全使用原有逐实例路径。安装失败时统一路径使用真实查询。镜像失效后，下一个有效批次会直接读取一次真实状态，并在跟踪方法完整时自动重新同步。空帧不读状态。共用上下文的宿主需要主动失效或重新同步时可取得一份额外引用。导入下例中的函数即可使用。

```js
const mirror = acquireWebGLStateMirror(gl)
const snapshot = {}
try {
  const state = mirror?.read(snapshot)
  // state 为空时必须继续使用原来的 WebGL 查询路径。
} finally {
  mirror?.release()
}
```

- 首次获取读取九个状态。depthMask、depthFunc、cullFace、blendFunc、blendFuncSeparate、blendEquation、blendEquationSeparate 在原方法执行后更新镜像。普通读写不调用 getParameter 或 getError。
- read() 返回独立快照，键名与 WebGL 枚举名称一致。read(out) 可复用传入的普通对象。多个使用者共享同一上下文的跟踪，各自释放，最后一次释放恢复本模块安装的方法。
- 无法安装时返回 null。上下文丢失、检测到方法被替换或参数不确定时，read() 返回 null。宿主恢复上下文后，首次有效绘制重新读取九项。也可主动调用 resync() 并检查返回值。镜像只负责这些状态，不负责重建宿主与粒子资源。
- 通过 Babylon 的 blendFuncIndexed、blendFuncSeparateIndexed、blendEquationIndexed 或 blendEquationSeparateIndexed 写入会使镜像失效。通过预先保存的方法引用、原型或多渲染目标扩展直接写入时，需调用 invalidate()，完成外部操作后再 resync()。不能保证跟踪所有写入的宿主应传入 stateMirror: false。

### 一致性与安全回退

渲染诊断开启时，首个统一批次和此后每 120 个统一批次进行一次校验，以九次真实读取直接构建当批恢复快照。空帧不占用周期。发现不一致时，当前批次使用真实状态，后续三个有效批次连续复核。三次均匹配则恢复普通镜像读取。复核期间再次偏离会使共享该上下文的渲染器持续使用实时查询，直到排除未跟踪的写入并显式调用 resync()，或释放最后一个引用后重建镜像。

关闭诊断后不启动周期校验。已触发的安全复核、失效重建和回退仍会执行。抽查无法保证每次绕过跟踪的写入都立即被发现。外部代码应使用受跟踪的入口，或在交还上下文时主动失效镜像。

### 空帧与绘制范围

播放器在推进时记录是否有进入显示区间的特效片段。音频、预热、片段间隙及播完后的空帧不提交绘制。预热期间照常推进粒子。只有首个需要提交的片段才触发状态保护、相机设置与可选的 GPU 查询，整批为空时无需清理 Babylon 缓存。

只要片段处于显示区间且实例有效，就按完整投影提交绘制。发射点在视口外时，粒子、拖尾等仍可能进入画面。由 GPU 裁剪实际几何图元。验证脚本 `verifySkillRendering.cjs` 覆盖远距离、边缘重叠和重新入画。

### 按需诊断

可向 pool.drawBatch 的第三个参数传入 [createRenderFrame()](renderDiagnostics.js) 创建的单帧计数对象。第二个参数仍是首次实际提交的回调。组合式模块在启用渲染诊断时负责重置、聚合和导出。Draw Call 统计当前上下文的 drawArrays、drawElements、drawRangeElements 及两个 WebGL2 实例化入口，不包含扩展接口或宿主在批次外的绘制。诊断期间不可在批次中穿插其他渲染器。上下文不允许覆盖方法时保留其他诊断数据，绘制调用数标记为不可用。

### 绘制缓冲的生命周期

每个 Effekseer 上下文复用一块 16 元素的 Float32Array 投影缓冲和一个空间属性对象。setProjectionMatrix 同步复制到 WASM，下一片段会覆盖缓冲。公开的 projection(view, clip) 和 clip.sample(frame) 仍返回独立结果。渲染器传入的视图及采样输出仅供本次同步绘制使用，异步读取前需自行复制。

每个动态片段保留自己的脚本作用域，采样时重置初始变换、时间和计算预算，清除上一次执行声明的局部变量和函数。暂停或回到同一帧时仍执行更新脚本，常规播放可以读取最新共享变量。调试快照沿用原有冻结策略。

## 验证

verifySkillRendering.cjs 对照逐实例、统一实时查询、统一镜像三条路径的画面、查询次数、缓存清理次数及异常后的状态。另行验证镜像失效回退与显式重新同步。在 PowerShell 设置 `$env:SKILL_EFFECT_NATIVE_GPU="1"` 后运行还会用本机渲染器对每组采集 50 帧 CPU 绘制用时。


从项目根目录执行以下命令。

```sh
node --experimental-strip-types --test core/skill-effect/*.test.mjs core/dialogue-map/sharedInputs.test.ts labs/standalone/skill-effect-editor-lab/*.test.mjs codex-tools/skillPresetStore.test.mjs
node codex-tools/runElectronVerification.mjs codex-tools/verifySkillRendering.cjs
node codex-tools/runElectronVerification.mjs codex-tools/verifySkillEditor.cjs
node codex-tools/runElectronVerification.mjs codex-tools/verifySkillSamples.cjs
```
