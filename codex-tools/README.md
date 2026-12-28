# Codex 工具与资源处理档案

## UI Builder 与组件能力目录

[TypeScript 示例](ui-builder/example.ts) 在内存中创建带动态列表的队伍预设，直接运行只输出 JSON。使用 [Builder 入口](ui-builder/index.ts) 的 saveNewUI 新建预设，已有文件受同名保护。局部修改用 openUI 按 ID 编辑，核对 diff() 后调用 save()。保存前用 `ui.validate()` 查看问题。运行 `npm run ui:check -- <key>` 检查指定预设，`npm run test:ui-quality` 验证组件目录、Builder 和全部正式预设。

[UI 制作规范](ui-builder/README.md) 与组件查询工具只供开发使用。运行 `npm run ui:catalog` 浏览分类，附加 `-- panel label` 查看具体类型。生成目录使用 Vite 在进程内加载真实组件注册表，不监听端口。

## 技能特效编辑器

换机时从 Drive 下载整个 `SkillEffects` 文件夹并放到 `public/resources/` 下，与 `Model` 同级。确认 `public/resources/SkillEffects/` 直接包含 `catalog.json`、`CC0/`、`DreamsCircle/` 和 `runtime/` 后刷新编辑器，无需重新导入。旧工作区可将仓库根目录的 `skill-local/` 整体迁至该位置，TOML 中的相对路径无需修改。

Git 忽略该目录。Vite 默认构建会复制 public 下的文件，公开发布前检查产物，避免将原工程及样品库作为独立资源包分发。

导入脚本完成转换后调用 `compileSkillPreviews.py`。已有素材库可单独运行 `python codex-tools/compileSkillPreviews.py <Effekseer.exe路径>`。它只在临时工程中将 tktk01 的 Cure2「光追跡」星光改为加法混合，另存 `Cure2.preview.efkefc`，通过目录项的 `previewPath` 供编辑器读取。原工程、原编译文件、贴图和 TOML 的素材路径保持不变。素材测试在白、灰、棋盘格、黑四种背景下检查十个帧位的 RGB，防止重新出现暗边。

`skillSampleSources.json` 记录官方地址、归档文件名与 SHA-256。只选用 Effekseer 官网 CC0 分区的十个包，排除 Old 分区。Dreams Circle 的两个 itch.io 页面各取 Download demo 下的 SAMPLE.zip，保留压缩包内的英文手册与署名。仅抽取 VFX、SFX 及对应演示动画的时间参数，不能单独分发作者的素材。发布使用相应素材的作品时按手册分别署名 EVFX Sanctuary © Dreams Circle 和 EVFX Inventor © Dreams Circle。两款作者页面标注未使用生成式 AI。CC0 是版权授权，未逐件核实创作方式。

恢复时按清单将下载内容放进 `.asset-migration/skill-import/`，把 https://raw.githubusercontent.com/effekseer/EffekseerForWebGL/master/LICENSE 保存为该目录的 webgl-license.txt，解压 tool.zip。使用 Python 3.11 以上运行 `python codex-tools/importSkillSamples.py .asset-migration/skill-import .asset-migration/skill-import/Effekseer1.80.8Win/Tool/bin/Effekseer.exe`。原始工程保留，转换时清理 MAGICALxSPIRAL 八个工程中的无效图片引用及 NextSoft01 的 MagicWater 和 MagicFire1 中三个缺失的 WAV 引用，未补入任何声音或贴图。导入后可移除临时下载目录。

运行 `npm run build:skill-effect-test` 后执行 `npm run test:skill-effect-test-webgl`，在离线构建中验证面板操作、参数、循环、点击定位、背景和实例控制，截图保存在 node_modules/.cache/skill-effect-panel.png。开发服务启动后使用 `node codex-tools/runElectronVerification.mjs codex-tools/verifySkillEffectTestDev.cjs` 验证配置记忆和跳转编辑器，拦截配置和存档写入。

`npm run test:skill-effect-module-webgl` 使用 verifySkillEffectModule.cjs 测试组合式特效模块。它通过本地 Vite 服务和隔离的 Electron 发布构建分别读取预设，验证共享缓存、两个并发实例、宿主暂停、按组停止和卸载。构建输出位于 node_modules/.cache/skill-effect-probe。

`node codex-tools/runElectronVerification.mjs codex-tools/verifySkillRendering.cjs` 在独立 Babylon.js 场景中加载共享播放器，连续两次检查特效可见性、宿主画面恢复、视口和帧缓冲绑定。使用 WebGL2 与 SwiftShader，像素读回只用于测试。

`node codex-tools/runElectronVerification.mjs codex-tools/verifySkillSamples.cjs` 逐个载入特效、抽帧绘制并解码音频，写入 node_modules/.cache/editor-samples.json。`node codex-tools/runElectronVerification.mjs codex-tools/verifySkillEditor.cjs` 在隔离目录测试 iwai-ume 完整播放、素材拖入、同轨排列、跨轨移动、特效倍速、裁切、分割、缩放、时码定位和配置读写，截图保存到 node_modules/.cache/ 下的 editor-stage.png、editor-long.png 和 editor-tracks.png。

运行 `node codex-tools/runElectronVerification.mjs codex-tools/verifyBabylonSkills.cjs` 静音测试二维技能动画 Lab。独立 Vite 服务通过测试插件读取舞台，逐个推进 120 个特效、抽帧绘制，检查逐帧闪光强度、音效事件和运行时脚本依赖。截图保存在 `node_modules/.cache/skill2d-idle.png` 和 `skill2d-fire.png`。

运行 `node codex-tools/importMzAnimations.mjs` 从本地 RPG Maker MZ 的 newdata 恢复技能动画预览资源，支持在命令末尾指定安装目录。运行 `node codex-tools/runElectronVerification.mjs codex-tools/verifyMzAnimations.cjs` 静音检查火焰预览、全部特效加载、OGG 解码和逐帧音效参数。截图保存在 `node_modules/.cache/mz-preview.png`。本地素材不随仓库和默认构建分发。

`verifyDirectionalInteractionEditor.cjs` 在 build:dungeon-map-lab 的 file:// 产物中验证方向规则编辑：选择新方向地图，切换世界/自身参照、勾选四侧、撤销/重做与保留原模式选择，不写正式配置。通过 runElectronVerification.mjs 启动，报告/截图为 node_modules/.cache/dungeon-direction-editor.json / .png。verifyDungeonInteractionLab.cjs 同时覆盖方向地图 NPC 正侧背及实时转身、机关四侧和共享次数、后退进入来路与受阻提醒，方向截图为 dungeon-direction-debug.png。

`buildDungeonInteractionLab.mjs` 构建独立地牢交互组合页到 node_modules/.cache/dungeon-interaction-build，不复制 public。`verifyDungeonInteractionLab.cjs` 经 runElectronVerification.mjs 在隐藏 Electron 直接打开 file:// 产物，验证前方 NPC、两个蓝格的重复/单次触发、完成格步对白与同格出口仲裁、往返传送和手动切图取消对白/释放输入；另检查交互 Debug 开关、隐藏时仍可交互、已触发状态和切图数量更新，以及机关对话等待中移动、收到踏板事件后恢复、执行障碍操作及 Esc 取消等待。禁止网络请求，不写正式配置；报告/截图为 node_modules/.cache/dungeon-interaction.json / dungeon-interaction.png，交互 Debug 专用截图为 dungeon-interaction-debug.png。

`buildDialogueTestLab.mjs` 构建独立对话组合页到 node_modules/.cache/dialogue-test-build，不复制 public。`verifyDialogueTestLab.cjs` 经 runElectronVerification.mjs 在隐藏 Electron 中直接打开 file:// 产物，实际点击开始测试按钮，验证 UI 预设绑定、逐句继续、两个分支、结束/取消/重启和键盘操作；禁止网络请求，不改正式预设。报告/截图为 node_modules/.cache/dialogue-test.json / dialogue-test.png。

`verifyLabConfig.mjs` 启动独立 1185 端口和缓存，再通过 spawnElectron 运行 `verifyLabConfig.cjs`，验证每个组合式 Lab 的文件参数初始化、保存后手动刷新恢复、旧 storage 不覆盖、失败保留和 Lab 隔离；开启 HMR 并模拟文件监听事件，断言保存/重复保存不重载页面或地图。仅模拟配置写入，正式文件不变。`buildLabConfigVerification.mjs` 和 `verifyLabConfigProduction.cjs` 检查最小生产构建在 file:// 下无网络读取配置。报告为 node_modules/.cache/lab-config.json / lab-config-production.json。旧 verifyLabSettings.cjs 的正式组合页逐项记忆检查已被新配置验证取代；旧 Host 的记忆行为仍由 test:lab-settings 验证。

`verifyDungeonDataLifecycle.cjs` 经 `node codex-tools/runElectronVerification.mjs codex-tools/verifyDungeonDataLifecycle.cjs` 在隔离隐藏 Electron 中运行 `dungeonDataLifecycleVerification.html`，复用 Dungeon Agent Lab 的正式模块组合，对三张正式地图进行四轮、共十二次进入；每次推进 AI/移动后切图，检查 Agent ID、四份 Agent 领域数据、共享内存 loadId、空间占位/碰撞体、任务/业务订阅和存档条目，确认新地图无旧动作及预约。用 WeakRef 和显式 GC 检查旧 Runtime 回收，并验证 Host 销毁后的任务、内存及订阅归零。只读正式资源，拦截网络写入；报告位于 `node_modules/.cache/dungeon-data-lifecycle.json`。首次访问新资源产生的素材缓存/关联监听及有界通信日志单独记录，不与实际运行数据重复相混淆。

`buildCombatV1Lab.mjs` 通过 `npm run build:combat-v1` 构建 XP 风格独立战斗 Lab 到 `node_modules/.cache/combat-v1-build`，不复制 public。构建后通过 `runElectronVerification.mjs verifyCombatV1Lab.cjs`（完整参数为 `codex-tools/verifyCombatV1Lab.cjs`）检查真实页面攻击、治疗、额外行动、Boss/中立单步、冷却、重置与窄屏布局，报告和截图为 `node_modules/.cache/combat-v1-lab.json` / `.png`。

`verifyDungeonLifecycle.cjs` 经 `node codex-tools/runElectronVerification.mjs codex-tools/verifyDungeonLifecycle.cjs` 在真实 Dungeon Agent Lab 连续往返三张地图，比较同图多次加载后的模型、节点、材质、纹理、动画、变形登记与 Scene/显卡上下文监听数量，并断言没有已无活动模型实例的批次留在渲染场景。`dungeonLifecycleProbe.ts` 仅读取运行资源；拒绝写请求，报告为 `node_modules/.cache/dungeon-lifecycle.json`。资源数量用于排查清理遗漏，不等同于帧率基准。

`verifyMonsterDissolveLab.cjs` 经 `npm run test:monster-dissolve-webgl` 验证新增怪物消散组合页：最小装配、独立 Lab 的七项预设、当前 Host 选择、身体/线稿参数与底部临时隐藏、手动进度、恢复、领域文档不变、多对象隔离、完成和粒子清理；原视觉页不加载消散模块。使用独立内存浏览会话，拒绝写请求，报告/截图为 node_modules/.cache/monster-dissolve-lab.*。`labWorkbenchProbe.ts` 仅读取实际场景的分层材质参数与粒子状态。

`verifyMonsterVisualObjects.cjs` 经 `npm run test:monster-visual-objects-webgl` 验证正式 Monster Visual 组合页：仅一个怪物模块加既有地图加载链、四层稳定父节点、整体/分层数值与真实鼠标 Gizmo、属性选择、显隐历史、复制删除、JSON 导入校验、本机保存刷新及切图保留。阻止网络写请求，报告/截图为 node_modules/.cache/monster-visual-objects.*。原动作、工作台和场景编辑图形测试改用 `monsterVisualRuntimePage.html` 回归工具页，继续验证既有动作模块，不把动作重新装回正式视觉对象页。

`verifyLabObjectEditing.cjs` 经 `npm run test:lab-object-editing-webgl` 检查组合式 Lab 场景声明对象的公共数值框、真实 Gizmo 拖动、一笔撤销/重做、Escape 取消、切图中取消与已提交草稿恢复，以及怪物保持只读。保存测试在页面内模拟 PUT 成功/失败，核对单场景声明及重试保留，真实网络层拒绝写请求。复用 labWorkbenchProbe.ts 只读投影工具柄和检查渲染节点；报告/截图为 node_modules/.cache/lab-object-editing.*。

`verifyLabWorkbench.cjs` 经 `npm run test:lab-workbench-webgl` 在隔离隐藏 Electron 验证共享组合式工作台：真实分隔条拖动、键盘调宽及刷新恢复、模块/诊断分类、对象树与怪物选择双向联动、显隐和锁定、增删及切图后的旧节点清理，并检查既有 Dungeon 场景加载 Lab。`labWorkbenchProbe.ts` 只读获取实际 Babylon 对象状态及投影坐标。阻止写请求，报告/截图位于 node_modules/.cache/lab-workbench-*。

`buildMonsterVisualLab.mjs` 通过 `npm run build:monster-visual` 构建怪物组合式页及 11 个迁移后的独立 Lab，不复制 public。`verifyMonsterVisualLab.cjs` 经 `npm run test:monster-visual-webgl` 在隔离隐藏 Electron 中验证九个怪物模块的面板归属与公共顺序、唯一表现任务、真实 Host 集成和全部独立页面交互。monsterModuleAssemblyVerification.ts 检查七种最小模块组合的资源请求、命令隔离、参数恢复和旧存档；monsterVisualCapabilitiesVerification.ts 检查 Core 能力卸载、动作替换和异步销毁；monsterVisualPageProbe.ts 只读检查实际场景对象。阻止写请求，报告／截图在 node_modules/.cache/monster-visual-verification.*。

`verifyUiNodeCss.cjs` 经 runElectronVerification.mjs 启动隔离的本地 Vite 和隐藏 Electron，验证节点 CSS 输入、错误定位、样式隔离、清空撤销、悬停预览、只读 HTML 同步和战斗行动条的内部选择器，拦截写请求。

`verifyUiClipboard.cjs` 经 runElectronVerification.mjs 验证 UI Lab 的 Shift+方向键范围选择、过滤顺序、右键多选复制/剪切/粘贴/删除、完整子树、锁定保护、撤销重做及实际键盘快捷键；不写正式预设，报告在 node_modules/.cache/ui-clipboard-verification.json。

`uiPreviewPresetStore.ts` 为 Vite 提供 UI Lab 的同源预设 GET/PUT，将独立 JSON 和 index.json 写入 config/uiPreviewPresets；`node --experimental-strip-types --test codex-tools/uiPreviewPresetStore.test.ts` 在临时目录验证文件、索引、新建预设、非法数据拒绝及 HTTP 保存后重启读取。

启动本地 Vite 验证服务前，先检查 localhost:1184 与 127.0.0.1:1184 并复用现有服务。项目默认绑定127.0.0.1且严格占用1184；不要以另一个监听地址再开同端口实例，它们会争用依赖预构建缓存，引发504 Outdated Optimize Dep。独立端口测试服务使用独立 cacheDir；一次性服务结束后清理自身进程，保留用户正在使用的开发服务。

`npm run test:lab-clock` 验证组合式 Lab 前台计时与后台恢复策略；`verifyAgentInteractionRuntime.cjs` 另通过真实 createLab 渲染回调模拟隐藏一小时与无可见性事件的两小时休眠，检查暂停、恢复首帧不补跑及后续正常推进，结果写入既有报告 backgroundResume 字段。

同一真实 Lab 验证还覆盖超过128个合法边界时分帧与积压排空、真实无进展的诊断暂停、暂停期间继续渲染，以及点击“重新加载当前地图”恢复；报告 actionBudget 字段全部为true才通过。Core 对应回归在 dungeonActionBudget.test.ts。

- `buildDungeonMapLab.mjs`：`npm run build:dungeon-map-lab`，只构建地图数据编辑工作台到 node_modules/.cache/dungeon-map-workbench-build，不复制 public。
- `verifyDungeonMapWorkbench.cjs`：Vite 127.0.0.1:1184 启动后执行 `npm run test:dungeon-map-workbench-webgl`，验证三栏、搜索、历史、组件、批量编辑、3D、设置、调宽及布局恢复和窄屏；阻止写入正式预设，报告与截图位于 node_modules/.cache/dungeon-map-workbench-*。
- `verifyDungeonMapBrowsers.cjs`：Vite 127.0.0.1:1184 启动后 `npm run test:dungeon-map-browsers-webgl`，验证三个浏览器的独立搜索、中文组件检索、实体/组件选中联动、折叠和隐藏、真实鼠标拖拽及边缘预览、键盘分隔调节、刷新恢复、窄屏，以及场景环境 Lab 的共享拖拽回归；不提交写请求。JSON 与默认/调整后截图位于 node_modules/.cache/dungeon-map-browsers-*。
- `verifyDungeonMapPresetBaseline.cjs`：Vite 127.0.0.1:1184 启动后 `node codex-tools/runElectronVerification.mjs codex-tools/verifyDungeonMapPresetBaseline.cjs`，检查 Agent 广场无修改加载/重载不报未保存，真实编辑与撤销重做、跨预设切换和丢弃提醒保持有效；拒绝写请求，报告在 node_modules/.cache/dungeon-map-preset-baseline-verification.json。
- `verifyAgentInteractionEditor.cjs`：Vite 127.0.0.1:1184 启动后，用 runElectronVerification.mjs 执行，逐一检查长廊4个、广场10个 Agent 默认换位、可移动及碰撞配置；检查阻挡 / 换位 / 推动 / 导向选项、新建 Agent 自带换位，浏览不变脏；不提交写请求，报告位于 node_modules/.cache/agent-interaction-editor-verification.json。
- `verifyAgentInteractionRuntime.cjs`：通过同一 launcher 执行，加载 `agentInteractionVerification.html`，复用真实 dungeon-agent-lab 模块与正式地图；核对14个 Agent，验证 AI 开启时换位、慢速玩家与双方等速换位、忽略错身距离开关、相对移动推动、阻挡、移动 Agent 的共享轨道接管及静止 Agent 每片/最终图形同步；另检查推动测试预设24个可推动实体、minimal-city 场景、出生点、玩家按钮推动与画面同步。只改验证会话，JSON/PNG 输出在 node_modules/.cache/agent-interaction-runtime-verification.*；浏览器报错使验证失败。

- `buildSpatialActionsLab.mjs`：`npm run build:spatial-actions`，只构建统一空间动作页，不复制 public。
- `verifySpatialActions.cjs`：构建后 `npm run test:spatial-actions-webgl`，Electron 实测推动、完成时原子换位、单格窄道换位并截图。
- `verifySpatialInteractionEditor.cjs`：Vite 127.0.0.1:1184 启动后，用 `node codex-tools/runElectronVerification.mjs codex-tools/verifySpatialInteractionEditor.cjs` 验证地图画布 Lab 新增空间交互组件、默认阻挡及编辑换位；不保存到正式预设，JSON/PNG 位于 node_modules/.cache/。
- `verifySpatialIntegration.cjs`：Vite 127.0.0.1:1184 启动后 `npm run test:spatial-integration-webgl`，复用真实 crossroads/Agent/俯视变形与格子像素回归页。
- `benchmarkSpatialActions.mjs`：`npm run benchmark:spatial-actions`，比较 1200 物体的旧静态索引和新统一索引局部查询；这是微基准，不代表整帧性能。以上 JSON/PNG 输出在 node_modules/.cache/。

- `migrateDungeonSpatial.ts`：`npm run migrate:dungeon-spatial -- INPUT --dry-run` 审查 v2/v3 地图的空间组件转换；显式 `--output=NEW_FILE --report=NEW_FILE` 生成候选和报告，拒绝覆盖。Runtime 已支持规范化后的新组件；不批量改写正式预设或运行存档。
- `coreBoundaryAudit.ts`：边界测试的 TypeScript 语法与作用域检查，区分地图局部变量 `document` 与真实 DOM，检查相对/别名/动态 Lab 导入。

`verifyLabSettings.cjs` 经 `node codex-tools/runElectronVerification.mjs codex-tools/verifyLabSettings.cjs` 在隔离隐藏浏览器验证 Dungeon Agent Lab 的相机/移动设置、其他地牢模块接入、地图与 Agent 参数刷新，以及怪物动作面板的异步预设、颜色和数值恢复。覆盖标题菜单、连续勾选清单、顶层弹窗布局、两种计时单位、全部关闭与撤销、原生输入框右键。默认连接本地 1184，也可通过 LAB_SETTINGS_ORIGIN 指向独立验证服务。只写隔离会话的本机偏好，拦截网络写请求；报告/截图位于 `node_modules/.cache/lab-settings.json` / `.png`。

本目录集中保存 Codex 编写或维护的项目辅助工具，以及模型导入、贴图迁移的清单与验证记录。原目录名为 scripts。

- 根目录：仍由 package.json 或项目代码使用的构建、迁移与验证工具。
- shared-textures/：共享贴图加载验证页面和测试入口。
- model-assets/：按作者归档的来源、许可、导入清单、处理报告与验证页面。
- `instanceDeformationVerification.html`：开发服务中的模型硬件实例图形回归入口，验证变形、阴影、深度、绘制次数和 crossroads 实例材质编辑；结果输出到页面 `#result`。
- `sceneWarmupVerification.html`：启动开发服务后访问 `/codex-tools/sceneWarmupVerification.html`，用真实 crossroads 模型验证视野外完整预热、阴影/变形/深度及预热后浏览无新增着色器；结果输出到 `#result`。逻辑与 Loader 生命周期回归使用 `npm run test:scene-warmup`。
- `dungeonRenderVerification.html`：启动开发服务后访问 `/codex-tools/dungeonRenderVerification.html`，验证真实 dungeon-agent-lab 的静态变形缓存、同帧父变换、Debug 分块绘制数及正交/透视格子像素一致性；结果输出到 `#result`。格子逻辑回归使用 `npm run test:dungeon-grid-rendering`。
- `buildDialogueMapLab.mjs`：只构建 Dialogue Map Canvas Lab 到 node_modules/.cache/dialogue-map-build，不复制 public 资产。
- `labEntries.test.mjs` / `labNavigation.test.mjs`：通过 `npm run test:lab-entries` 检查首页分组、链接目标、组合式 Lab 构建入口和目录归属，以及 HTTP/file 首页往返、重复路径恢复、开发与预览真实服务的 404、资源和请求方法边界。
- `labNavigation.ts`：Vite 开发/预览导航中间件，只对构建入口白名单恢复重复目录，未知页面显示可返回首页的 404；配合 appType: mpa 禁止错误首页回退。
- `verifyLabNavigation.cjs`：Vite 127.0.0.1:1184 启动后 `npm run test:lab-navigation-browser`，Electron 实际点击场景环境 Lab、地图编辑器、组合式 Lab 首页往返，并验证错误地址恢复与查询参数/锚点保留。拒绝预设写入，报告在 node_modules/.cache/lab-navigation-verification.json。
- `buildDraggableLabs.mjs`：通过 `npm run build:draggable` 动态发现并构建所有可拖拽 Lab 的三个入口与三个旧地址跳转页到 node_modules/.cache/draggable-labs-build，不复制 public。
- `dialogueTextVerification.html`：通过开发服务打开，比较旧版顶部基线裁剪与新字形安全区绘制，在 8 种缩放和 DPR 1/1.25/2 下统计丢失笔画像素，并确认文字实际绘制；结果保存在页面 `#result`，passed 表示所有 24 组新绘制均无裁剪损失。

这里同时包含可执行工具与历史档案；归档不代表所有文件都已停用。修改或删除工具前，检查 package.json、Vite 配置和代码引用。

后续 Codex 工作先检查并复用现有工具。需要长期保留的新辅助工具放在本目录，说明用途及调用方式。一次性临时工具放入被 Git 忽略的 .asset-migration/，完成后清理；不要重新创建 scripts/ 或把临时工具散落到项目根目录。

- `verifyDraggableReferenceFrame.cjs`：经 runElectronVerification.mjs 在隔离隐藏浏览器验证四个 Grid Lab 的1920×1080默认参考框、输入尺寸、指针穿透、几何保持、撤销重做、显示开关和刷新恢复；仅操作验证会话的 localStorage，报告/截图位于 node_modules/.cache/draggable-reference-frame.json / .png。

- `verifyEquipmentPuckLayout.cjs`：经 runElectronVerification.mjs 验证推荐整备布局的三栏、七面板、资源条、选中对象详情、换装预览及保存后运行页；输出 node_modules/.cache/equipment-puck-recommended.json / .png。

- `verifyUiPreviewCanvasLab.cjs`：兼容入口，委托 verifyReactUiLayoutLab.cjs 验证纯 React 布局编辑器。后者通过浏览器协议禁止 getContext，断言编辑/预览均无 Canvas、真实指针选择/移动/缩放、属性同步、原生角色/装备操作、换父级、子树复制及撤销；保存请求在验证会话内模拟，不写正式预设。reactUiComponentVerification.tsx 验证 React-only 注册、hooks 状态、属性/布局/序列化以及旧绘制定义不回退。报告仍为 node_modules/.cache/ui-preview-canvas-verification.json，截图为 react-ui-layout-editor.png。
- `verifyUiPreviewWorkbench.cjs`：同一 launcher 验证 UI 工作台组件搜索、属性折叠、栏宽调整、刷新恢复、设置窗口、多选、只读浏览不变脏、窄屏侧栏和画布适配；使用独立浏览会话并拦截写请求。报告为 node_modules/.cache/ui-preview-workbench-verification.json，截图包括 ui-preview-workbench-1366.png、-1920.png、-narrow.png。

React UI 验证另覆盖玩家可视参考框的严格尺寸/鼠标穿透、负坐标节点可命中及拖回、框外空白可开始平移和框选；工作台验证同时检查参考框显隐刷新恢复且不使文档变脏。

- `verifyLimitFunctionLab.cjs`：经 runElectronVerification.mjs 在隔离隐藏浏览器验证极限函数运行页原布局、真实曲线拖动与整数 X、Puck 编辑/保存/预览、Grid 拖拽及刷新恢复、旧地址参数保留；只操作隔离会话，报告/截图位于 node_modules/.cache/limit-function-*。
