## 地牢多格实体

格子上的 spatial-attachment 记录锚点。每个 spatial-collider v2 用可选 cells 存储相对锚点的整数坐标数组，缺省为原点单格。允许负坐标、空锚点、孔洞和不连续区域。锚点须在地图内，数组不能为空，同组件内不可重复，环绕后也不可重叠。同一实体的多个组件可以重叠，各自保留响应、层掩码和四角设置，阻挡范围内部接边封角。

core/dungeon-space/dungeonCells.ts 负责坐标投影和外角，core/dungeon-spatial/spatialCells.ts 维护每格命中的组件。DungeonSpatialWorld.getOccupiedTiles 查当前覆盖，cellsAt 试算指定锚点。移动、寻路、换位、位置恢复和预约检查整片范围。推动按接触格选择堆叠目标再按实体去重，整组一起提交。交互区分锚点和命中格。移动时保持局部坐标，朝向变化不会旋转占用。

## 场景与实体共用视觉对象

core/visual-object/visualObjects.ts 采用 sceneEnvironment.types 的几何体、模型、变换节点、灯光声明。场景继续使用分类数组与带类型前缀的父 ID，实体 visual-objects v2 使用本地 id、name、kind、parentId、order。visualCollection 在运行前转换父引用，复用场景解析、层级和循环校验。core/visual-object/createVisualCollection.ts 统一构建 Babylon.js 节点、材质、模型、灯光和阴影。core/scene/createSceneEnvironment.ts 保留现有 API。createVisualObjects.ts 为实体提供 get、setEnabled、dispose，实体根不修改场景背景，场景与模型加载继续使用原有资源缓存和设备灯光预算。

地图 V2/V3 在克隆后执行 dungeonMapDocument.visualMigration.ts。V1 名称成为稳定 ID，visual-state 通过 ID 控制。位置用 position，光源使用 light.position，缩放用 scaling，几何体尺寸使用世界单位。材质颜色沿用 color，material 提供 lit/unlit、alpha、emissiveColor、backFaceCulling 和纹理。地面保留 geometry.tiledTexture。display.compensation 分 grid、position-only、none，followFacing 和 followStackPriority 独立。旧多格实体迁移为 grid 且不跟随朝向，单格默认仅位置补偿。

core/scene-environment-editor 提供通用对象创建、属性字段、VisualProperty 和 ModelBindings。tools/entity-container-editor/VisualObjectsField.tsx 连接实体容器和地图 Inspector。场景 Lab 沿用原事务，地牢实时编辑使用 LiveVisualInspector 同步可热更新的材质与灯光。地图 3D 通过 visualPreview.ts 将声明投影到 Three.js，使用共享模型贴图解析。阵列布局、动画、阴影与游戏渲染效果以 Babylon.js 运行时为准。

地图工作台 CellEditor.tsx 在格子碰撞组件中编辑局部范围。设置锚点会平移当前组件的局部坐标，实体挂载点和其他组件不变。应用后统一撤销。mapCells.ts 为观察模式和 3D 编辑提供轮廓、越界和重叠提示，允许有意堆叠。

## 地牢格子碰撞与四角通行

地牢计算单格或多格占用、边、共享点、通行角、层掩码和动作预约。位移动画的 pose 和 presentationOffset 只用于显示。spatial-collider v2 的 openCorners 按地图方向保存 northWest、northEast、southEast、southWest 四个布尔值。true 允许该侧邻格的相应角双向斜行，目标格占用仍生效。多个组件逐对应用碰撞过滤，任一匹配的启用阻挡组件封角即阻挡该路线。地图中的边和共享点单独判断。斜向换位和普通移动都检查交叉点预约。

地图 V2/V3 解析在副本上迁移旧形状，center 全开，full-tile 全关。玩家从 actor-spawn 读取四角，缺省全开。地图检查器可点角、全开、全关或反选。地图碰撞观察、通行和障碍 Debug 共用 core/dungeon-space/dungeonCorners.ts 的轮廓，每开放一角切去八分之一格。运行时不执行几何扫掠或动画防穿模。

## 堆叠推动

五个名字是 `core/dungeon-actions/pushMotion.ts` 的参数预设。运行时与地图属性面板共用 `pushPlan.ts` 的阶段轨迹和插值。未配置的值由所选预设提供，服务只修改显式传入的字段。服务编辑器可以一次填入整套预设。参数覆盖由发起和被推共用。地图对象、玩家出生和地图服务都可展开“推动运动”试播，使用空场示例（0.6 秒/格、间隙 0.45 格），不运行场景事件或碰撞查询。

- `pushApproachDistance` 限制接近距离，0 为同步起步，1 为按动画上限 0.45 格靠近。接触后等待 `pushPause` 秒，按 `pushCurve` 插值，支持 linear、easeIn、easeOut、easeInOut。
- `pushFollow` 控制是否跟进。跟进时可用 `pushFollowDelay` 延迟起步，零延迟可启用 `pushKeepContact`。不跟进时 `pushTargetSpeed` 乘以推动速度作为物体速度。
- `pushGlide` 启用逐格惯性，`pushMinSpeed` 为最低速度相对初速度的比例。原有地图的预设 ID 与速度、滑行和减速字段继续生效。

`pushMode` 配置发起者运动，`receivedPushMode` 配置实际被推目标的运动，默认继承。运动模式和推动策略独立按 `pushPriority` 仲裁，运动参数跟随运动模式胜出者。可在玩家出生、空间物体、玩家或 Agent 的 `set-push-policy` 和 `agent.configure-group` 中设置。速度倍率 `pushSpeed`、`pushContactSpeed`、`pushReleaseSpeed` 范围 0.05 到 20，默认 1。惯性总格数 `pushSlideTiles` 为 1 到 32，默认 3，含首格。`pushDeceleration` 为每格减速比例，范围 0 到 0.9，默认 0.3，默认最低保持发射速度的 15%。

- `step` 逐格靠近、推动和分离，兼容旧地图。
- `continuous` 跨格保持显示接触，每格照常做碰撞、预约和事件判定。玩家启用连续移动后长按方向，脚本可在每格完成时继续调用 Agent 命令 `push`。无法跟进时退回分段推动。
- `impulse` 原地冲击，物体以推动速度的 2.5 倍前进一格。`inertia` 在冲击后让实际目标逐格减速滑行，任一成员受阻整组停止。
- `sync` 同步推动从第一帧起让发起者和所有目标共享一格直线位移和进度，保持原有中心间距。无法跟进时沿用原地分段推动。
- 测试场东组默认同步推动。第 10 行 x=8 到 12 的机关依次复位东组并切换为同步、分段、持续、冲击、惯性。从 (11,13) 向南推动。第 12 行 x=12 恢复东组地图配置。

`agent.set-push-policy` 和 `player.set-push-policy` 可单独覆盖发起策略和优先级，Agent 还支持被推动策略。对应的 `reset-push-policy` 指令清除本次运行的覆盖。`agent.configure-group` 支持相同字段，和 `agent.reset` 一样可指定 `resetPushPolicy`。推动策略优先级与上下层顺序独立。

交互测试场西组 (3,14) 上层 A 优先级 20、底层 B 优先级 10，东组 (11,14) 上层 A 优先级 20、底层 B 优先级 40。第 12 行站上机关按 E，x=2 将西组底层调至 40，x=10 将东组底层调至 10，x=4、12 分别恢复位置与配置。第 17 行 x=6 将玩家改为 B、优先级 100，x=8 恢复玩家配置。

推动发起者在 `actor-spawn`（玩家）或 `spatial-body`（其他实体）配置 `pushStrategy`。发起者和被推动物体共用各自的 `pushPriority`（默认 0）。可推动目标的 `receivedPushStrategy` 默认为 `inherit`，此时不参与竞争。显式策略按优先级从高到低选择，同分先选目标，再按实时堆叠顺序从上到下选择。玩家移动面板可强制覆盖本次选择。未指定时使用 A（`top-only`），按实时堆叠优先级只推最上层可推动对象，存在其余阻挡者时原地发起，不产生玩家走格事件。B（`all`）要求全部阻挡者可推，统一检查每条轨迹、目标和预约后再创建一个协同动作。动作组沿用提交前撤销回原位、提交后完成剩余轨迹的规则。共格且与发起者互不阻挡的对象不参与选择。

## 地牢移动碰撞过滤

`core/dungeon-spatial/dungeonCollisionFilter.ts` 统一判断 Collider 对与 Body 对是否阻挡。实体编辑器和地图画布共用 `CollisionBitsField` 与 `config/dungeonCollisionLayers.json` 的 32 层名称，按位序保存无符号整数。地图格子碰撞在 `spatial-collider` 上配置，玩家由 `actor-spawn` 向运行时碰撞组件传入配置。省略掩码时检测全部层。两个启用的阻挡组件只要任意一方检测另一方就会阻挡。触发器不参与移动阻挡。

`DungeonSpatialWorld.shouldActorsBlock` 为移动检查、斜角、寻路、路径预约计数、移动预约、占位提交提供同一判定，连续轨迹逐对调用相同的形状过滤。目标格和交叉点可并存多份互不阻挡的预约。动作引擎按现有请求顺序处理，先确认能赢过全部冲突预约，再执行回滚。共格排序仍独立读取全部启用的占位实体。交互场南侧棋盘的红蓝球都在第 6 层，且掩码均排除了该层。地图预设用镜像往返路线控制两球，从 (5,14) 和 (9,14) 相向出发，在 (7,14) 重叠停留 3 秒后穿过彼此。玩家站在金色机关 (6,12) 按 E 触发 `agent.configure-group`，两球在中心重叠停留。站在绿色机关 (8,12) 按 E 触发 `agent.reset`，两球回到两侧恢复巡逻。两项操作均保留运行时堆叠优先级。

## Dungeon Agent 共格绘制顺序

地图组件 `agent-timing.stackPriority` 接受整数，缺省为 0，旧 `grid-agent` 迁移时保留该值。组合式 Lab 的 Agent 面板可临时覆盖或恢复地图值。`resolveDungeonAgentStackPriority` 解析当前值，移动仲裁继续使用 `priority`。

`DungeonSpatialWorld.getStackAt(tileIndex)` 从现有占位索引返回已启用实体的 ID，包含不阻挡移动的实体。结果从底到顶排列，优先级大者在上，同值按 ID 升序。`labs/modules/dungeon/dungeon-agent/dungeonStackVisual.ts` 在绘制前用同一查询排序实体模型、玩家贴图和 Agent 调试模型。保留 Babylon 的深度测试与材质渲染队列，退出共格后恢复默认排序。

在实体容器编辑器和地图画布中，`visual-objects.objects[].followStackPriority` 按对象控制模型及其子网格、球体是否跟随实体堆叠排序。缺省开启，关闭后使用常规绘制规则。点光源不参与绘制排序。

## 场景环境编辑共享层

`core/scene-environment-editor/` 为独立 Scene Environment Lab 和组合式地图场景提供场景文档、属性字段、地板检查器、预览差异与单预设保存。两个入口都使用 `SceneEnvironmentDocument`，保存时检查上次已保存的预设，冲突保留草稿。独立工作台保留多预设继承与创建历史，原字段、吸附和变换预览文件仅转导出。组合式 Lab 的 `dungeonSceneEditing.ts` 将选中节点绑定到共享检查器，`SceneDraft` 将单场景编辑转换为兼容原有变换快照的稀疏数据。地板材质可在俯视补偿下编辑。场景保存和 Lab 配置保存独立。

`core/scene/groundMaterial.ts` 负责 ground 的 geometry.tiledTexture。tileSize 表示一次重复的局部宽度，tileDepth 缺省使用相同值。偏移以纹理周期为单位，旋转以度为单位。数值调整复用纹理实例，切换源图或采样时替换地板自己的纹理。地图尺寸、角色坐标和逻辑格不参与编辑。

## 对话演出预览工作台

`core/editor-preview/` 存放分辨率列表、预览相机和背景选择器。UI 编辑器通过原入口复用背景和尺寸。对话编辑器的 `PreviewWorkspace.tsx` 负责工作台，`useArtwork.tsx` 负责图层交互，`previewArtwork.ts` 根据实际播放路径重建演出并定位写回位置。`DialogueFlowPreviewModal.tsx` 保持单一对话会话。游戏和预览共用 `dialogueVisualLayer.ts`，立绘与 CG 支持 opacity，CG 另支持 position 与 scale。模拟视口以逻辑尺寸布局，外层缩放不参与 UI 布局。

立绘 V2 的逻辑坐标、舞台、比例覆盖与增量合并见 `core/dialogue-visuals/layout.ts`，视口与对白框测量见 `viewport.ts`。前端和 Node 共用 `validate.js`，Python 规则在 `python/dialogue_rules.py`。演出帧通过 `core/dialogue-map/dialogueVisuals.ts` 继承 `visuals.stage`、角色 `layout` 和 `variants`。编辑面板见 `VisualLayoutPanel.tsx`，多屏与游戏共用布局计算。舞台命名点与队列分别由 `stage.points`、`stage.autoLayout` 定义，立绘定位点和排序由 `layout.points`、`anchorPoint`、`pivotPoint`、`order` 控制。渲染层和编辑层向 `resolveArt` 传入同一在场角色表与角色 ID，确保排序独立于图层高低。比例演示见 `config/dialogueMapPresets/layout_*_demo.json`。

预览多屏入口为 `PreviewWorkspace.tsx` 和 `PreviewComparison.tsx`。`previewScreens.ts` 将同一个 UI 上下文、逐字进度及演出帧投射到不同尺寸，`usePreviewPlayback.tsx` 管理播放时钟。`dialogueFlowPreviewSession.ts` 使用 `dialogue.runtime.ts` 的可选预览回调及 `DialogueSession.bookmark()` 保留最近 200 个可交互对白状态。快照仅供本次编辑器会话使用，游戏存档格式保持原样。

## 对话预设库

`labs/standalone/dialogue-map-canvas-lab/DialoguePresetLibrary.tsx` 管理搜索、分组、单击模式和右键操作。分类路径 `category`、标签 `tags`、描述 `description` 是可选的 V6 文档字段。分类不参与文件定位，索引和游戏引用仍使用 `presetKey`。预设编辑进入画布的草稿历史，空分类和展开状态保存在浏览器中。卡片控制台继续使用独立的选择入口。

## 对话与技能特效的公共入参

`core/inputs/definitions.js` 统一处理两端的 TOML 声明、类型校验、序列化、共享引用和按名称派生种子的随机求值。`structured.js` 解析结构化数据，`expression.js` 运行受限表达式。跨系统回归用例在 `core/dialogue-map/sharedInputs.test.ts`。

V6 对话预设使用 JSON 外层，`textVariables` 只存一份 TOML 原文，保留注释和排版。读写入口在 `core/dialogue-map/dialogueMap.ts`，`dialogueBindingsToml.ts` 调用公共模块解析声明。编辑器和运行时在内存中使用解析后的绑定。旧对象格式可读取，再保存时统一转为 TOML。

## 对话动态参数与地牢奖励

- `core/dialogue-map/dialogueParameters.ts` 编译事件参数、等待条件和动作的 `parameterScript`。会话进入节点时求值，类型检查后交给正式执行器或流程预览。事件协议目录位于 `labs/modules/shared/dialogue/dialogueRuleCatalog.ts`。
- `config/dialogueMapPresets/parameter_*_demo.json` 覆盖事件发布、等待、积分和实体库存。试炼宝箱用 Lab 共享变量累计奖励，写入后发布 `dialogue.reward.granted`。新增奖励时同步登记变量和奖池 ID。

## 对话计算与地牢试炼宝箱

- `core/random/random.js` 供特效和对话共用。对话公式、计算脚本和会话抽样分别在 `core/dialogue-map/dialogueFormula.ts`、`dialogueCalculation.ts`、`dialogueRandom.ts`。运行时由 `labs/modules/shared/dialogue/dialogue.runtime.ts` 驱动，操作说明见 [对话画布](labs/standalone/dialogue-map-canvas-lab/README.md)。
- `config/dialogueMapPresets/random_{chest,dice,sampler}_demo.json` 入口均为 `start`。`dungeon_interaction_test` 的试炼宝箱位于 (3,1)，面向按 E 打开。奖池在障碍实体的 `entity-data.toml` 字段。回归用 `npm run test:dialogue-runtime`、`npm run test:dialogue-map` 和 `npm run test:dungeon-interaction`。

## Vite 开发依赖缓存

`vite.config.ts` 中的 `isolateDevCache` 根据合并后的启动参数选择缓存。固定监听 127.0.0.1 且启用 strictPort 的开发服务按端口使用 `node_modules/.cache/vite-dev-<端口>`，默认 1184。自动选端口或其他监听地址的辅助进程使用 `vite-dev-auto-<进程 ID>`。显式指定的测试 cacheDir 保持不变。验证优先复用 1184，同一进程启动多个自动选端口的服务时应为每个实例指定不同的 cacheDir。

## 技能特效编辑器 Lab

`labs/standalone/skill-effect-editor-lab/camera.js` 统一换算工作区、游戏坐标与 Effekseer 投影，`viewport.js` 负责观察和选中，`stageTools.js` 处理手柄变换。816 × 624 是默认游戏参考框，渲染缓冲区随工作区变化。相机与辅助显示只在当前页面生效，手柄修改仍写入原有片段的 x、y、rotation、scale。操作见[特效编辑器说明](labs/standalone/skill-effect-editor-lab/README.md)。

技能特效 V2 由同目录的 `effectPlan.js` 按具名输入绑定 TOML、JSON 和标量，`effectScript.js` 使用 Acorn 解析并解释受限脚本。编辑器和 `player.prepareEffect` 共用实例生成计划，`scriptEditor.js` 管理文本草稿和临时试播输入。仅源片段、默认输入和脚本写入 TOML，V1 配置兼容。`effectRandom.js` 按播放种子派生输入、片段、实例和帧的随机序列，连续噪声按坐标采样。预览种子与锁定开关存于本地，游戏可向播放计划传入 seed。示例在 `config/skillEffects/演示示例/参数化/` 与 `config/skillEffects/演示示例/随机与噪声/`。

独立特效编辑器和预设存储共用 [core/skill-effect](core/skill-effect/README.md) 的 TOML 解析、校验和播放计划。共享播放器按宿主传入的帧号推进，在现有 Babylon.js WebGL 上下文绘制。编辑器的 `player.js` 负责创建画布引擎、背景、音频上下文和页面卸载清理。独立渲染验证入口为 `codex-tools/verifySkillRendering.cjs`。

特效编辑器的 `layout.js` 管理分栏、时间轴、轨道名称和脚本窗口尺寸，按站点将尺寸偏好和折叠状态保存在 localStorage 的 `skill-effect-editor.layout.v1`，预览最大化仅在当前页面生效。

独立特效预览的「记住预览倍速」默认开启。浏览器 localStorage 中的 `skill-effect-editor.previewRate` 记录百分数或关闭标记 `off`。关闭后从下一次预览起恢复 1×。该偏好独立于项目 TOML，不同开发端口分别保存。

TOML v1 的 `tracks.effect` 和 `tracks.sound` 分别保存各轨的启用状态，片段的 `track` 从 1 开始编号。同轨片段可首尾相接，不可重叠。旧配置加载时按类型、启用状态及空位分配轨道。拖入或移动时，目标位置被占用会顺延至下一个足够长的空位。特效的 `speed` 仍以百分数保存，界面以倍数输入；调整后按原素材范围换算入点和时长，发生冲突时保留开始时间并选择空闲轨道。音效不提供调速入口，旧配置保留已有音高。

`tracks.js` 负责时间尺、缩放、滚动、波形和拖动裁切。`timeline.js` 统一换算帧数、秒数和分:秒:帧。TOML v1 片段的 `offset` 是按时间轴帧数计的素材入点，旧文件默认为 0，`muted` 未设置时启用。总长上限为 216000 帧，缩短前需先裁切越界的片段。

`player.js` 使用固定随机种子探测特效时长，按解码长度和音高计算音频时长。独立预览不受工程长度限制，未探测到结尾时跟随实际粒子生命周期。此类素材加入时间轴时默认占用剩余时长且至少 10 秒，可手动调整。

编辑器按素材目录的 `path` 关联时间轴和 TOML，若条目另有 `previewPath`，预览时使用该副本。当前仅 tktk01 的 Cure2 使用此机制修正追踪星光的混合模式。

`backdrop.js` 在同一张不透明 WebGL 画布上先绘制纯色、棋盘格或居中铺满的背景图，再绘制可选的居中角色面片。`player.js` 接着绘制 Effekseer 粒子。背景与角色仅用于当次预览，不写入 TOML，不上传或修改图片。

开发首页「普通 Lab」下的 `labs/standalone/skill-effect-editor-lab/` 紧接两个动画对照页。编辑器使用独立 Effekseer WebGL、Babylon.js 和 Web Audio，按 60 FPS 编辑多层特效和音效。素材、原工程、许可、索引及运行库位于 `public/resources/SkillEffects/`，与 `public/resources/Model/` 一样通过 Drive 手动同步，Git 忽略整个目录。浏览器从 `/resources/SkillEffects/` 加载。素材来源及还原方式见 `codex-tools/README.md`。

`vite.config.ts` 挂载 `codex-tools/skillPresetStore.mjs`。开发接口 `GET /api/skill-effects` 列出配置，`?library=1` 递归返回真实分类和 TOML 元数据，`?name=分类/配置名` 读写 `config/skillEffects/分类/配置名.toml`，`?id=稳定ID` 按唯一 ID 读取。修改已有配置使用 If-Match 校验磁盘版本，分类通过 folder 参数管理。构建时生成 `config/skillEffects.json`，byId 将有效且唯一的配置 ID 映射到相对 config 的资源路径。编辑器及服务端共用 `timeline.js` 校验配置。TOML 引用素材相对路径，本地文件夹导入只对当前页面有效，重开页面需重新选择同名目录。项目配置随现有 config 构建流程复制，素材另行管理。

## 二维技能动画与音效 Lab（Babylon.js）

开发首页「普通 Lab」中紧邻 MZ 对照入口的 `labs/standalone/babylon-skill-animation-lab/` 使用 Babylon.js 正交相机和三层面片。点击舞台移动目标，双击居中。`core/skill-animation-2d/SkillPlayer2D.js` 在同一个 WebGL 画布上绘制 Effekseer 特效，通过 Web Audio 播放原始音效，接收左上角为原点的像素坐标。与对照页共享本地 `mz-local/` 数据及 Effekseer 库，不加载 MZ 核心或 PIXI。两个入口仅供本地开发预览。

## MZ 技能动画 Lab

开发首页「普通 Lab」中的「技能动画与音效预览 Lab」链接指向 `labs/standalone/mz-animation-lab/index.html`，在独立 iframe 中运行 MZ 的 PIXI、Effekseer、Sprite_Animation 和 AudioManager。运行 `node codex-tools/importMzAnimations.mjs` 从本机 Steam 目录恢复 `mz-local/`，也可传入 MZ 安装根目录。该目录不提交、不复制到 public 或默认构建。预览采用单个 Goblin 目标，不接入游戏战斗逻辑。

## 战斗 HUD 预设

`labs/composable/combat-ui-lab/` 装配队伍数据 `party-data`、其他队伍数据 `other-party-data`（可增删的队伍列表）和回合管理 `turn-manager`，通过 `objectTransforms: false` 关闭该页的对象变换工具。回合管理用 `turn-manager` 共享内存和检查点保存阶段、大回合数、队伍行动顺序、已行动队伍、未行动队伍、当前行动队伍和下个行动队伍，已行动与未行动队伍互斥，面板以最后一次选择为准，旧存档冲突时保留已行动。队伍选择器读取两个模块的名称和 ID，只把 ID 写入回合数据。初始行动顺序与未行动队伍按队伍列表填充。三份列表可拖动排序，已行动与未行动可跨列表拖动，Esc 取消。面板选择当前队伍或调整顺序时，按位置刷新已行动、未行动和只读的下个队伍，末位不循环。通过 `ui-runtime` 持有、显示或隐藏 `config/uiPreviewPresets/combat_turn_manager.json`，由 panel、group 与 label 组合回合、阶段、当前队伍、下个队伍和未行动队伍。行动条绑定显示用的 `turn.round`（至少两位的字符串，内存仍保存数字）、当前阶段中文名 `turn.phase`、`turn.currentTeamName`、`turn.nextTeamName` 和按未行动列表排列的 `turn.pendingTeamNames`，按 ID 查询队名。面板「下一阶段」调用 `turnFlow.ts` 手动推进，按配置顺序轮换仍存在的队伍。大回合结束后再点击才增加轮数并重置名单。

`core/ui/prefabs/战斗/` 提供战斗界面组件，`config/uiPreviewPresets/combat_hud.json` 保存战斗 HUD 基础布局。React UI Layout Lab 的 `combatPreview.ts` 只负责预览联动，不参与 `core/combat/` 的实际结算。

## Scene Environment Lab 检查器

场景工作台使用全高三栏布局。右侧 `.scene-domain` 持有对象属性、场景操作、资源统计、调试设置与数据预览。仅 `#scene-inspector` 挂载随选择更新的 React 属性面板。外层折叠状态和两个 JSON 子面板分别以 `scene-environment.panels.v1.<面板 ID>` 保存在浏览器本地，不写入预设。

## Scene Environment Lab 场景预设目录

`config/sceneEnvironmentCatalog.json` 独立维护编辑器目录。`core/presetCatalog/` 负责手动分类、前后缀匹配、未分类回退及收藏、最近使用和搜索。场景选择器复用 `core/ui/menu` 的可搜索命令菜单，保留原有选择后应用流程。目录不改变 `config/sceneEnvironmentPresets/index.json` 的路径映射或预设读写。分类维护见 `labs/standalone/scene-environment-lab/README.md`。

## 卡片控制台 Lab

对话地图编辑器和卡片控制台均可新建「文本数据」卡。V6 节点以 `text` 保存属性配置，以 `renderMode` 选择纯文本、JSON 或 TOML，以 `displayTemplate` 保存显示模板。模板中的 `{player.hp.value}` 读取嵌套属性，`{items.0.name}` 可读取数组元素，`{.}` 表示整个值。键名含点号等字符时可在占位符中使用引号包裹的 JSON Pointer，例如 `{"/a.b"}`。列表可用单独一行 `{#items}` 开始，以单独一行 `{/}` 结束，中间的每行对每个元素渲染一次。缺失字段显示 `—` 并在右侧提示路径。未配置模板的卡片继续自动显示属性。右侧的卡片布局保存在 `display.dataLayout`。读取含旧 `fieldDisplay` 的预设时会转换成模板，再保存时写入新字段。此类节点不含端口，也不参与对话编译或流程预览。

`labs/standalone/card-console-lab/` 通过首页「普通 Lab」和 Vite 多页构建进入，复用对话地图编辑工作台的卡片列表、画布、属性检查器和操作说明。F12 控制台与界面通过 `cardConsole.ts` 共享当前预设的草稿和撤销历史。独立 V6 预设库位于 `config/cardConsolePresets/`，默认示例为 `character_status`。开发版通过 `/api/card-console-presets` 读取和显式保存，打包版可载入内置预设。两个工作台都可导入和导出单份 V6 预设。

## TypeScript 命令行 Lab

`labs/standalone/terminal-lab/` 通过首页「普通 Lab」和 Vite 多页构建进入。`terminalIO.ts` 在浏览器内接收命令、执行已登记的 TypeScript 处理函数，并将文本或错误交给界面。命令历史随页面会话保留。左侧命令栏可收起，右侧 UI 容器由 uiContainer.ts 管理文本和进度条组件。add、set 和 remove 按组件 ID 操作。

## 底部像素面板

`core/ui/prefabs/基础/BottomPixelPanel.ui.tsx` 通过 UI 预制件目录接入布局编辑器。边框样式随 `bottom-pixel-panel` 节点的 `frame` 属性保存，最近邻、锐化双线性和三线性共用九宫格几何。空间不足时裁切连接边。两角放不下时省略该边段，并裁切角饰的内侧，保留素材倍率。`bottom_pixel_panel` 示例预设使用底部横向拉伸锚点；可在对象树下添加任何现有 UI 子节点。

`labs/standalone/bottom-pixel-panel-test-lab/` 是首页「普通 Lab」的测试入口，使用同一预制件和预设布局，提供缩略图切换及面板宽高调整。素材登记在 `pixelPanelFrames.ts`，覆盖 `public/resources/Panels/` 的 18 张独立图片；同目录 `atlas/` 的 9 张裁片按原图 `Pxiel Art UI borders.png` 从左到右、从上到下排列。

## 组合式 Lab 系统源码

开发环境通过顶栏「系统源码」或模块面板「源码」打开只读查看器。入口在 `labs/kit/createLab.ts` 和 `labs/kit/labUi.ts`，查看器与目录规则在 `labs/kit/sources/`。按当前执行计划列出模块和依赖，开发服务器插件 `codex-tools/labSourceViewer.ts` 提供只读 `GET /api/lab-module-sources` 目录和 `?file=` 文本，通过 Vite 的 `lab:source` 事件通知外部文件变化。标签和阅读位置按 Lab 保存在当前页面会话中。组合式模块的逻辑入口为 `*.system.ts(x)`，测试控件集中到 `*.panel.ts`，兼容旧 ID 的空入口沿用模块声明，见[模块指南](labs/modules/README.md)。

## 组合式 Lab 模块文档

[模块使用指南与文档提纲](labs/modules/README.md) 汇总已有说明，包含[对话](labs/modules/shared/dialogue/README.md)、[技能特效](labs/modules/shared/skill-effect/README.md)及两者联调步骤。

## 组合式 Lab 技能特效

技能特效测试入口为 [labs/composable/skill-effect-test-lab](labs/composable/skill-effect-test-lab/main.ts)，对应 config/labs/skill-effect-test-lab.json。独立 Lab 默认收起对象树，通过 skill-effect-stage 提供参考框和背景。[时间轴调试](labs/modules/shared/skill-effect/skillEffect.timeline.ts) 支持选中实例、按 60 帧定位和区间循环。[实例管理](labs/modules/shared/skill-effect/skillEffect.inspector.ts) 通过服务动作调用上下文区分地图、对话和面板来源。skillEffect.debug.ts 保留最近 50 条历史摘要和 8 条可复制的历史快照，副本使用独立测试组。skillEffect.keys.ts 通过 Lab 键盘路由注册调试快捷键。面板预览在创建播放计划时冻结共享入参，精确重播复用该计划。技能特效面板位于 labs/modules/shared/skill-effect/skillEffect.panel.ts，按需读入参数，通过公共服务的 skill-effect.panel 测试组播放。开发版可将 presetId 传给独立特效编辑器并直接打开对应预设。Lab 配置只持久化预设选择与倍速等模块设置，模拟参数不写回 TOML。

[WebGL 状态镜像](core/skill-effect/webglStateMirror.js) 提供按上下文共享的 acquireWebGLStateMirror，跟踪七个写入入口对应的九项深度、剔除和混合状态。renderPass.js 在统一渲染路径中默认启用，按批次保存独立快照。普通失效后按批次自动同步。开启渲染诊断后定期对照真实状态，连续偏差进入安全回退。stateMirror: false 或安装失败时直接读取。codex-tools/verifySkillRendering.cjs 验证查询次数、状态恢复与像素一致性。

[统一渲染状态](core/skill-effect/renderPass.js) 由共享播放器和特效资源池复用。组合式模块将同一帧的播放器绘制放进 pool.drawBatch，默认 WebGL2 画布共用一次状态保护和 Babylon 缓存清理，各片段保留独立投影。playback.js 跳过预热和空帧，有效片段即使发射点在视口外也照常提交绘制。状态保护与 GPU 计时延迟到首个有效提交。playback.js 按逻辑帧计算动态变换并按播放器复用采样结果，暂停重绘刷新实时输入。babylonRenderer.js 按上下文复用投影缓冲，effectPlan.js 按片段重置脚本作用域。验证入口为 codex-tools/verifySkillRendering.cjs。

[压力测试与统计](labs/modules/shared/skill-effect/skillEffect.performance.ts) 复用特效运行时和宿主时钟，按批发射、按本轮实例 ID 清理，独立于实例历史。skillEffect.performancePanel.ts 提供参数、场景 FPS、分段 CPU 耗时、会话内回归对照及 JSON 报告。core/skill-effect/renderDiagnostics.js 仅在开启渲染诊断的同步特效批次内统计 WebGL 绘制调用，renderPass.js 在退出时恢复原方法。skillEffect.gpu.ts 通过可选 WebGL2 异步计时查询单独测量特效绘制，关闭统计后释放查询。运行时通过 summary() 发布计数，避免为每次状态变化构造实例列表。

[skill-effect](labs/modules/shared/skill-effect/README.md) 注册 `LAB_SKILL_EFFECT` 服务与 `skill-effect.runtime` 共享摘要。地牢交互与对话测试 Lab 均已安装，默认不自动播放。直接获取服务需要声明 skill-effect 依赖。地图及对话的服务动作通过注册表调用 skill-effect.play 和 skill-effect.stop-group，校验见 core/skill-effect/actions.ts，共用表单位于 labs/standalone/shared/SkillEffectActionFields.tsx。模块按配置 ID 读取开发预设库或构建目录 config/skillEffects.json，复用 core/skill-effect 的播放计划与上下文资源池，使用宿主调度和场景渲染回调。运行时测试用 npm run test:skill-effect，Electron 测试用 npm run test:skill-effect-module-webgl。

## 组合式 Lab UI 展示模式

调用 `ui-runtime.open()` 时可为每个覆盖层指定 `displayMode`。默认 `fit` 保留固定设计画布与等比适应，`viewport` 以游戏视口实际宽高求解锚点，按物理像素对齐节点和像素素材。预设的设计尺寸用于编辑和保存，运行时仅替换本次绘制的画布尺寸。地牢 HUD 示例、右上小地图和底部操作提示启用 `viewport`。地牢 HUD 示例的像素底栏按视口横向伸缩。

组合式 Lab 的「对话管理」用 `dialogue.display-mode` 在等比缩放和铺满视口之间切换，默认铺满视口。播放开始时读取设置，底部对白在铺满视口时按视口宽度调整并锚定下边缘。地图角色气泡跟随角色时按气泡画布等比显示，对话地图编辑器的流程预览使用 `fit`。

UI 布局编辑器的「视图设置 → 运行时视口预览」可切换模拟尺寸及两种模式。编辑器与 `ui-runtime` 共用视口求解，模拟设置只用于预览。

## 地牢小地图 Lab

`labs/composable/dungeon-minimap-lab/` 装配 `dungeon-minimap`，默认打开 Agent 寻路测试广场。`dungeon_map_2` 的东北侧设有折角墙、U 形墙、环形墙、独立墙柱和整格墙块。模块按同一 `loadId` 读取 `dungeon.grid` 和 `dungeon.spatial-world`，切图或障碍启停时提取固定、已启用且带有已启用 `block` Collider 的格子。通行角不改变小地图拼接。UI 预设 `dungeon_minimap` 把占格数据绑定到可编辑的地牢小地图组件，从 `public/autotile_transparent.png` 取墙砖和凹角贴片，先合成 16×16 图块再整格缩放。UI Layout Lab 的预览数据直接保存在该 UI 预设中。

「模块操作」中的「地牢小地图」面板显示当前地图、格网尺寸和阻碍格数。小地图预设默认 384×384，面板可调整显示比例和显隐，也可开启「仅显示图像」隐藏外框与底色。位置可在居中与预设位置之间切换，再用横向和纵向偏移细调。「水平反转」「垂直反转」各自重排小地图的占格坐标，再按新邻接关系选砖。这些设置可保存到 Lab 配置。

`labs/standalone/dungeon-minimap-test-lab/` 是首页「普通 Lab」下的地牢小地图测试入口。16×16 棋盘用左键涂整格障碍、右键擦除，支持连续拖动。Debug 模式下左键框选矩形，复制选区 JSON 后可按选区左上角或原坐标粘贴。棋盘占格直接驱动同一个小地图组件，左侧预览支持居中、右上角和横纵偏移。底部图鉴枚举中心格周围的 256 种占用，按实际中心切片去重，展示 3×3 渲染和素材坐标，也可以把示例载入棋盘。测试数据只存在于当前页面。

## 敞顶俯视场景预设

`config/sceneEnvironmentPresets/` 目录登记停电公厕、深夜豪宅、深夜林地、夜间社区篮球场、空荡的泳池、夜晚小区楼顶和下班后的工作间。各场景复用既有 GLB。Scene Environment Lab 支持以 `?preset=<id>` 打开已登记的场景。`previewCamera` 提供 Lab 的初始正交构图，沿场景配置继承，地图与游戏相机独立读取各自的设置。

## 场景环境 Lab 临时着色预览

单模型 Inspector 可切换原材质、两档卡通、原材质加细描边、卡通加细描边及黑白漫画加细描边。`sceneEnvironmentToonPreview.ts` 将分段明暗注入受光 PBR 材质，沿用模型贴图、裁切和场景光照。共享模型材质控制器在同一事务中准备运行时效果和贴图覆盖，需要更换着色时先隔离当前硬件实例。Lab 通过对象注册句柄使用 `core/render-outline/`，场景替换时释放自身的注册。各模型的模式和描边样式随当前场景实例存活，不进入场景预设或编辑历史。

`core/render-outline/` 的 `getSceneOutline(scene)` 让各调用方按渲染对象注册网格和样式，同一场景共用 Babylon 的全分辨率编号蒙版。注册句柄支持换网格、改样式和解除注册，根节点销毁时自动注销，最后一组网格移除后释放描边层和自有深度资源。合成按编号读取各对象的线宽、颜色与笔触，使用场景深度遮挡，墨纹和毛笔线宽沿对象局部坐标变化。

`outlineRegion.ts` 按启用描边的静态网格投影包围盒和最大线宽限制屏幕合成区域，并从描边自有的深度通道排除区域外的静态网格。动画及无法可靠裁剪的视角使用全屏边界。既有场景深度通道仍由原调用方管理，局部合成保留全分辨率坐标和像素线宽。

毛笔可按模型设定最小、基准和最大线宽，按压力分段插值。平滑描边可独立开启，按轮廓边缘的像素覆盖量调整透明度，模型编号蒙版继续使用最近邻采样。

场景面板的「重新加载预设」重新读取当前场景的存储声明，继续使用现有 Scene、相机和编辑工作区。成功装载新实例后才替换声明，其他场景的草稿保留，存储基线变化时重新建立编辑历史。

组合式地牢 Lab 的顶栏由地图加载模块提供「重新加载当前地图」。它重新读取已显示地图及场景和阴影配置，沿用切图流程重建会话，在页面内保留工作区和既有运行存档。场景预设更新时，未保存的变换按修改的通道叠加到新预设。

## 地牢美术调试 Lab

`labs/composable/dungeon-art-tuning-lab/` 默认加载 `dungeon_art_tuning`。专用地图为 24×24，中心距 9×9、格面尺寸 `[8.4375, 0.5, 8.4375]`，出生点为 (12,12)。`dungeon-art-tuning-ground` 以沿格线划分的 4×4 色区覆盖 216×216 世界单位，每个色区为 6×6 格，地面高度与主角脚底对齐。地图预设声明 45° 正交俯视和 37.96875 的垂直半范围。Lab 复用既有格子与玩家调试开关、俯视相机和脚底偏移面板。出生点东侧 (13,12) 放置斜楼梯与导向障碍，可从出生格尝试向东并沿空旷的北格绕行。切到原比例后可在对象面板调整场景变换。

美术调试场包含 17 个阻挡样例。(7,8) 的四条公用边围成一个单格测试围栏，其参考墙体按默认俯视构图首尾相接。格内中心圆柱和整格方块、北东南西四条独立边、两种轴向的格间公用边、四向外缘公用边，以及四格交点的点碰撞，各有同 ID 的场景参考几何。出生格四向可通行。公用边中心按格距的一半放置，连续地面覆盖格面之间的留白。静态阻碍 Debug 读取公用点的格角位置，点标记显示在场景对象上方，并随阻挡启停改变样式。

该 Lab 将 `player-appearance.world-height` 配置为 5.625，适用于每张切入的地图。省略此项时，玩家外观按格面尺寸缩放。

「地牢格子」的 `display-mode` 在 3D 盒与 2D 格面轮廓之间切换。2D 模式每格只绘制顶面四条边，保留格缝并沿用俯视显示映射。美术调试 Lab 使用 2D 模式，未保存该字段的旧 Lab 配置沿用 3D 盒。

## 组合式地牢 Lab 玩家外观

Dungeon Overhead View Lab 和 Dungeon Interaction Lab 均装配可选 `player-appearance`，默认播放 `神彩怒放 主角 待机-Sheet.png` 和 `神彩怒放 主角 步行-Sheet.png` 的四方向动画。「玩家外观」面板可设置眨眼前的最少和最多普通待机轮数，默认 3 到 4 轮。每组随机取范围内的整数轮数，结束后接 1 轮眨眼。实际移动时播放步行，停止后重新开始待机。「玩家外观」面板可分别调整待机与步行帧率，默认 6 和 16 帧/秒，眨眼使用待机帧率。开启「移动时播放跑步动画」后，角色移动时按独立的跑步帧率（默认 16 帧/秒）循环播放步行图集中的帧，可选奇数帧、偶数帧或交叉播放（奇数帧一轮、偶数帧一轮）。步行图集按方向补偿透明留白，让步行和跑步的落脚基线对齐待机。模块读取已提交的玩家位置、朝向与出生格尺寸，沿用俯视显示映射定位脚底，在镜头方向变化时按新的屏幕方向选择图集帧。切到绑定的第一人称时隐藏精灵。精灵复用 `core/sprite` 的图集平面，默认使用三线性采样，可在「玩家外观」面板选择 2×、4×、8× 或 16× 最近邻预放大后再三线性采样，随各自 Lab 配置保存。「玩家外观」面板实时调整脚底相对格面中心的东西和南北偏移，每轴为对应格面尺寸的 −50% 到 +50%，可拖动滑块或输入小数。偏移先应用于地图坐标，再经过俯视显示映射，随各自 Lab 配置保存。

「玩家外观」的「角色图对比」显示三套神彩怒放主角图，可切换角色右侧或左侧的三行四列，或左、右、上各一组四方向帧。三套图使用相同的面片高度与贴图采样，开关和布局随 Lab 配置保存。

## 组合式 Lab 游戏画布截图

工作台顶栏的「截图」按当前 Babylon 画布的实际像素尺寸下载 PNG，文件名包含 Lab 名、画布宽高和时间。截图范围是游戏画布，HTML 视口覆盖层与工作台面板位于画布之外。

「完整画面截图」下载游戏视口的合成 PNG，包含立绘、对白、HUD 和视口内的调试提示。Electron 截取本应用内容区的视口矩形。支持区域截图的浏览器在用户选择当前 Lab 标签页后截取一帧并结束共享。工作台顶栏和侧栏在截图范围之外。

## 地图实体数据

地牢地图编辑器可为行动实体、交互点、视觉对象、空间物体和障碍添加「实体数据」组件（`entity-data`）。组件的 `text` 和 `toml` 均按多行字符串原样编辑，随地图文档保存，也参与组件差分。旧组件允许省略 `toml`，编辑器按空白显示。

## 组合式 Lab 检查点存档

战斗 UI Lab 的 `attribute-definitions` 读取 `core/combat/test-attributes.toml`，为角色属性、装备详情和仓库详情提供名称、分组、排序和显示规则，不写入队伍存档。

### UI 脚本与预览

`labs/standalone/ui-preview-canvas-lab/UiObjectTree.tsx` 共用编辑、预览及暂停状态的对象层级。编辑时读取设计文档，预览时读取 `Session.view.document` 并通过 `UiRuntimeTree` 操作临时节点。`RuntimePanel.tsx` 管理预览会话、底部模拟数据与临时属性标记。`PreviewEditStore.ts` 将原有属性编辑器和画布变换产生的修改写入当前运行树，保留绑定和实例身份。`UiReactEditor.tsx` 在预览中切换选择和交互，选择时隔离组件与脚本事件。

`core/ui-script/instances.ts` 负责运行时子树实例化、实例内引用、自动清理的 UIRefMap / UIRefList 和按键复用的动态列表。脚本用 `this.ui.instantiate(node, options)` 创建独立副本，列表用 `node.list.getByKey(key)` 查找条目。列表输入由现有节点属性中的「动态列表」配置，示例见 `runtime_demo_inventory` 和 `scripts/demos/InventorySlot.ts`。底层 `UiRuntimeTree.cloneSubtree` 仍用于纯节点操作。

`core/ui-script/` 提供标准 TypeScript 装饰器、脚本实例、节点句柄和调度。UI Document V2 的 `metadata.scripts` 存放挂载关系，每个实例有独立状态。源码位于 `config/uiPreviewPresets/scripts/`。Vite 对这个目录做装饰器转换，正式包通过模块注册表加载编译产物。开发服务器通过 `codex-tools/uiScriptStore.ts` 提供本机 `/api/ui-scripts` 文件列表、源码、类型检查与保存。运行时不从预设 JSON 执行源码。

`labs/modules/shared/ui-runtime/` 在打开覆盖层时创建脚本运行时。队伍属性、装备、库存模块提供输入和服务，选择、页签、详情与翻行由预设控制器维护。编辑器 `labs/standalone/ui-preview-canvas-lab/ScriptPanel.tsx` 使用同一个运行时，额外装载标记为 preview 的测试控制器。内置预设全部挂载普通控制器。`scripts/dialogue/` 处理对白，`scripts/save/` 管理存档面板，`scripts/combat/` 负责回合和战斗显示，`scripts/hud/` 负责地图、消息和操作提示，`scripts/shared/` 提供共享控件与布局逻辑。`scripts/demos/` 放置战斗 HUD、整备及动态示例的演示逻辑。选中节点后在右侧「节点属性」打开对应 `.logic.ts`，这些显示函数也供静态画布使用。预设根对象与「文档设置」管理预设及预览脚本。`UiPreviewWorkbench.tsx` 集成脚本属性、运行控制和底部的源码、控制台、问题与运行时视图。旧的无脚本上下文与动作回调继续可用。参见 [UI 脚本使用说明](labs/standalone/ui-preview-canvas-lab/README.md)。

战斗 UI Lab 的 `party-attributes` 使用独立预设 `party_attributes`，按选中角色 ID 调用 `LAB_PARTY_DATA.getAttributes`，按属性定义的分组、页签和顺序显示最终值。常规和战斗页签共用角色选择，切换角色保留当前页。

战斗 UI Lab 的 `character-definitions` 从 `core/combat/test-characters.toml` 读取角色模板。玩家队伍按角色 ID 初始化名称、基础属性和状态，角色名单、装备格和初始共享库存由 `test-teams.toml` 的玩家队伍指定。检查点保存角色基础值，旧角色缺少整张属性表或状态表时初始化对应表。`LAB_PARTY_DATA.getAttributes(id)` 按当前装备计算有效属性，`readAttribute` 按路径读取，缺省返回 0。

`labs/modules/shared/party-data/` 为地牢交互和战斗 UI Lab 提供玩家队伍数据。共享内存和检查点保存固定 ID `player`、名称、角色列表和 `sharedInventory`（物品键到数量的映射）。战斗 UI Lab 从 `core/combat/test-teams.toml` 初始化玩家角色及装备格，通过 `party-equipment` 装配可切换角色的装备预设。点击装备格可以从共享库存筛选并装备物品。角色用装备格 ID 保存物品键，多格装备额外保存附属格到主格的关系，更换时整件退回共享库存。战斗 UI Lab 装配 `party-inventory`，通过 `ui-runtime` 显示 `party_inventory` 固定两列五行的仓库，按一行或五行移动。首行和选中物品键由仓库模块临时维护。仓库模块从玩家队伍读取库存，通过 `item-definitions` 查询物品名称，未定义时显示物品键。`item-definitions` 直接加载 `core/combat/test-items.toml`，在 Lab 共享内存中提供物品表，不写入检查点。

`definePersistentLabData` 可从 `defaults` 对象或 `source` 的 JSON、TOML 文本声明共享数据。嵌套对象按字段补齐旧存档缺少的默认值，数组按整个列表恢复。

`labs/kit/lab-state` 继续持有模块状态登记，并为带 `labId` 的 Host 提供快速保存和 JSON 导入导出。地牢地图加载器根据存档的地图 ID、地图差分和已提交运行状态准备候选地图，准备通过后提交 LabState 和场景。玩家短动作结束后保存，活动对话会阻止存读档。使用说明见 `labs/kit/README.md`。

带 `labId` 的组合式 Lab 由 Host 接入目录和存档预设菜单。存档列表使用 React UI 预制件 `lab-save-list` 并绑定 `lab-save.model`，默认预设为 `lab_save_default`。Host 优先使用已装配的 UI Runtime，其他 Lab 在打开存档界面时按需创建同一类覆盖层。每个槽位一份检查点 JSON，并记录已累计的模拟时间、保存时间、保存次数和版本。

存档列表确认后可删除所选槽位。项目后端、Electron 和浏览器目录接口会核对当前 Lab 与存档版本，并把删除与覆盖写入串行处理。

开发版默认使用项目根目录的 `saves/<labId>/`。本机浏览器通过 `/api/lab-saves` 读写项目存档，Vite 和独立 Node.js 入口共用 `nodejs/labSaves.mjs`。手输路径限定在 `saves/` 下，外部目录通过浏览器授权访问。Vite 阻止存档静态访问，写档不触发页面热重载。Electron 正式版默认使用应用数据目录，正式网页版使用浏览器授权目录。「恢复默认」切回当前环境的默认选择。

## 地牢交互测试场

`dungeon_interaction_test` 的 (4,3) 有一个静止的可推动 Agent。从 (3,3) 向东走入其所在格，可以将它推到 (5,3)。 在 (3,3) 面向它按 E 也可以启动「对白头像」测试。对话依次展示测试图集的 14 种表情，在第二种之后插入一条无头像对白。「对白演出测试」由另一名 Agent「踏板巡逻员」触发，面向它按 E。它沿 (6,0) 到 (6,3) 巡逻，可在 (5,0) 面向东，等它在北端停下后交谈。测试依次展示气泡、顶部、居中、底部四组，每组三句，按无头像、左侧头像、右侧头像顺序排列。

地图与对话编辑器共用「传送角色」和「让角色走一格」的动作配置，地图装载器通过 `dungeon:actor-control` 公开 `actor.teleport`、`actor.move-step`。两种动作和通用「触发服务」均由地图动作执行器调用同一服务。传送检查落点碰撞、占位和预约，不产生走格事件；脚本走格等格步完成，不自动推动或换位。切图使未完成的请求失效；一次性地图规则在成功后使用。两个编辑器通过 `labs/standalone/shared/serviceCatalog.ts` 自动发现模块的 `*.service-actions.ts` 声明，复用已知服务的参数表单，对话参考地图只提供编辑选项。`labs/kit/serviceActions.ts` 将声明和模块显式提供的处理函数绑定。`dungeon-map-loader` 还提供 `actor.set-facing`、Agent 控制器和堆叠优先级的设置与恢复，以及整组配置和重置。批量变更在提交前检查成员、控制器、落点冲突与预约。

主测试场 (2,4) 按 E 将可推动 Agent 传送到 (5,3)，(3,4) 的对话台让它向东走一格；(2,5) 按 E 将玩家传送至地图东侧的 (12,5)。

## 2026-11-11：对话事件与地图动作

对话判断卡用公式复用预设的文本变量绑定，按共享内存标量求值并选择成立或不成立出口。读取旧结构化条件时转换成公式并保留连线，预览用输入的模拟值执行同一求值器。

V6 对话预设的 `textVariables` 将对白中的 `{变量名}` 绑定到共享内存 Key 和字段路径。运行时进入每句时解析标量，当前句保持快照。独立预览可输入模拟值，共享变量台对白展示实际石障计数。

对白条目使用 `label` 保存随正文显示的标签，UI 预设通过 `dialogue.label` 绑定。读取旧对白条目时沿用 `speaker` 的值，编辑器再保存时写为 `label`。旧 UI 绑定和 `dialogue.current.speaker` 路径仍可使用。

UI 预设库分别保存「底部对话 · 左侧头像」（`dialogue_test_ui`）、「底部对话 · 右侧头像」（`dialogue_portrait_right_ui`）和「底部对话 · 无头像」（`default_dialogue_ui`）。UI Lab 可以直接打开任一布局。头像版播放时按当前对白的 `portrait.side` 选择左右布局，无头像时切到全宽正文。

「居中叙事 · 无头像」（`centered_dialogue_ui`）是独立的无分支对白 UI 预设，使用居中锚定的半透明底板、正文绑定和继续按钮，UI Lab 预置碑文供编辑预览。顶部对白、居中叙事、地图角色气泡和底部对话在 UI Lab 各有无头像、左侧头像、右侧头像三份独立预设，同组模拟正文一致。逐句 `presentation` 由对白运行时选择 UI；气泡的实时角色坐标由地图动作执行器投影，锚点不可见时回退到对话指定的常规 UI。

对白行的 `visuals` 在 `DialogueSession` 内按句累计 CG 与立绘状态。`dialogueVisualLayer.ts` 在地图之上、对话 UI 之下渲染独立演出层，组合式 Lab 和对话地图编辑器共用该层。预设 `dialogue_visuals_test` 演示同屏立绘、自由坐标、前后遮挡、正背面换图和 CG 清除。

`dungeon_interaction_test` 的值班操作员沿 (11,7) 到 (11,8) 巡逻。可在 (10,7) 或 (10,8) 面向东，等它停在相邻格后按 E 打开预设 `dialogue_large_portraits_test`。第一句以半身构图同屏显示两张全身立绘，第二句拉远显示完整立绘。

对话模块在 Lab 启动时加载预设库，运行期间重复交谈复用同一份预设。开发环境优先读取 Python 接口，接口不可用时回退打包预设。刷新 Lab 后应用预设文件修改。

`dungeon_dialogue_test` 是独立的对话机制测试室。主测试场 (14,8) 按 E 进入，新地图 (1,6) 按 E 返回主场 (14,9)。共享变量台 (3,2) 用空路径读取本地图计数，并通过对话动作递增、复位及开关 (5,5) 石障。事件台 (6,2) 可发布任务事件，或等待 (7,3) 踏板并测试命中、超时和取消。两套 V6 对话预设分别维护。

地牢对话按 Key 和字段路径从当前 Lab 共享内存注册表读取标量。对话也可声明外部固定值和共享变量引用。地图交互的 inputs 绑定这些参数，玩家输入或脚本触发命中规则后将参数交给对话。引用随地图会话生效，对话正文和判断实时读值，修改引用复用共享变量动作和变化事件。返回房间纸箱 (2,1) 用 room_cardboard_box 验证开合和数量扣减。空路径读取根值，查询不申请条目，也不返回可修改的共享对象。

对话预设可为外部字符串入参选择 JSON 或 TOML。运行时启动对话时解析一次，正文和判断公式可用 `{箱子.药水.剩余数量}` 或 `{队伍.队员.0.名称}` 读取标量。预设编辑器、流程预览和地图交互入参使用多行文本编辑结构化字符串。

地图编辑器的对话入参可以绑定交互规则所属实体或指定实体的组件字段，触发交互时从当前地图文档读取。传送后的房间在 (1,0) 和 (3,0) 放置两个补给箱，共用补给对话预设。一号箱从规则所属实体读三瓶药水，二号箱从指定的箱体实体读零瓶，两个值都来自各自的 `entity-data.toml`。

房间的三个纸箱均使用固定的整格阻挡。补给对话以 `toml-input-add` 增减所绑定实体的 `entity-data.toml` 整数字段，结果最小为 0。成功后在同一轮对话中重新判断库存，切图和保存时由地图差分记录修改后的组件。

「系统与登记内存」中的 `dungeon.entity-data` 注册项按实体 ID 展示当前地图的 `text` 和 `toml`。每次查看时从运行时文档读取，切图提交后改为查看新地图。原始数据仍随地图差分保存。

登记内存还提供 `dungeon.visual-object-states`（实体视觉状态）、`dialogue.current`（播放节点和选项）、`dungeon.interaction-state` 与 `dungeon.dialogue-interaction-state`（交互消耗和触发记录），以及 `dungeon.map-deltas`（最近一次结算的差分摘要）。模块继续持有原始数据。

对话预设保存 V6，读取 V5 时将旧等待参数转为等值筛选，保留节点与连线。编辑器分别配置发布事件、等待事件、执行地图动作。对话地图的流程预览使用当前草稿的可达图与正式对话编译器、`createDialogueManager` 和 `createLabUiRuntime`，侧栏管理模拟入参、内存、事件等待和气泡锚点。对话模块通过 Lab 通信发布及一次性等待，地牢入口把地图会话和既有动作执行器交给对话运行时。等待支持移动恢复、取消和超时出口；来自其他地图会话的事件不推进当前对话。地牢交互 Lab 的 (12,9) 测试点使用 `village_gate`，可测试发布任务事件、解除石障以及 (12,8) 踏板计数达标后恢复对话。

## 2026-11-10：地图触发与动作执行拆分

`dungeon-interact-trigger` 采集主动交互，`dungeon-spatial-trigger` 采集格步与受阻，`dungeon-variable-trigger` 监听变量由不满足到满足条件的变化。三条路径共用 `dungeon-map-action-executor`，由该模块解释地图动作并调用业务能力。原 `dungeon-interaction` 保留目标仲裁、兼容配置与 Debug，传送候选沿用原地图切换流程。主测试场计数踏板第三次进入时解除 (7,4) 石障。

## 2026-11-10：地图声明共享变量

地图实体可添加可重复的 `shared-variable` 组件，声明整数、布尔值或字符串。交互模块在候选地图准备时校验声明和动作，在加载成功提交时才首次申请独立标量共享内存。变量在 Lab 运行期间保留，支持跨地图共享或按地图 ID 隔离。交互动作 `shared-variable` 使用同图声明，支持设置、整数加减、布尔翻转与显式重置。主测试场 (12,8) 有可重复计数踏板。

## 2026-11-10：Lab 共享内存数据表

「系统与共享内存」新增数据表入口，复用 Lab 全窗口工作台与共享内存字段检查器。表格按键、类型和模块检索，显示申请关系与修订号。选中条目可查看实时诊断投影，并定位到原关系图。

数据表中的「打开字段表格」切换至独立的全窗口视图。每行显示共享数据、字段路径和诊断投影的值，支持文字搜索、公式筛选和分页。公式接受 Power Query M 的 `each [key] = "..."` 行条件和原有的 `{key} == "..."` 公式，可按共享键、名称、路径、值和类型筛选。打开或点击「刷新数据」时重新采样，可通过「返回数据表」继续检查原来选中的条目。

字段表格可勾选「自动刷新」，默认每 60 个浏览器动画帧重新采样，间隔可设为至少 1 帧。覆盖层隐藏时停止采样；刷新会保留筛选和滚动位置，并在结果页数变少时调整页码。

「SQL 查询」使用当前 Lab 的字段快照作为 `shared_fields`。单条 `SELECT … FROM shared_fields [WHERE …] [GROUP BY …] [HAVING …] [ORDER BY …] [LIMIT …]` 依次筛选行、分组、筛选组、排序和限制行数，再分页显示结果。可用列为 `key`、`label`、`path`、`value` 和 `type`。聚合支持 `COUNT(*)`、`COUNT(列)`、`SUM(列)`、`AVG(列)` 和 `AS` 别名。计数基于快照表行，数值聚合仅使用数字。HAVING 可引用分组字段和聚合表达式。排序支持聚合列及其别名，可用多列和 `ASC`、`DESC`，空值排在末尾。

`SELECT DISTINCT` 按选中列的值组合去重，再排序和限行；此时 `ORDER BY` 可引用已选列或其别名。

`LIKE` 和 `NOT LIKE` 按区分大小写的文本模式筛选，`%` 匹配零个或多个字符，`_` 匹配一个字符。
`IN (...)` 和 `NOT IN (...)` 用逗号分隔的非空列表检查值是否匹配。

## 2026-11-10：Lab 服务调用与依赖诊断

Lab 模块用 `services.set` 发布服务，`get/find` 适用于声明依赖后的服务获取；`invoke` 在当前 Lab 临时调用现有服务方法，`invokeAction` 从同一次注册公开的操作中按 ID 调用。临时调用与模块自用均不创建持有关系。服务关系图默认只绘制已获取的服务，注册表保留完整列表与公开操作，独立记录显示最近 100 次临时调用。

消息、视觉状态、对话复用消息栏、视觉控制、对话服务，传送沿用地图切换请求。通用地图交互继续使用 `obstacle.set-active`，由 `dungeon:obstacle-control` 在注册时一并公开。主交互测试场的 (7,7) 和 (9,7) 分别解除、恢复 (7,4) 的石障，调用记录显示开关来源、目标和结果。

## 2026-11-10：地图实体视觉加载与状态控制

`visual-object` 格子实体通过 `visual-objects` 声明局部视觉层级、几何体、灯光或 GLB/GLTF，通过 `visual-state` 声明初始状态与本地对象开关。地图加载器在候选场景不可见期间等待视觉准备；`dungeon-entity-visual-loader` 创建、登记并释放实例，`dungeon-visual-object-control` 应用状态并提供面板测试。状态随地图实例重置，省略的开关恢复对象默认值。场景预设加载与 Debug 绘制仍各自负责。

模型项可声明正数 `scale` 统一缩放三轴，省略时使用原尺寸。缩放作用于模型根节点，各状态模型保留各自在格子内的偏移。返回房间 (2,1) 的开合纸箱两个模型均使用 5 倍缩放。

`dungeon-agent` 也可选配 `visual-objects`。模型挂在按地图会话管理的视觉根节点下，和 Agent Debug 标记共用连续移动与转向的姿态计算，并沿俯视映射更新。只有同一会话中启用的 Agent 才显示模型，Debug 标记开关独立。交互测试场的追踪守卫绑定了一个 GLB 作为样例。

交互动作 `visual-state` 通过目标实体 ID 与状态 ID 调用控制服务，支持玩家或 Agent 的进入与主动交互，可在成功后发送消息。两个交互测试地图改用独立灯实体；旧 `message.light` 数据可读，消息照常显示，点灯须改成新的视觉状态动作。

视觉状态组件可配置有序 `rotationGroups`；交互动作支持 `set/next/previous/random/shuffle`，省略操作仍使用旧式指定状态。顺序和逆序以当前状态为基准；洗牌余量按地图实例、实体和轮替组共享，跨轮避免重复，切图重置。成功提示可用 `{state}` 插入选中状态的显示名。返回房间的东侧四格和视觉控制面板可测试轮替。

传送房间扩至 22×19，入口和回程出口保留。方向对白、来路、碰撞、消息和踏板巡逻分区布置；东北侧单独铺设四色灯测试区，灯在 (19,4)，四个操作格分布在它四周。巡逻路径和场景地面随地图布局同步调整。

主交互测试场扩至 16×10。保留出生区引导与传送布局，将巡逻踏板、石障、消息感应格和方向守卫分开摆放，并同步调整巡逻路径与地面。

## 2026-11-07：方向交互规则

移动受阻规则统一使用 `move-attempt` 和移动者／实际阻挡者筛选。`movementPhase: contact` 在玩家通行检查后、换位／推动决定前选一条规则接管；`blocked` 仅通知确认失败，允许多个消息规则响应。玩家接管、开始换位／推动、确认受阻或仲裁未通过共享尝试 ID，Agent 报告确认受阻或仲裁失败。调试面板按玩家和 Agent 分开显示最近结果。旧规则可省略阶段，仍按原用途解析。

交互 event v2 区分接收规则与 `ruleKind: action`。行动规则监听真实移动受阻，独立匹配移动者和实际阻挡者，支持任意实体、本实体、指定 ID。同一次事件可由多条行动规则响应，消息走原视口消息栏。玩家的行动规则保存在 Lab 配置，切图继续使用。主测试场追踪守卫改用零停止距离的既有路径追踪，在实际被玩家挡住时提示。旧 `approach-player` 地图规则在 V2/V3 读取时迁移，旧接收规则沿用原行为。

交互 Lab 默认启用 Agent Controller。主测试场扩为 13×8 并加入房间的六个 Agent，房间扩为 9×8。两张图的三个演示 Agent 共用往返巡逻配置；巡逻控制器可在指定巡逻点按当前朝向发出主动交互或向前尝试一步。踏板、石障和主动检查的消息每轮均可触发，方向对白用守卫保持定点。

交互请求携带 `actorId`，event v2 的 `actorScope` 支持仅玩家、仅 Agent 或两者，旧规则默认仅玩家。Agent Runtime 发布格步完成、真实实体阻挡和显式主动命令，Lab 用地图会话 ID 隔离旧事件。Agent 的结果通过消息 provider 执行，绕开玩家对白与传送的锁。受阻消息只使用移动检查确认的实体 ID，预约失败与回退不触发。新增 `interact-forward` 一次性控制器和 Agent 面板主动交互按钮。房间演示包含 Agent 专用北向踏板、石障与主动检查，踏板消息可同时点亮本地图的机关灯。

交互 event v2 的 `message` 动作复用方向匹配、优先级和一次性消耗范围。`dungeon-interaction` 调用 `labs/modules/shared/message-bar/` 的 `LAB_MESSAGE_BAR` 服务。共享模块负责队列（默认 3 秒、最多 4 条），通过 `ui-runtime` 加载 Lab 配置 `message-bar.ui-preset` 指定的 UI（默认 `config/uiPreviewPresets/message_bar_default.json`），把 `message-bar.items` 绑定给「消息列表」预制件。覆盖层贴视口左上角并透传输入；切图只清理地牢消息。传送房间 (7,5) 可验证进入时显示消息。

event v2 兼容扩展 ruleName、directionSpace（any/world/target-local）、worldSides/localSides 和 onceScope（rule/entity）。一个实体继续使用多条 event，旧数据缺省任意方向、各规则独立计次。Core interaction-control.find/explain 共用位置、遮挡和方向判定；方向明确的规则只压制同实体、同搜索位置的通用后备，跨实体和传送仍沿用原优先级与冲突报错。一次性消耗先选方向规则再过滤，已消费的明确规则不会意外触发后备。

Loader 从当前 Agent 系统读取逻辑朝向和转向忙碌状态，静态空间物体读取 Body 朝向；无 Body 的固定实体可挂 grid-facing。相机和模型旋转不参与判断；enter 使用实际 from→to 来路，PlayerStep 增加可选 movementDirection 以区分只有两列/两行循环地图的同起终点双向移动；旧来源仍按拓扑推断。支持循环接缝，45° 边界归顺时针侧。event 新增 move-attempt 对白，仍走原受阻入口。Python 与 TS 同步校验结构，编辑允许草稿，缺朝向等完整性问题在执行准备阶段拒绝。

地图编辑器和容器编辑器共用 InteractionDirectionPicker 四侧多选控件，切换参照保留另一组编辑值；保存/撤销沿用文档所有权。交互 Debug 可选方向标签、正面箭头和面板判定原因，仍使用原生 HTML 文字。新增 dungeon_direction_test（NPC 正侧背、固定机关四侧、东西共享一次、进入来路与受阻提醒），可在原 Lab 地图预设中选择；原测试地图保留。新增 core 方向回归与隐藏 Electron 编辑器验证 verifyDirectionalInteractionEditor.cjs，原交互页面验证扩展真实转身、后退进入和次数共享。

## 2026-11-06：统一地牢交互与 NPC / 地块对话

交互 Debug 的地块着色与标签独立开关，名称、触发方式、交互类型、状态可选。标签改用 LabViewportManager 的透传 HTML 层，原生 13px 文字每渲染帧跟随三维锚点投影，不再生成文字纹理或平面；同格标签按实际高度以 4px 间距叠放。关闭/切图清理标签，卸载移除投影订阅及视口层。轮廓保留三维显示与 overhead 变换，配置仍归 dungeon-interaction。

交互模块新增“显示交互实体 Debug”，对应 dungeon-interaction.debug-entities，默认关闭，仅本测试 Lab 文件显式开启。Core interaction-control.describe 返回复制的挂载/当前位置/启停/触发方式描述，Router 从执行器只读查询 once 消耗，不暴露 Runtime。Lab 的 dungeonInteractionDebug.ts 独立持有轮廓、标签和材质：蓝色主动对话、橙色进入、紫色传送、灰色禁用或本次已触发；NPC 底框与标签锚点使用当前逻辑格中心，边用窄条，叠放标签分层。仅开启时按 20Hz 更新描述，接入 overhead 显示变换，关闭/切图/卸载释放资源；显示失败只影响 Debug 摘要。原测试场景三块手工彩色地面已移除，以真实交互定义自动生成提示，既有格子/出口 Debug 开关独立保留。

测试场景有两个独立蓝格：(1,2) 出生格可重复调查，新增 (0,2) 蓝格开启 once、每次进入地图仅调查一次；两者使用各自的对白入口与场景名称说明，离开地图再进入后单次格重置。

新增 core/dungeon-interaction（无 DOM/Lab 的仲裁、当前空间查询与执行校验）、dungeon-interaction 模块（唯一按键/完成格步 order 100/受阻尝试入口）和可选 dungeon-dialogue-interaction 适配模块（调用 LAB_DIALOGUE）。Loader 提供 interaction-control。动态目标读取当前空间权威位置，移动/禁用目标被排除并保留墙体遮挡。一次触发只执行一个动作，最高同优先级/位置并列时报错，异步互斥和 loadId 防止跨地图串用。

地图仍磁盘 V3 / Runtime V2，原 event 升级组件 v2；旧 v1 无损升级 legacy，不自动执行。新增无碰撞 interaction-point，NPC 沿用 dungeon-agent 附加 event。编辑允许草稿，执行前严格检查当前地图必填项、位置及对话/入口/UI 引用；Python interaction_schema 校验保存结构。once 只在当前地图 Session 内记录，不混入地图或永久存档。

原 dungeon-transition 改为出口候选提供者，不再重复监听 E/格步/受阻；目标和 triggers 仍由 dungeon-exit 唯一定义，运行开关读取 LabConfig。格步顺序为统一交互 100 → Agent 200，命中停止后续续步规则。独立 dungeon-interaction-lab、两张测试地图和无外部资源的场景已登记首页/Vite/config，仅该新 Lab 安装对话适配器。说明和验证见 labs/modules/dungeon/dungeon-interaction/README.md。保存配置不重载；测试构建仍包含工作台，不是完成裁剪的发行包。

## 2026-11-06：独立对话管理模块与测试组合页

对话 UI 兼容规则由 `core/dialogue-preview/dialogueUiCompatibility.ts` 提供。需要可见正文绑定 `dialogue.text`，入口可达选项时还需可见的 `dialogue-actions` 绑定 `dialogue.choices`。Lab 面板、地图与容器编辑器选择时显示不兼容原因，UI 编辑器显示绑定提示，播放前对实际加载的 UI 文档再验证。旧默认 UI 补上正文和姓名绑定，适用于纯对白入口。

新增 shared/dialogue 模块，依赖已有 ui-runtime，提供 LAB_DIALOGUE 的 start/next/choose/cancel 与只读状态服务。dialogue.runtime.ts 与测试面板独立，运行参数在 setup 开始注册到 LabConfig，不读取控件。预设仓库和编译器只在适配层加载/编译；core/dialogue-runtime/DialogueSession.ts 只推进编译快照的对白与选项，不依赖 DOM/Lab。当前明确拒绝可达条件/事件节点；NPC 与地块由独立交互适配器接入，道具和剧情事件未接；不自动跳过不支持的剧情。

新组合页 dialogue-test-lab 只装配 ui-runtime + dialogue，对应独立 Lab 配置、dialogue_test 对话和 dialogue_test_ui 界面预设；原默认对话 UI 与 village_gate 保留。可在面板选择入口后点击开始，逐句推进、选择、结束、取消并重新开始。UI 通过姓名/正文/选项/可继续的平面绑定读取状态，新 React 预制件 DialogueActions.ui.tsx 显示动态选项。对话占用视口输入与键盘锁，关闭/错误/卸载均释放；播放中改配置只影响下次开始，保存不重载。首页与 Vite 登记独立入口。职责与验证见 labs/modules/shared/dialogue/README.md。

## 2026-11-06：保存 Lab 配置不重新加载

Lab 配置保存只校验编辑值并写入当前运行配置快照，不再从控件重新采集参数。LabConfig 区分 values/status 通知，保存回执只更新保存基线和工具栏，不触发面板 apply。Vite 的 post hotUpdate 排除 config/labs 目录及文件的 update/create/delete，避免 Python 原子写入引发整页刷新。真实页面验证启用 HMR，通过只读模拟的 watcher 事件检查保存、重复保存后页面标识和地图 activeLoadId 不变；不写正式配置。其余模块的运行时直接读取控件仍属于后续解耦范围，本次不将兼容接入描述为完成全部解耦。

## 2026-11-05：每个组合式 Lab 独立文件配置（第一阶段）

13 个正式组合页显式声明稳定 labId，对应 config/labs/<labId>.json；不新增独立游戏方案层。Host 在 Engine/setup 前通过 Python 读取并校验文件，生产通过打包的 JSON 模块读取。LabConfig 不依赖 DOM/storage/网络，提供字段注册、更新、订阅、快照和保存基线；玩家移动的动作与输入参数已改为读取独立配置对象。其他已登记字段由 LabConfigBinding 在 initialState 后、start 前应用，面板修改实时同步派生状态。旧本机参数不自动覆盖文件，可显式导入；布局和领域文档/存档保留原所有权。Dungeon Agent 的原始俯视和跟随区域初值迁入其 JSON。

Python 新增 /api/lab-configs/<labId> GET/PUT，结构/版本/ID 校验、内容版本冲突检查和临时文件替换；开发需重启旧后端。顶部保存入口支持未保存提示、错误和保存期间继续编辑。空正交范围明确使用 null 表示自动构图。

配置加载和兼容接入不代表所有旧模块都能无面板发布：常规构建仍包含编辑器、其他页面和整库资源。runtime/panel 全面拆分、无工作台 Host 和按目标 Lab 裁剪发行包属于下一阶段，不能用隐藏面板代替。范围、调用方式和验证见 docs/composable-lab-config.md；test:lab-config、test:lab-config-webgl、最小 file:// 生产构建验证和 Python test_lab_configs 覆盖本阶段。

## 2026-11-04：逐项记忆覆盖组合式 Lab 模块面板

对象树的视口选中偏好按页面、场景预设和对象 ID 保存在本机。地图场景卸载时保留记录，切回场景或刷新后按 ID 恢复。怪物对象删除时继续清理对应偏好。

沿用 `labs/kit/settings` 的逐项规则，接入地牢、怪物模块和公共相机／键盘面板中有可恢复设置的面板。旧自动保存开关迁移到统一规则并保持默认记住；新增项默认由用户选择。按页面隔离，初始快照之后恢复。异步地图或资源选项先记录稳定 ID，资源就绪后确认有效选项；显示和动作参数同步到模块自身状态。恢复不执行移动、动作播放、对象创建或写入预设。只读面板、一次性操作、当前对象属性及播放进度保留原有管理方式。

设置支持结构化规则列表和显式捕获非输入事件产生的设置变化。`typecheck:lab-settings` 覆盖模块目录，`verifyLabSettings.cjs` 检查地牢、怪物面板接入、刷新恢复和资源选项；测试不写网络预设。

## 2026-11-03：模块面板逐项记住设置

`labs/kit/settings/` 提供按页面 pathname 隔离的本机设置存储与公共面板管理器。模块通过 `LabUi.registerSettings` 显式登记稳定字段标识、读写、校验及推荐保存规则；不扫描控件或按标签文字存档。第一版接入 `player-movement` 与 `dungeon-player-camera`，标题右键和「⋯」提供逐项清单、全部记住/不记住、推荐规则及单步撤销；字段标签右键提供单项规则与默认值恢复，输入框保留原生编辑菜单。清单使用顶层 Popover，打开时借用 Host 键盘锁，关闭或销毁时释放。

存储键为 `babylonjsBetter:lab-settings:${pathname}` v1；规则与有效值一起保存，关闭记住删除该字段值但不改变当前值。仅既有自动保存的开关默认记住，并兼容读取旧 `lab-ui` 开关记录；其余由用户选择。Host 在 initial LabState 恢复后、模块 start 前批量应用本机覆盖；随后显式导入 Snapshot 仍优先。移动计时模式与两种单位各自的值分别登记，数值按单位成组校验恢复；按钮、运行状态、玩家坐标及对象属性不接入。不改变地图、预设及 LabState 导入导出的所有权。

`test:lab-settings` 验证存储隔离、无效值、迁移、关闭保存、批量撤销与清理；`typecheck:lab-settings` 检查公共机制和两个接入模块；`codex-tools/verifyLabSettings.cjs` 在隔离隐藏 Electron 中验证实际 Dungeon Agent 页面、刷新、计时模式、顶层弹窗与右键入口，报告/截图位于 `node_modules/.cache/lab-settings.json` / `.png`。

## 2026-11-03：切图安全落点与角色重叠脱离

`core/dungeon-player-spawn/dungeonPlayerArrival.ts` 在 Loader 恢复存档、应用入口及完成所有系统准备后、发布目标场景前决定玩家落点。原位安全则保持；否则按入口朝向优先、固定顺序在三步范围内搜索静态可达的安全空格，遵守墙体、空间碰撞和地图循环拓扑，回退候选避开格子传送出口。无附近空位时保留静态合法的入口；静态落点完全不合法则拒绝提交候选场景。

`DungeonSpatialWorld` 持有仅当前 Session 有效的角色对重叠豁免；只捕获同格且实际碰撞的玩家/Agent，对墙体和其他对象不生效。`DungeonActionEngine` 的普通移动、推移和换位轨迹共用脱离检查，目标占位和预约仍严格执行；双方逻辑占位和实际形状分离后清理，取消动作允许回退到原重叠位置，删除角色时清理。不写入地图、预设或运行时存档。

验证位于 `core/dungeon-spatial/dungeonPlayerArrival.test.ts`，Loader 的 `dungeonMapLoaderWarmup.test.mjs` 同时验证入口被 Agent 占据时在发布/预热前完成落点修正。

## 2026-11-01：XP 独立战斗 Lab 与行动数据简化

新增 `labs/standalone/combat-v1-lab/`，采用 XP 桌面/窗口风格，复用 v1 状态、阶段、角色、技能限制与技能结算，Lab 持有样例、接口适配、扣行动、简单非我方决策和伤害/治疗来源记录生成。提供普通攻击、火焰、治疗、一次性振奋额外行动、Boss 两次行动、中立自疗、手动阶段结束、非我方单步、战斗结果与统计。根首页和 Vite 登记独立入口，不修改旧 Press Turn。

按用户要求移除 `core/combat_v1/actions/`；角色内联 `actions: { normal, extra }` 和 `actionDefinition: { normalActionsPerTurn }`，由 battleFlow 直接校验并分配行动，不再保留 ActionBudget 或独立操作函数。本条取代旧行动目录记录。test:combat-v1 包含 Lab 结算测试；typecheck:combat-v1 与 build:combat-v1 提供专项检查，verifyCombatV1Lab.cjs 在隐藏隔离 Electron 中验证构建产物交互与响应布局。

## 2026-11-01：简易战斗状态与阶段流程

`core/combat_v1/battleState.ts` 保存参战角色、轮数、阶段、生命周期、结果和结算记录，创建时校验角色 ID，记录提交整批校验战斗/阶段/目标和重复 ID。`battleFlow.ts` 显式开始、结束阶段、查询可行动角色和检查/提交结果，当前阶段按角色配置分配正常行动、清空额外行动；敌人与中立同属非我方。默认歼灭胜负忽略中立，可注入行动条件和胜负规则；阶段尚有行动时须显式提前结束。所有写入返回独立状态，不自动推进冷却或状态、选择技能、生成记录或接入 Press Turn。test:combat-v1 覆盖循环、Boss、额外行动、胜负、记录隔离与规则替换。

## 2026-11-01：伤害与治疗来源记录定义

`core/combat_v1/records/` 新增效果来源快照、伤害/治疗记录及可按 type 区分的联合类型，由 v1 统一入口导出。记录区分直接角色、战绩归属角色和用户，包含战斗、轮数、阶段、行动及父记录关联，并分别保存护盾伤害、实际生命伤害、过量伤害、有效治疗与过量治疗。仅增加数据定义和统计约定，不接入结算算法、Press Turn 或自动战绩汇总。

## 2026-11-01：v1 两阶段回合与角色定义

`core/combat_v1/turns/` 定义我方 ally → 非我方 nonAlly → 下一轮我方的显式阶段切换；enemy 与 neutral 均归非我方阶段，内部排序仍由用户控制。`characters/` 新增 CombatCharacter、CharacterDefinition 与隔离实例工厂，集中记录阵营、当前属性、状态、正常/额外行动、技能限制和装备。创建不自动发放行动，阶段切换不自动递减冷却/状态。整备的 Actor 和旧 Press Turn 的 Unit 保留，尚未迁移其流程与效果适配。test:combat-v1 新增阶段和角色隔离检查。

## 2026-11-01：技能可变使用限制

`SkillAction.usageLimits` 统一资源消耗、行动消耗、冷却时长/剩余冷却及次数上限/剩余次数，替代技能原顶层 `cost` 和 `turnCost`。`skills/usageLimits.ts` 提供校验、深拷贝、成功使用结算、显式冷却推进和次数恢复。限制实例由角色＋技能＋使用场景分别持有，可直接修改；`resolveSkillUse` 接受当前实例并返回更新数据，失败不修改输入。仓库演示按技能和场景保存当前角色的限制，重置时清除；样例、展示和旧测试迁移。冷却边界、次数恢复条件及 Press Turn 流程仍由用户控制。

## 2026-11-01：角色正常行动与额外行动定义

`core/combat_v1/actions/` 提供角色独立的正常/额外行动预算。普通角色默认每回合 1 次正常行动，Boss 可配置多次；调用方显式开始角色回合、授予额外行动和选择扣减池。开始角色回合时额外行动归零，获取条件、执行顺序、回合结束及旧 `turnCost` 的适配仍由用户战斗流程决定，不接入 Press Turn。`test:combat-v1` 覆盖新行动规则与原 Core 回归。

## 2026-11-01：第一版战斗规则目录归并

原 `core/combat/` 与 `core/items/` 合并到 `core/combat_v1/`，内部按 `attributes/`、`items/`、`skills/`、`effects/` 分类，根 `index.ts` 提供统一入口。原 `items/skills.ts` 和 `items/usage.ts` 分别迁入技能与共享效果目录；保持原有数据定义和计算行为，更新整备、仓库、共享样例数据与测试命令的引用。

样例数据仍由 `labs/data/` 持有。Press Turn 与 Clash 的战斗流程保持原样，Press Turn 后续逻辑由用户手写。本条取代下方历史记录中的旧目录位置。

## 2026-10-29：地牢切图模型实例源清理

`core/model/prefab/modelLightBudget.ts` 按 WebGL 2 顶点、片元 uniform 块和绑定点的最小上限为每个材质预留 4 个非灯光块。glTF 加载器会自动提高全场材质灯光数，模型缓存加载完成时对场景与容器材质应用该预算。WebGPU 和未使用 UBO 的引擎沿用原配置。

`core/model/prefab/modelPrefabCache.ts` 在预制体最后一个活动实例释放后销毁该预制体的硬件实例批次，从当前 Scene 移除隐藏源 Mesh 与独立材质；脱离 Scene 的原始资源容器继续缓存以便返回地图时复用。`modelInstanceBatch.ts` 同时释放批次 AssetContainer 的上下文恢复监听，并显式移除 Babylon 9.11 构造时添加、dispose 未移除的 Scene 销毁监听，避免容器闭包残留。并存的新旧地图仍通过活动引用计数共享批次。

`test:deformation` 覆盖批次反复创建/释放及两类监听恢复基线；`codex-tools/verifyDungeonLifecycle.cjs` 在真实 Dungeon Agent Lab 往返三张地图检查资源与监听稳定，报告位于 `node_modules/.cache/dungeon-lifecycle.json`。

## 2026-10-29：Dungeon 俯视相机跟随区域

`dungeon-player-camera` 增加可配置的显示坐标 X/Z 跟随区域与非拾取 Debug 线框，区域内不移动相机，越界只跟随超出部分；切图或切换俯视重置中心。设置以 `follow-area` 注册到 LabState；Dungeon Agent Lab 初始启用 8×8，其他 Lab 默认关闭。空间计算位于 `core/dungeon-view/dungeonCameraDeadZone.ts`，不改变玩家模拟。

## 2026-10-27：Monster Dissolve 组合式测试页

新增 `labs/composable/monster-dissolve-lab/`，选择 dungeon-config 场景加载链、monster-visual-objects 与 monster-dissolve-preview；保留原 Monster Visual 和独立怪物消散 Lab。首页、Vite 与怪物专项构建登记新入口，无战场、编队、玩家、AI 或其他动作模块。

视觉对象模块在 setup 提供稳定 `monster.visual-objects` 服务：读取 Host 当前选择、查询对象的分层渲染目标、订阅结构/选择变化；目标提供 revision、逐层消散和临时隐藏，不开放领域文档写入。LabObjectScope 新增只读 getSelected/subscribe。Core createLayeredMonster 增加 setLayerDissolve，原整体 setDissolve/setNoiseErode 保留。资源重载或文档恢复更新 revision，消散模块自动清理旧预览。

monster-dissolve-preview 只读加载 monsterDissolvePresets.json，开发时读取同名 API；库为空时按独立 Lab 规则回退 spriteAshPresets.json。复用 createSpriteNoiseErodeOptions 与 createSpriteDeathParticles，逐实例记录临时进度；仅身体和线稿接收消散，底部填充/边框直接临时隐藏。恢复按领域文档还原显隐；换外观、删除对象、恢复文档和卸载清理粒子。Host presentation/210 推进，暂停冻结粒子；只保存所选预设，不保存播放状态或写预设库。新页面怪物文档本机存储按 pathname 隔离，原视觉页仍沿用原键。

test:monster-dissolve 检查分层限制、独立生命周期和清理；test:monster-dissolve-webgl 验证实际页面的七个现有预设、选中播放、进度、恢复、文档不变、对象独立与粒子释放，并确认原视觉页不装配消散模块。报告/截图为 node_modules/.cache/monster-dissolve-lab.*。

## 2026-10-27：Monster Visual 视觉对象编辑

`labs/composable/monster-visual-lab/main.ts` 仅选择 dungeon-config 场景加载链与一个无依赖的 monster-visual-objects 模块，不装配旧战场、编队网格、距离条纹规则及移动/攻击/受击/死亡。页面直接导入新模块，避免通过旧怪物 catalog 引入动作模块。旧模块和独立 Lab 保留各自用途。

`labs/modules/monster/monster-visual-objects/` 持有实例文档、资源读取、增删复制、领域属性、DocumentHistory、LabState 与显式本机保存/JSON 导入导出。MonsterVisualObjects 直接复用 createLayeredMonster；外层根节点保存整体变换，渲染根节点保留外观内部大小/偏移，每层独立父节点保存局部变换。Core 新增可选 layerParents/getLayerNode，父节点在资源重载时保留，旧调用默认不变。无 MonsterVisualRuntime 或战场依赖；调度仅推进材质时间。

公共 LabObject 增加模块属性挂载接口 mountInspector 与可选领域 setVisible，Host 负责挂载/清理，显隐和变换都由怪物模块写入文档及历史；不修改共享外观预设。保存到本机使用 monster-visual-objects.document.v1，刷新恢复；未点保存的会话修改通过 LabState 或对象 JSON 导出。旧战场 LabState 不隐式转换成视觉对象文档。

test:monster-visual-objects 检查整体/图层事务、稳定节点、预设隔离、显隐历史、恢复取消及销毁；test:monster-visual-objects-webgl 验证正式页面最小装配、真实四层渲染、Gizmo/数值、属性、导入校验与本机保存恢复、切图保留。旧动作装配的回归页迁至 codex-tools/monsterVisualRuntimePage.html，供既有图形测试使用。

## 2026-10-27：组合式 Lab 场景变换编辑

Host 通过 `labs/kit/objects/LabObjectEditor.ts` 借用唯一 Scene 创建 SceneEditor，复用原对象树与稳定选择 ID。对象可声明 `edit` 能力（明确 target、channels、spaces、事务回调及领域 history）；Host 只负责 Gizmo、公共数值面板、取消、相机/键盘输入仲裁以及撤销/重做/保存入口。Core SceneEditor 增加可关闭自身拾取、节点观察和键盘绑定的选项，避免双重控制；默认调用方行为保持兼容。提交同步应用领域数据，异步持久化单独走 history.save，失败保留草稿。未声明能力的怪物及原始渲染节点仍只读。

`dungeon-map-loader/dungeonSceneEditing.ts` 按环境 presetKey 持有独立变换草稿和 DocumentHistory，绑定当前场景声明对象与灯光代理；几何体/模型/空节点开放三种变换，灯光仅位置。预览不写草稿，提交一笔历史，取消恢复权威值；切图保留已提交草稿，重建后重新同步，未完成编辑取消。俯视比例补偿期间只读，视图切换先取消编辑。草稿以模块自己的 scene-transforms 条目进入 LabState，不修改共享资源库或逻辑地图。保存沿用既有单场景 PUT，保留继承声明，检测其他页面已修改的源预设；静态构建导出 JSON。`core/scene/sceneEnvironment.transforms.ts` 提供共享的声明变换读写，独立 Scene Environment Lab 复用同一数据更新函数。

验证：`test:lab-workbench` 包含 Host/领域草稿事务集成；`test:lab-object-editing-webgl` 验证真实页面数值输入、Gizmo、历史、取消、切图及模拟保存失败/重试，禁止真实预设写请求。报告/截图在 node_modules/.cache/lab-object-editing.*。

## 2026-10-27：组合式 Lab 共享工作台与对象树

`labs/kit/workbench/LabWorkbench.ts` 接管 createLab 的公共三栏布局：对象树、唯一 Babylon 视口、紧凑模块面板。两侧可拖动或用方向键调宽、隐藏、恢复默认；宽度、显隐与模块/诊断页签存入按页面隔离的 workspace:v1 本机偏好，不参与 LabState。系统诊断集中到单独页签，模块说明收进标题说明，面板连续排列；原有模块装配与操作保留。

同日修复：五个布局区域固定网格行列，侧栏 display:none 时不会重新自动排版挤掉视口；说明使用浏览器 Popover 顶层浮层并约束窗口边界，避免滚动容器裁切。页面验证覆盖两侧分别隐藏/同时隐藏后的实际画布和 Engine 尺寸、同一 Scene 持续渲染，以及窄面板外的说明命中与 Escape 关闭。

对象树各可显隐对象行右侧提供与 UI Preview 相同的 ◉/○ 按钮，直接切换该对象而不改变当前选择；节点自身开关与父级继承的隐藏状态分别处理。分组和只读渲染节点不提供修改按钮。

`labs/kit/objects/LabObjects.ts` 提供按模块登记、自动释放的对象适配接口；`LabObjectTree.tsx` 复用 Core ObjectHierarchy，提供搜索、选择、聚焦、临时显隐及视口选择锁定。对象 ID 与 Babylon 渲染节点分离，渲染细节和辅助对象按需显示，未登记的场景根节点仍可只读检查。Dungeon 场景加载器登记当前环境及声明的模型/几何体/灯光/节点；monster-visual 登记怪物实例并复用既有实例选择命令双向联动。切图、增删实例及 Host 销毁同步释放树节点。Core 渲染器仅提供只读节点访问，不依赖 Lab；本轮不提供变换编辑或预设写入。

`test:lab-workbench` 检查对象登记生命周期、选择、节点替换和布局偏好校验；`test:lab-workbench-webgl` 使用隔离 Electron 验证真实组合页的布局恢复、对象联动、显隐、切图及既有 Dungeon 页面复用。报告/截图位于 node_modules/.cache/lab-workbench-*。

## 2026-10-26：怪物组合式模块与面板按需装配

怪物 catalog 从四项调整为九项：monster-visual-libraries、monster-battlefield、monster-visual、monster-layout-debug、monster-distance-stripes、monster-movement、monster-attack、monster-hit、monster-death。移除 monster-visual-debug。每项模块拥有自己的面板；布局按 Host 公共依赖层级和发现顺序创建，移除手工 insertBefore 置顶。完整测试页显式选择基础显示和六项可选能力，继续复用 dungeon-config 装载链，合计十二项模块。

基础资源库只处理外观及两级条纹；移动、攻击、死亡分别读取各自预设，受击直接持有独立参数。实例模块持有选择和战场布局，移动命令归属移动模块，经实例写入服务提交目标；基础显示提供唯一 monster.visual.runtime 服务及 presentation / 200 任务。可选模块 setup 时通过 Core installCapability 注册，反向销毁取消本类动作并移除能力；统一测试动作生命周期协调器保证同实例替换和取消终态。

参数、预设库分别进入各模块共享内存，参数经 LabState v1 保存。旧 monster-visual-debug/settings 存档通过 LabState 的 restore-only legacy 映射分配到实例选择与基础显示两位所有者，新存档不再输出旧模块；迁移和直接数据混用重复目标时拒绝，仍先校验全部数据再恢复。回归新增七种最小组合，检查无多余动作请求/命令/面板、面板正常顺序、参数恢复、旧存档、辅助网格和独立移动/受击。

## 2026-10-26：怪物视觉能力拆分与调用方迁移

`core/monster/visual/MonsterVisualManager.ts` 已移除。`MonsterVisualRenderer` 独立持有四层精灵、基础变换与附件挂点，统一应用动作采样帧；`MonsterVisualRuntime` 仅做显式能力装配、编队输入适配和帧顺序。移动、攻击、受击、死亡、布局辅助、距离条纹规则及两类附件分别拥有状态和释放逻辑，通过 MonsterActionCoordinator 保留原有动作替换规则。默认不安装能力，缺失能力访问报错，支持单项卸载；clear 保留距离规则配置。公共契约独立于运行时实现。

全部 11 个直接使用旧管理器的独立 Lab 与组合式 monster-visual 模块、验证代码已迁移。纯特殊状态预览归属 `core/special-status/preview/`，纯感叹号预览归属 `core/sprite/exclamation/`，不依赖怪物运行时。特殊状态和数字的异步创建在 Scene 销毁时失效，避免 StrictMode 重挂载时向已销毁场景注册。配置持久化与 LabState v1 格式不变。专项构建与 tsconfig 扩展覆盖全部迁移页面，图形回归包含最小装配、卸载、动作替换、异步销毁及各页面实际交互。具体装配清单见 `core/monster/visual/README.md`。

## 2026-10-26：怪物视觉组合模块与最小测试 Lab

同日修复：新增怪物事件携带新实例 ID，只影响新增实例，不取消其他实例动作；默认新增位置选择首个空行。MonsterVisualManager 在辅助显示关闭时不创建网格，关闭时释放已有格子和共享材质，再开启时按最近同步的布局创建。图形回归覆盖攻击／移动中新增、删除中间实例后复用空行，以及网格开关、隐藏时布局更新和清空释放。

同日补充：测试页面直接组合已有 `dungeon-config` 与怪物测试模块，合并 Dungeon/Monster catalog；Host 只额外展开 `dungeon-libraries`、`dungeon-map-loader`、`dungeon-config` 三项，使用既有地图选择和场景装载链，不新建场景模块，也不安装玩家、AI、格子 Debug、通行或移动模块。页面总计七项模块；切图不重建怪物实例。图形回归包含默认地图装载、切到推动测试场再切回、检查怪物实例保持。

新增 `labs/modules/monster/` 独立 catalog：monster-visual-libraries、monster-battlefield、monster-visual、monster-visual-debug。四个怪物模块本身不依赖 Dungeon catalog、玩家、AI、地牢格子或逻辑移动系统；测试页面按上面的装配额外加入现有场景加载链。首页组合式分组与 Vite 多页入口已注册；原 `labs/standalone/monster-3d-visual-lab/` 完整保留。

复用 core/monster 的 MonsterVisualManager 和现有动作预设，Host 提供唯一 Scene、相机和渲染循环；presentation / 200 任务推进条纹与移动／攻击／受击／死亡表现，跟随 Host 或局部暂停。三块共享内存分别保存资源库、战场实例与测试设置；战场及设置登记 LabState v1。实例显示覆盖不修改预设，配置刷新、替换和销毁会取消未完成动作；事件带 actionId 或 generation。显示设置不重建精灵，派生配置缓存避免无关实例更新中断动画。新页不扫描素材或写正式配置；特殊状态、感叹号及跳字等仍由原独立 Lab 调试。

`build:monster-visual` 只构建新入口到 node_modules/.cache/monster-visual-build，不复制 public；`test:monster-visual` 检查校验与共享数据隔离；`test:monster-visual-webgl` 通过隔离隐藏 Electron 验证实际控件、四层渲染、独立实例、动作、暂停恢复、存档和释放，拒绝写请求。详见 labs/modules/monster/README.md。

## 2026-10-23：极限函数可拖拽 Lab

`labs/draggable/limit-function-lab/` 提供 index.html 运行页、editor.html Puck 编辑器和 grid.html Grid 工作台，通过 labs/kit/draggable 公共框架装配。运行页默认保持原有侧栏、公式/四项结果/曲线/下方双列布局；Puck 保存后运行页读取自定义排列。八个功能面板共享 session.tsx 的计算状态，工作台外壳不订阅计算变化，避免 Puck 插槽重新挂载导致图表拖拽中断。Grid/Puck 布局分别使用 limit-function-lab.grid.v1 / .puck.v1 存入本机，可导入/导出；计算参数只在当前页会话存在，刷新恢复默认。原 standalone 下三个地址只保留跳转，保留 query/hash；首页分类、Vite 入口及专项脚本同步迁移。

functions.ts 负责分式/指数/反正切/Hill 数学、参考点反推与验证；Chart.tsx 负责 SVG 曲线、固定坐标范围的指针捕获拖拽；session.tsx 负责输入、共享结果与八个面板；layouts.ts 负责默认布局和导入校验；App.tsx 装配三个入口。整数 X 统一约束数值输入、拖点、滑块、快捷按钮、进度反算与 CSV。极限差距使用对数域计算并保留浮点精度说明。专项验证使用 tsconfig.limit-function.json、functions.test.mjs、layouts.test.mjs；codex-tools/verifyLimitFunctionLab.cjs 在隔离隐藏浏览器验证默认布局、实际拖点、整数开关、Puck 保存/预览、Grid 拖拽/刷新及兼容跳转。buildDraggableLabs.mjs 动态发现可拖拽目录并打包每个 Lab 的三入口和三个兼容页。

## 2026-10-21：UI 剪贴板与键盘连续选择

core/ui-document/uiDocument.clipboard.ts 提供选区子树去重、独立复制快照、批量删除及跨文档粘贴；保留类型、属性、绑定、子树局部布局与锚点，并按粘贴点平移整组选区。UI Lab 会话剪贴板支持右键复制/剪切/粘贴/删除和 Ctrl/Cmd+C/X/V、Delete；剪切立即删除，成功粘贴后消费，能保留的原 ID 保留。每批操作经 Store 单次 mutate，锁定选区/后代禁止剪切删除，锁定目标禁止粘贴。右键已选节点保留多选。ObjectHierarchy 开启现有 enableRangeSelection，支持 Shift+↑/↓、Shift 点击及过滤后的可见顺序连续选择，无须修改其他 Lab。

## 2026-10-21：UI 预制 React 组件与右键目录菜单

core/ui/prefabs/ 按基础、对话、布局存放独立 .ui.tsx 预制组件，每个文件默认导出 React 组件、命名导出 ui 属性元数据。catalog.ts 通过 import.meta.glob 自动发现文件，uiReactDefinitions.ts 用同一目录注册实际渲染组件；uiPrefabMenu.ts 按源文件目录生成任意深度添加菜单，无手工组件列表。UI Lab 移除组件库面板，左侧只显示对象树；编辑模式右键工作区空白在点击世界坐标添加根节点，右键 UI/树节点添加子节点，锁定父级禁止添加，沿用 Store 撤销/重做和预设保存。共用 core/ui/menu 与场景环境 Lab 的菜单交互；预览保留组件原生右键。旧 workspace:v1 的组件库 tab 偏好会被忽略，其他偏好保留。

## 2026-10-21：UI Lab 同源文件持久化

vite.config.ts 的 /api/dialogue-preview-presets GET/PUT 通过 codex-tools/uiPreviewPresetStore.ts 读写 config/uiPreviewPresets/，每个 UI 文档独立 JSON，保存同步维护 index.json，新建预设也登记；省略的预设不删除。写入前验证全部文档/文件名，串行保存并以临时文件替换，目录更新不触发编辑页整页刷新。core/dialogue-preview/dialoguePreviewPresetRepository.ts 改为同源请求，移除对 4550–4600 端口数据服务的依赖；正式构建继续只读静态打包预设。

## 2026-10-21：React UI 预设切换入口

UI Lab 将唯一的预设选择下拉框放入右侧文档设置的“界面预设”，顶部仅显示名称与保存状态，移除单独的整备示例跳转；新建表单默认折叠。加载、新建、切换预设不自动选中节点，直接显示设置。切换复用原有各预设 Store，保留未保存草稿与撤销历史，保存 API 不变。

## 2026-10-21：React UI 实际分辨率视角

UiPreviewCanvasLab 的“按实际分辨率”按钮读取当前 devicePixelRatio，将视角缩放设为其倒数、居中并显示参考框，使框的屏幕物理像素尺寸对应文档 canvas.width/height。只改视角与参考框显隐，不修改布局、保存或撤销；与完整容纳参考框的自动适配分开。

## 2026-10-21：React UI 右侧常驻设置

UiPreviewWorkbench 将文档设置与视图设置改为右侧默认展开的两个 InspectorSection，移除设置弹窗和顶部入口。选中组件的 InspectorPanel 始终排在设置上方，共用右侧滚动区域；选择变化时滚回顶部。两个设置折叠状态复用 workspace:v1.sections 偏好，不影响文档保存或撤销；旧偏好缺失时默认展开。

## 2026-10-21：React UI 开放工作区与玩家可视参考框

UiReactEditor 将接收输入的工作区与逻辑坐标平面拆开；整个视口均可开始框选、平移、缩放，节点仍按原文档局部坐标和锚点解算。文档 canvas.width/height 作为玩家可视尺寸及根锚点参考，不再裁切编辑器中的 UI；编辑和预览均显示框外节点，绿色参考框严格对应该尺寸，普通模式下穿透鼠标。两个编辑器共用 `labs/standalone/shared/playerFrame.ts` 的尺寸计算，按 V 进入调整模式。UI 编辑器松手后提交文档宽高，特效编辑器只更新页面预览范围并独立撤销。参考框显隐保存在独立 workspace:v1 偏好，旧值缺字段默认显示；“适应参考框”保留框外工作留白。UiDocumentView 的其他运行宿主仍保留默认裁切，只有编辑器通过 style 显式开放溢出。验证覆盖负坐标节点的实际 DOM 命中/拖动、框外空白平移和框选、显隐刷新恢复及零 Canvas。

## 2026-10-21：修正为纯 React 组件布局编辑器

UI Preview 的 `SliceEditor.tsx` 使用原图像素编辑九宫格四边距，提交后写回既有 slice 字段。`core/ui/prefabs/interaction.ts` 定义交互字段，`core/ui-document/UiControls.tsx` 与 `uiNavigation.ts` 负责 React 控件、动作以及方向导航。复制节点时重映射子树内部的导航与滚动目标。

UI Preview 的布局快捷入口复用 group 节点，图片模式快捷入口复用 image 节点。`core/ui-document/uiAutoLayout.ts` 通过 `uiDocument.layout.ts` 统一计算面板与容器的横排、竖排、网格、内容尺寸和子节点位置。`UiDocumentView.tsx` 负责裁剪及预览和运行时滚动，配置字段见 `core/ui/prefabs/layoutFields.ts`。

UI Preview 第六阶段的 `core/ui-document/uiRuntimeTree.ts` 提供每个覆盖层独立的节点操作、同步批处理和清理回调，`uiRuntimeView.ts` 负责条件绑定、基于唯一键的动态列表和条目上下文。游戏入口 `labs/modules/shared/ui-runtime/uiRuntime.labModule.tsx` 通过 `LabUiOverlay.nodes` 暴露实例，`update` 仍替换数据上下文。编辑器通过 `RuntimeFields.tsx` 配置列表和条件，`RuntimePanel.tsx` 管理临时预览树，`runtimeExamples.ts` 处理三个 `config/uiPreviewPresets/runtime_demo_*.json` 的实验室动作。原稿和运行时数据分离，正式游戏不使用编辑器模拟数量。

UI Preview 第五阶段将属性控件、选区命令、画布叠层和隔离状态拆到实验室内的 `PropertyControl.tsx`、`selectionCommands.ts`、`CanvasOverlay.tsx` 与 `useIsolation.ts`。`precision.ts` 和 `conversion.ts` 处理几何与布局转换，`CanvasTools.tsx` 提供锚点和测距。编辑、预览和运行时通过 `core/ui-document/uiAutoLayout.ts` 调用 `flowSolver.ts`，约束保存在普通节点 props。`UiDocumentView.hiddenVisuals` 只影响编辑显示，`Compare.tsx` 使用预设副本与会话模拟数据。`uiDocument.store.ts` 管理历史、快照与跨预设移动的成对撤销，历史不进入 JSON。

UI Preview 第四阶段沿用独立 JSON 预设。实验室内 `editing.ts` 处理节点搜索与问题检查，`SharedFields.tsx`、`GeometryTools.tsx`、`Numeric.tsx` 处理多选编辑和属性复制。`Library.tsx` 管理预设、分组、归档及跨预设迁移，节点备注存入 `note`。资源面板 `Assets.tsx` 写入 `src`、`sourceRect`、`spriteName`，图片渲染和九宫格编辑共用 `core/ui-document/uiCrop.ts`。

`core/dialogue-preview/dialoguePreviewPresetRepository.ts` 保存时向 `/api/dialogue-preview-presets` 发起 PUT，带 `X-UI-Baseline: 1` 时提交 `{library, baseline}`。`codex-tools/uiPreviewPresetStore.ts` 在写入前比对各目标的磁盘版本，新建预设的基线为 null。旧客户端仍可直接提交预设集合。

UI Preview 手工搭建界面时可从空白画布或对话模板开始。图片与字体选择器由 `VisualControls.tsx` 读取 `virtual:app-public-assets`，文档保存资源路径。`core/ui/prefabs/visualFields.ts` 定义图片、面板和文本字段，`core/ui-document/UiVisuals.tsx` 负责 React 渲染。`uiVisualTransform.ts` 在布局计算后应用旋转、缩放和翻转，编辑器选框和拖动使用同一变换。额外属性随 V2 节点 props 保存。

沿用 labs/standalone/ui-preview-canvas-lab/index.html 历史 URL，页面与首页显示名改为 React UI Layout Lab。移除 Lab 的 Canvas 绘制/拾取组件、Canvas 预览分支和渲染器切换；编辑与预览均挂载同一 UiDocumentView 组件树。UiReactEditor.tsx 使用 DOM 祖先拾取、HTML/CSS 网格/选框/尺寸手柄处理移动、缩放、框选、平移与撤销；编辑态捕获原生事件，预览态释放事件。没有 Canvas 节点、getContext 调用或图像回退。

core/ui-document/react/uiReactDefinitions.ts 将 React component 与属性字段/默认值/规范化一并注册；所有现有对话及整备类型都有 React 实现。UiDefinition 的 Canvas render 改为可选，新组件不必提供绘制适配。UiDocumentView 未注册 React 类型时显示 DOM 占位，绝不调用旧绘制函数；共享 Canvas renderer 仅保留供历史调用方使用。V2 布局格式、原预设 API、父子关系与锚点保持兼容。验证包含禁用 HTMLCanvasElement.getContext、真实指针编辑、同一树切换模式、组件 hooks 状态、元数据、保存形状和缺失 React 实现不回退。

## 2026-10-21：UI Preview 工作台首轮改版

轻量级 UI Builder 位于 core/ui-document/builder/UiBuilder.ts，注入组件目录后在内存中构建 UI Document V2，复用现有布局、锚点和 CSS 规则。codex-tools/ui-builder/index.ts 提供 Node 入口。saveNewUI 通过 uiPreviewPresetStore 新建并同步索引。openUI 以原始文件为基线，changes.ts 比较 V2 快照并将变更合并到原始 JSON，局部保存不重写索引。示例和测试见同目录，验证命令 npm run test:ui-builder。

UI 预设质量检查位于 codex-tools/ui-builder/validate.ts 与 check.ts。npm run ui:check 按索引检查原始 JSON、组件属性、绑定、列表预览和组合质量。Builder 保存前检查新增错误，保留未涉及的旧问题。npm run test:ui-quality 串联目录同步、Builder 测试及全部预设检查。

[UI 制作规范与组件能力目录](codex-tools/ui-builder/README.md) 由 catalog.mjs 从 UI Lab 使用的 React 注册表生成组件元数据，再合并 guidance.mjs 的制作分类与组合建议。npm run test:ui-catalog 检查目录同步。该工具不参与运行时注册和预设加载。

预制组件按 core/ui/prefabs/README.md 标注 data-ui-part 和重复条目的 data-ui-key，core/ui-document/uiParts.test.ts 检查 JSX 标记。节点 CSS 由 labs/standalone/ui-preview-canvas-lab/NodeCssEditor.tsx 编辑，UI Document V2 可选字段 cssText 保留原文。core/ui-document/uiNodeCss.ts 对声明与状态做白名单校验，UiDocumentView 按视图生成独立的视觉层规则，同类同样式节点共享规则。NodeDomSource.tsx 以只读 HTML 展示选中组件的实际 DOM。选择器可沿组件内部的后代、直接子元素向下定位。节点外框与独立子节点不参与选择。验证入口 codex-tools/verifyUiNodeCss.cjs。

UI Preview Canvas Lab 使用 UiPreviewWorkbench.tsx 分离工作台外壳，对象层级与可搜索组件库切换显示，文档/画布/安全区与视图设置移入独立窗口；侧栏可调宽、隐藏，窄屏使用覆盖面板。uiPreviewWorkspace.ts 将宽度、显隐、浏览页和属性折叠偏好存入 ui-preview-canvas-lab:workspace:v1，不参与 UI 文档、保存或撤销。公共 InspectorSection 增加可选受控展开接口，保留旧调用兼容；UI Lab 用它显示布局/内容/外观/绑定/高级信息的折叠分组。多选提供共同操作与对齐，底部仅报告实际执行的缺失组件定义检查。Canvas/React 预览共用逻辑像素缩放，适应画布通过视口尺寸更新；现有 V2 预设 API 与保存语义保持不变。完整 React 编辑、插槽/V3、属性剪贴板及命令菜单仍按设计文档后续实施。

## 2026-10-21：UI 父子布局与 React 运行入口

UI Preview Canvas Lab 允许所有未锁定节点接收子节点，支持树拖放及父节点下拉选择、保留画布位置/局部布局换父级、默认以中心锚点创建子节点、直接编辑锚点范围和完整子树复制。成组/解组保留锚点及同父级关系；父级拖拽调整尺寸按子级锚点响应，不再重写整棵子树的缩放坐标。Core 的 uiDocument.hierarchy.ts 提供换父级检查及子树复制；V2 JSON/API 与旧预设兼容。

core/ui-document/UiDocumentView.tsx 是独立 React 运行入口：复用布局解算，DOM 按文档父子嵌套，components 映射接入 React 控件。panel/label/button/resource-bar 提供原生 React 实现；其余 Definition 回退为节点 Canvas。Lab 的 React 预览连接现有整备会话动作，编辑仍用 Canvas。文档快照和历史状态以 Store 事件版本显式失效，避免 React Compiler 缓存可变 Store 导致画面/撤销按钮不刷新。接入示例与边界见 core/ui-document/README.md。

## 2026-10-20：本地画布角色整备示例

UI Preview Canvas Lab 增加 config/uiPreviewPresets/equipment_ui.json（角色整备·本地可交互），1280×720画布。通用 panel/label/button/resource-bar Definition 位于 core/ui-document/uiBasic.definitions.ts，加入既有Registry；每个头像、资源、属性、装备/技能槽和库存按钮都可独立选中、移动与修改样式。Lab 的 equipmentPreview.ts 持有会话内角色、选中对象和装备操作，previewContext 在渲染时合并、不写回布局；纯预览命中按钮的 action 后调用共享整备规则。编辑与预览共用相同坐标和 Definition。角色/物品样例规则抽到 labs/data/equipment.ts 与 equipmentAttributes.ts，原整备 Lab 路径保留转导出，两页独立创建会话。?preset=equipment_ui 直接打开新示例；旧对话预设、保存接口与格式继续兼容。不依赖 Plasmic 账号或包。

## 2026-10-20：通用 UI Preview Canvas Lab 命名

游戏 UI 文档编辑器入口从 labs/standalone/dialogue-preview-canvas-lab 更名为 labs/standalone/ui-preview-canvas-lab，入口组件/启动文件/CSS 同步改为 UiPreviewCanvasLab / uiPreviewCanvasLabMain / ui-preview-canvas-lab.css。首页与 Vite 多页入口指向新路径，页面标题改为 UI Preview Canvas Lab。保留现有 core/dialogue-preview Definition Registry、预设 API 与文档格式，已有预设不迁移或重建。

## 2026-10-20：Puck 推荐整备布局

Equipment Puck 默认编排为顶部整备操作，下面三栏：左侧紧凑人物状态与两列属性对比，中间装备与八槽技能，右侧选中对象信息与独立滚动库存。复用 Panel / Columns（单列嵌套作为纵向堆叠），布局仍可通过 Puck 编辑；不修改 Grid 默认坐标。编辑器“推荐整备布局”按钮加载这套默认编排，沿用保存布局流程，不覆盖已有浏览器保存数据。

## 2026-10-20：整备 Lab 人物与属性面板分离

整备 Lab 的 character 使用紧凑横向人物卡：左侧等级/可用加点/头像/姓名职业，右侧四条资源进度，底部状态与距升级经验；专注人物切换、姓名/职业/等级、HP/MP/SP、经验进度、剩余升级经验、可用加点与当前状态；读取人物现有 Core 属性，状态由 Lab Actor.statuses 持有，仅展示，不新增战斗或加点规则。详细属性、解释版、列数和换装预览移至独立 attributes 面板。Grid 布局版本2沿用原存储键，旧版本1六窗口保留几何/分组/显隐/参考框，追加属性窗口并迁移 character 的面板设置；默认七窗口。Puck 默认增加属性面板，root.props.equipmentPanelsVersion=2 标记迁移完成，旧编排补入一次后允许自行移除。

## 2026-10-20：可拖拽 Lab 游戏画面参考框

公共 GridWorkbench 的布局设置增加游戏画面参考框，默认显示1920×1080绿色边框。支持前景/背景层级（默认背景，前景覆盖窗口边界但鼠标穿透）与1920×1080、1600×900、1366×768、1280×720、960×540、854×480规格切换，仍可自定义。宽高按 CSS 像素显示，随浏览器缩放和页面滚动；绝对定位于工作区原点、按层级显示且不接收鼠标，不参与网格、碰撞或窗口尺寸换算。显示时工作区至少容纳参考高度，横向溢出可滚动查看；不改变 Grid 实际宽度和旧面板几何。referenceFrame 设置随各 Lab 原有布局自动保存、导入导出及撤销重做，旧数据缺字段时补默认。覆盖 Press Turn、整备、仓库、Clash 的 Grid 工作台。

## 2026-10-20：技能主动与被动组合

Core SkillItemDefinition 以 modifiers 表达装备/启用期间的被动属性，active.battle / active.field 分别定义主动目标、共享效果、MP/SP 消耗和战斗行动消耗，取代 passive 布尔分类与顶层 mpCost。resolveSkillUse 只处理显式启用技能，返回施法者、目标和事件，不操作库存；效果组与物品共用。labs/data/skills.ts 是整备与仓库 Lab 的共享示例目录。仓库新增技能筛选、启用/停用、两种场景发动及被动属性合计预览；启用状态仅在该演示会话内保存，未接入 Press Turn。整备装备技能继续通过同一 modifiers 参与属性结算，显示主动＋被动类型和场景消耗。两页角色与库存仍分别持有。

## 2026-10-18：动作预算让出与无进展诊断

DungeonActionEngine.tick 不再因达到128次边界而抛错。128是单次工作预算，完整执行边界投影/同步规则后返回 consumedSeconds、remainingSeconds、boundaries、yielded、paused；余量自动保存在现有 dungeon.spatial-actions.timing.pendingSeconds，下一帧加入新时间再处理，tick(0)可仅排积压，调用者不要再次传入返回的remainingSeconds。Lab分配timing数据，Core保留旧调用兼容初始化。安全恢复清空积压与诊断，存档不携带它们。

独立轨道连续两次到达同一边界却不推进/结束，或时间精度和动作状态均无法推进时，记录timing.stall，包含原因、重复次数、对象/动作ID、耗时边界及余量。普通移动的镜像track不再作为独立时钟参与分片；正常碰撞等待不误报。Loader显示积压状态；真实无进展仅持有assembly暂停令牌，渲染/相机/Debug和共享内存检查保持可用，提供“重新加载当前地图”，新会话成功提交后释放该令牌。未知异常的原有SystemRunner处理不变。见 docs/dungeon-action-budget-validation-2026-10-18.md。

## 2026-10-18：组合式 Lab 后台恢复时钟

createLab 通过 labs/kit/labFrameClock.ts 消费前台帧时间：document.hidden 时跳过整个帧循环，visibilitychange/pagehide/pageshow 重置恢复状态，恢复首帧使用0秒；没有可见性事件但帧间隔超过1秒时，也按休眠恢复跳过该间隔。后续普通帧原样推进，手动 scheduler 暂停规则不变；初始化失败及销毁移除新增监听器。离开页面不会补跑后台数分钟。随后Core的128次异常保护已改为上面的可让出工作预算。

`npm run test:lab-clock` 用真实连续移动复现原异常，再验证隐藏/恢复和无事件休眠；verifyAgentInteractionRuntime.cjs 的真实 createLab 回调模拟隐藏一小时、恢复与两小时休眠，确认动作不补跑且后续16ms帧继续。详见 docs/lab-background-resume-validation-2026-10-18.md。

## 2026-10-18：独立仓库 Lab

新增 `labs/draggable/warehouse-lab/`，提供运行页、Puck 编辑器和 Grid 工作台三个入口，面板仅为仓库、按钮与信息。物品目录与演示用会话内存由仓库 Lab 维护；堆叠／独立实例、仓库与战斗背包上限、转移、整备、战斗内外效果及使用后损耗结算由 `core/items/` 提供。Lab 用我方／敌方样例状态演示效果和回合消耗，尚未把库存接入 Press Turn 行动队列；页面不修改整备 Lab 的人物和装备数据。Grid/Puck 布局分别保存在 `warehouse-lab.grid.v1` / `warehouse-lab.puck.v1`，与业务数据分离。旧 `labs/standalone/warehouse-lab/` 地址仅作兼容跳转。入口在根首页和 Vite 多页构建中注册。

## 2026-10-18：通用战斗属性目录

新增 `core/combat/`，保存与具体世界观和 UI 无关的角色属性定义、单位、分组及属性结算；`modifiers.ts` 支持基础值变更、固定加值、两层加乘与逐条独立乘区。新增 `core/items/`，保存装备/技能物品定义、普通堆叠与独立实例、附魔、装备技能等级、使用后概率损耗与耐久规则。整备 Lab 从这两个目录读取规则，并在 `model.ts` 管理样例角色装备、仓库与预览；角色初始值和显示格式留在 Lab。Press Turn 和 Clash 的行动、伤害、回合规则仍为独立实验实现，未接入新的 Core 目录。

## 2026-10-18：普通格步提交后的旧格交接

`DungeonActionEngine` 在普通移动提交点只迁移 `DungeonSpatialWorld` 的逻辑占位，不再把移动中 Body 的连续 `pose` 瞬移到目标格；传送等显式 `moveActor` 调用仍同步姿态。提交后旧格可立即进入，移动中的动画不参与后续占用和预约判定。

## 2026-10-18：动作执行器统一移动状态与换位准入

`DungeonActionEngine.actionStateOf` 统一分类空闲、普通移动、回退、独立轨道和协同动作。Agent 在共享 `dungeon.spatial-actions.tracks` 中保存的 `move` 轨道若 `requestId` 与同一执行器活动请求一致，只是该移动的表现门面，不再构成第二个忙碌动作；转向、失配轨道、回退与协同动作继续拒绝换位。玩家换位失败若仅因目标忙碌或优先级不足，直接显示执行器原因，不播放伪碰撞回弹。真实共享存储的提交前/后接管测试及 Agent Lab WebGL 验证覆盖此规则。

## 2026-10-18：高优先级换位接管进行中的格步

`core/dungeon-actions/` 的换位请求可携带发起者基础优先级；Player 自动换位传入现有 `playerBasePriority`。目标正在普通移动时，执行器以现有基础值加进度系数比较，平分沿用 Actor ID 仲裁。换位发起者自身忙碌、目标回退中或协同动作中仍拒绝。请求先检查双方逻辑锚点相邻、格边、真实轨迹、第三方碰撞与预约；全部通过后才原子安装换位组、释放目标旧预约并发出 `superseded` 事件。提交前接管使用目标原锚点，提交后使用已提交锚点，不撤销已经提交的格步。

换位双方由各自当下的 Body.pose 直达对方逻辑锚点，保留安全的轻微错身。每条视觉轨迹独立计算弧长，较短者延后出发，按发起者速度同时到达；显式最短时长可整体放慢。秒/格与忽略错身距离模式按格心距离计时。Player 和 Agent 门面在旧移动被接管时清理旧动作，Agent 同时失效寻路预约；换位完成再同步 Agent 权威锚点。相关测试覆盖提交前、提交后、优先级拒绝、轨迹拒绝与玩家自动交互。

## 2026-10-18：换位按发起者速度匀速播放

换位动作以发起者普通移动一格的耗时为速度基准。世界单位/秒模式默认把正弦轻微错身纳入视觉轨迹长度，通过派生弧长表按实际世界距离匀速推进；双方在视觉中保持发起者设定的速度。秒/格模式直接使用一格耗时，忽略错身附加距离。Player Lab 的“换位计时忽略轻微错身距离”开关让世界速度模式也只按格心距离计时，错身仍显示；最短耗时默认0，显式设置才会放慢。实际 durationSeconds 返回给长按续步，取消后的连续返回按当前模式重新计时。直接调用 requestSwap 可传入发起者的 secondsPerTile 和是否计入错身距离。共享状态仍位于 dungeon.spatial-actions；原子提交、预约和第三方碰撞检查不变。见 docs/dungeon-swap-speed-validation-2026-10-18.md。

## 2026-10-18：推动速度上限

推动请求的第三参数现在明确为推动者普通移动一格的耗时，而非整段动画耗时。SpatialActionGroup 在现有共享 dungeon.spatial-actions 内保存 secondsPerTile 与按各段最大移动距离派生的 segmentEndProgress，接触前距离额外增加耗时，取消恢复也按同一速度上限重新计时。玩家到目标格心即停，不再越过终点回收；物体在同一速度上限内补齐剩余位移。推动保持50%原子提交、格子复查与接触事件。GroupResult 返回实际 durationSeconds，玩家结果透传给 Lab 续步逻辑。世界单位速度与每格耗时两种模式都使用原移动计时解析，Core 不申请新内存或复制玩家状态。见 docs/dungeon-push-speed-validation-2026-10-18.md。

## 2026-10-18：相邻直线换位与表现错身

新增 config/dungeonMapPresets/dungeon_push_test.json（推动测试场 · 极简城市），在同目录 index.json 注册，编辑器与组合式 Lab 通过现有目录加载。17×17、6单位格距、minimal-city 场景；出生(8,8)，道路上24个 movable/pushable/onPlayerPush=push 的静止测试实体，使用现有 dungeon-agent 标记呈现，stationary Controller 不自行移动或转向，无额外固定碰撞障碍或传送出口。场景建筑作为 minimal-city 的背景模型保留，未转换为空间 Body。四向出生对象、单体、相邻对及边界组覆盖成功/阻挡；空格供物体位移，不填满每个格子。真实运行验证加入 verifyAgentInteractionRuntime.cjs 的既有页面，检查24个权威 Body、场景、出生、玩家按钮推动及画面同步。

换位的 Body.pose 沿双方连线平滑推进，仅双方互相忽略阻挡；双方间墙体、第三方占格和动作预约仍检查。动作只锁定两个格子，完成时才原子交换逻辑锚点并触发一次玩家格步。中途取消连续返回原锚点，存档保存已提交锚点。推动仍在50%提交。

SpatialBody.presentationOffset 是动作派生的可清除表现偏移，不参与碰撞、占位或存档；默认最多0.12格正弦错身，贴墙/边界按0.12、0.06、0减小，不因视觉绕行拒绝合法换位。engine.swapPresentationOffset=0 可用于2D表现。projectBody、Agent 的派生 poseX/Y 和空间动作示例读取同一表现姿态，取消/瞬移/恢复清除偏移。最初换位单独按0.25秒推进；现已改为按发起者速度计时，详见上面的换位规则。真实 Agent Lab 与构建版空间动作 Lab 的验证均覆盖新行为；报告见 docs/dungeon-direct-swap-validation-2026-10-18.md。

## 2026-10-18：Vite 开发服务监听地址统一

Vite server.host 固定为 127.0.0.1，与本地验证客户端一致，继续 strictPort: true、端口1184。此前用户开发实例监听 ::1、验证实例监听127.0.0.1，操作系统允许两者占用同端口却共用 vite-dev 预构建缓存，导致不同 browserHash 的 Babylon 请求返回504 Outdated Optimize Dep。已清理多余验证进程，保留用户 electron:dev 下的开发服务；localhost 和127.0.0.1目前指向同一监听实例和依赖版本。验证服务应复用现有实例；独立端口服务必须有独立 cacheDir。

## 2026-10-18：目标组件决定默认碰撞响应

真实 dungeon-agent-lab 的 Agent 标记现在同时投影自身动作和共享 dungeon.spatial-actions 的协同动作；每片读取运行中组成员并保留上一片 ID，以覆盖完成/取消的最后姿态，切图清空派生索引。否则静止 Agent 已被推动/换位，图形仍停在原地。状态权威仍为共享 Body/pose，没有新增存储。玩家动作结果透传 interactionFailure，Lab 显示轨迹阻挡、目标忙碌等原因，受阻回弹结束保留说明。

codex-tools/agentInteractionVerification.html 复用真实组合式模块和正式地图，检查14个运行时 Agent 配置、AI 开启时默认换位、相对移动推动、阻挡及逐帧/最终图形同步；verifyAgentInteractionRuntime.cjs 用现有 Vite 执行，只改验证会话，并拦截 HTTP 写请求。

两个正式地图中现有 14 个 dungeon-agent（长廊 4、广场 10）的 spatial-interaction 统一设为 swap，普通移动碰撞即尝试换位。Agent 类型的默认组件包含空间交互，编辑器创建和批量创建时配置为 swap，同时保留 movable Body；通用空间交互组件自身仍默认 block，没有组件或禁用也阻挡。既有 pushable 能力及 Collider 保留，包括此前已设为 block 的 wisp，不修改 AI 参数或其他实体的响应。

空间交互提供 block/swap/push/guide。guide 可配在固定或可动的阻挡实体上，guideDirections 按地图坐标映射至多八种输入，各方向可留空。绝对、相对及长按续步均走统一动作执行器，受阻接管规则优先。导向沿同一格步入口检查一次备用方向，墙、边界、移动模式、切角和预约约束均适用。多个阻挡实体指向不同备用方向时，本次移动受阻。美术调试 Lab 与交互测试 Lab 可开关独立的 dungeon-contact-response-debug 模块，读取空间实体及玩家接触判定以显示推动、换位和导向。推动和换位的标记及图例从 public/resources/dungeon-map/contact-response/ 读取 SVG。说明与检查见 docs/agent-spatial-interaction-validation-2026-10-18.md。

## 2026-10-18：旧空间预设的未保存误报

地图编辑器现在先通过 dungeonMapEditorDocument.ts 规范化所有加载的文档，再生成投影、保存比较指纹和 Store；显式重新加载也走同一入口。旧 Agent 广场中的 grid-agent / movement-obstacle 转换为新空间组件属于初始化，不算用户编辑；基准只在外部读取/保存时建立，切换预设不会覆盖已有基准或吞掉真实未保存修改。兼容转换不写正式预设。专项回归覆盖旧格式和当前广场、编辑/撤销/重做，以及实际页面切换和重载提示；说明见 docs/dungeon-map-preset-baseline-validation-2026-10-18.md。

## 2026-10-18：地图的三个停靠浏览面板

Dungeon Map Canvas Lab 左侧提供“地图内容 / 实体 / 组件”三个独立搜索视图：空间树保留原挂载浏览与空间多选，实体表按 ID 去重，组件按类型分组并列出实际实例、所属实体、Slot 与位置。多处挂载显示数量与位置提示；无效挂载/缺失所属实体保留警示行，不伪造地图位置。选择实体或组件复用 Activity 的选区，组件选择在 React 提交后展开并定位 Inspector 字段。索引来自同一 DungeonMapDocument，不复制权威状态。

core/ui/editor-kit/dockLayout.ts、DockWorkspace.tsx 与 CSS 从场景环境 Lab 提取通用停靠树、边缘投放预览、指针拖动、分隔调宽、折叠和显隐；两个 Lab 共用。场景环境原布局键、面板 ID 和默认树保持兼容。地图在左侧区域内布局，中央画布和右侧 Inspector 固定，提供上下/左右排列、重置、独立滚动及窄屏覆盖式浏览区；隐藏面板仍挂载以保留搜索与折叠状态。

地图布局升至 dungeon-map-canvas-lab:workspace:v2，首次读取兼容 v1 宽度与显隐，保存树、比例、折叠及面板显隐，不写地图/存档/撤销历史。检查命令与浏览器报告见 docs/dungeon-map-browsers-validation-2026-10-18.md。

## 2026-10-18：Lab 导航路径保护

组合式 Lab 的 createLab 返回入口改为 ../../../index.html，匹配 labs/composable/<name>/ 的三层目录。Vite 明确使用 appType: mpa，缺失页面不再回退为根首页，避免首页相对链接基于错误地址不断叠加。base: './' 与首页相对链接继续兼容 Electron/file://。

codex-tools/labNavigation.ts 同时挂入开发和预览服务：按实际构建入口白名单恢复重复 labs/tools/apps 前缀及旧 /labs/index.html，302 跳转保留查询参数；真实入口优先，未知页面显示带根首页链接的 404，不重写资源或 API。生产静态服务器需自行提供同等跳转规则；file:// 使用已修正的相对导航，不运行 HTTP 中间件。回归为 npm run test:lab-entries（含真实临时开发/预览服务）和 npm run test:lab-navigation-browser，记录见 docs/lab-navigation-validation-2026-10-18.md。

## 2026-10-18：地图画布编辑工作台

Dungeon Map Canvas Lab 改为中性深灰三栏：左侧按空间挂载分组的可搜索内容树、中央 2D/3D 视口、右侧独立滚动 Inspector。列表、Inspector 与组件折叠分组复用 core/ui/editor-kit；组件可同时展开，索引可定位字段，单实例组件不重复出现在添加列表中。内容树支持 Ctrl/⌘ 多选及 Shift 连选，复用原批量编辑和预览确认流程；共享边与周期公用点按真实 ID 去重。

DungeonMapWorkbench.tsx 管理面板显隐、指针/键盘调宽、窄屏抽屉、地图/结构/外观设置窗口和问题面板；布局仅存于 dungeon-map-canvas-lab:workspace:v1，不修改地图内容或存档。dungeonMapOutline.ts 生成可重建目录索引；编辑状态和保存/历史仍归 Activity / DungeonMapDocumentStore。原侧栏滚动目录和大标题已移除。专项构建和界面回归工具在 codex-tools/，验证记录见 docs/dungeon-map-workbench-validation-2026-10-18.md。

## 2026-10-18：空间物体的玩家推动响应

新增可选 spatial-interaction 组件，onPlayerPush 为 block/push/swap，未添加或禁用时默认阻挡。地图画布 Lab 与实体编辑器沿用组件 glob 注册，支持中文选择、批量字段编辑和文档历史/Delta/v3 往返；定义编译检查唯一组件、所属 Body、可移动及允许推动能力。运行时响应随 Body 存入 dungeon.spatial-world；玩家受阻接管之后读取目标配置，调用同一动作执行器推动或换位，空间失败回到受阻反馈，不改 Agent AI。Player Control 提供忙碌状态和组格步观察，Lab 跟随连续姿态并在同步规则之后发布完成通知、保存和处理长按续步。

## 2026-10-17：Dungeon 统一空间世界与动作执行

地图使用 spatial-body、多 spatial-collider、agent-timing；旧文档在 Runtime/编辑器入口一次规范化，不覆盖原预设。core/dungeon-spatial/ 编译定义并提供唯一 Body 世界、格子占用与边、点索引；core/dungeon-actions/ 提供唯一动作执行器，推进普通移动、接触推动、绕行换位和连续恢复。旧 traversal/resolver 文件只导出兼容别名。

组合式 Lab 的领域 .memory.ts 分配 dungeon.spatial-world 与 dungeon.spatial-actions，Loader 将同一候选引用注入 Core，在同 loadId 的暂停期发布并预热。player/agent/obstacle 原字段为 Body/动作的门面。Loader 只注册一次 simulation；玩家与 Agent 注册有序投影，同步格步规则在续步之前执行。存档 v2 仅保存整组已提交锚点，接受 v1 读取，不保存半个动作。

新增 labs/composable/dungeon-spatial-actions-lab/，业务装配在 labs/modules/dungeon/dungeon-spatial-actions/，首页/Vite 已登记。包含推动、换位、窄道拒绝、打断和安全存档；验证工具及限制见 docs/dungeon-spatial-world-upgrade-validation-2026-10-17.md。该实现是格子玩法的连续运动基础，未实现质量/摩擦/连锁推动或触发器事件求解。

## 2026-10-17：面板自定义选项与右键菜单

公共 GridDefinition 增加 panelSettings 字段注册接口及 renderPanel 的 PanelOptions 参数，支持枚举、开关和带范围数值。panelSettings.ts 负责默认值解析、导入校验、单项更新和按面板重置；可选 panelSettings 值随各 Lab 原 Grid 布局键保存并进入撤销历史。标题/标签右键打开公共菜单，可直接切换选项或进入布局设置；点击窗口或标签同步设置中的面板选择，组内成员独立持有选项。无选项面板仍可进入布局设置，锁定时不可修改选项。菜单支持键盘导航和关闭，避免干扰面板内容原有右键操作。

整备 Lab 的按钮列表注册排列方式（优先水平排列按宽度换行；优先垂直排列按高度换列；水平排列固定单行；垂直排列固定单列，溢出滚动；默认优先水平排列），通过标题/标签右键菜单、布局设置及 Puck 面板属性切换，沿用布局保存和撤销重做。人物面板支持独立属性列数1–4列。装备和技能支持固定水平单行、垂直单列以及兼容已有布局的“按内容列数排列”，均接入 Grid 和 Puck。仓库、装备、技能分别注册1–4列选项，按行优先排列内容列表，仓库“不装备”行跨列；双击装备、右键卸下与人物独立技能仓库保持原规则。Grid 严格校验面板字段和列数；Puck Panel 增加可选 columns，旧布局缺失时为1，仅相应面板显示该字段。测试覆盖独立设置、分组/几何保持、导入导出、重置、撤销/重做与非法选项；实际浏览器验证菜单即时切换及布局设置/刷新。

## 2026-10-17：Grid 标签拖拽拆分

公共 Grid 的“允许拖动合并与拆分”开关同时控制窗口合并与单标签拖出。标签拖离原标签栏可成为独立窗口，拖到其他窗口标题/标签栏只迁移此标签；原组剩余标签继承原窗口位置和尺寸，面板设置与隐藏成员保留。useTabDrag 处理触发距离、落点预览、Esc/失焦取消及拖后点击抑制，tabDrag 纯数据操作负责所有权转移和非叠放落点避让；松手仅提交一次历史，支持撤销重做和原布局导入导出格式。锁定、窄屏及关闭开关时禁用。

## 2026-10-17：Grid 拖动合并及撤销重做

公共 Grid 的标签设置增加可选 dragMerge 开关，旧布局默认关闭，三个 Lab 原解析器通过 parsePanelTabs 校验并保留。拖动开始记录当前布局与可见窗口标题/标签区域，拖动时以页面坐标命中高层合并目标并显示落点轮廓，松开合并至目标窗口原位置，支持整组合并并激活拖入面板。合并从拖动前布局生成，丢弃碰撞让位的临时位移，一次手势只产生一次布局提交；无合并时沿用 Grid 原移动/碰撞行为，锁定/窄屏不允许拖动合并。

history.ts 提供独立快照和本页100步历史。Grid 工具栏增加撤销/重做，支持 Ctrl/Cmd+Z、Ctrl/Cmd+Y、Ctrl/Cmd+Shift+Z；输入框及可编辑文本保留原编辑快捷键。布局提交、设置、导入、恢复、显隐、锁定、移动缩放、合并拆分可撤销，标签切换不记历史；新编辑清空重做分支。撤销/重做仍写入原布局存储，不改变业务数据，历史不随刷新保存。拖动和缩放期间暂禁撤销。纯函数测试和实际浏览器拖拽验证开关、合并/移动、历史快照和快捷键。

## 2026-10-17：Grid 面板标签合并

公共 Grid 工作台增加可选 tabs 布局字段（enabled/groups，组内 panels/active），三个可拖拽 Lab 解析器校验并保留该字段，旧布局保持不变。布局设置可开启标签合并、选择两面板/组进行合并、拆分与停用；组首拥有窗口几何，其他成员几何保留，显示转换和移动回写识别组窗口。独立显隐、当前标签关闭、专用定位激活、精确几何编辑与碰撞检查均按组处理。GridWindowContents 保留组成员挂载状态，提供可访问标签、左右键/Home/End 切换；锁定不阻止切换，窄屏沿用分组。标签配置随原存储键与 JSON 持久化，Puck 布局不受影响。测试覆盖三 Lab 往返、无效组拒绝、隐藏回退、组合并及拆分几何。

## 2026-10-17：整备人物独立技能仓库

整备 Lab 的 Actor 增加 skillStock，每个人物独立持有技能，Game.stock 只保存共享普通装备。inventoryCount 为面板、确认按钮及自动装配提供统一数量读取；装卸/替换、右键快捷操作、丢弃、最强装备和全部卸下按物品类别路由到当前人物技能库存或队伍装备库存。仓库标明当前人物，切换后数量同步。示例数据仍仅为页面会话，无业务数据迁移。专项测试验证无跨人物借用、返还/丢弃隔离、共享普通装备及快捷操作归属。

## 2026-10-17：整备界面对齐 Press Turn

从 Press Turn 原样提取通用 XP 控制台样式到 `labs/kit/draggable/xp-console.css`，Press Turn 与整备共同引用。整备三个入口使用同一 pt-app、标题栏、工具栏、窗口、按钮和表单样式；自身 style.css 仅负责紧凑的角色、装备、技能和仓库内容布局。移除整备旧深蓝样式及工作台内残留的整备专用深色覆盖，保留原布局坐标、存储键和整备规则。Press Turn 业务内容样式仍在其目录中。

## 2026-10-16：可拖拽 Lab 分类与公共工作台

Press Turn、整备、Clash 实现迁至 `labs/draggable/<name>-lab/`，首页增加独立“可拖拽 Lab”分组，每个 Lab 保留运行页、Puck、Grid 三入口。原 `labs/standalone/<name>-lab/` 只保留九个兼容跳转 HTML，保留查询参数/锚点；Vite 同时构建新入口和跳转页，Battle Lab 旧战斗入口直达新 Clash。

`labs/kit/draggable/` 从 Press Turn 提取 GridWorkbench、PuckWorkbench、Navigation、公共设置/几何转换及结构样式。三个 Lab 用配置声明面板渲染、专用按钮、默认布局、解析器、存储键、网格尺寸与主题，公共层不依赖 Lab。统一四角缩放、置顶、叠放/让位/阻止、补位、吸附/触发距离/落点预览、坐标微调、锁定显隐、自动保存/导入导出、窄屏只读单列、Puck 编辑预览/保存。各业务引擎、store、组件和主题保留在本 Lab。Clash 增加可选公共 settings、几何支持四分之一格，旧12列与补位行为保留；整备旧字段与新 settings 校验对应。原六个布局存储键不变，旧格式继续由原解析器迁移。

专项测试/类型配置及 package scripts 路径已迁移；`test:draggable` 验证共享转换、锁定/隐藏/窄屏保持旧几何、跨 Lab 隔离，`build:draggable` 生产构建18个新旧入口，不复制 public。架构与新增配置指南见 `labs/kit/draggable/README.md`。

## 2026-10-16：独立整备 Lab

`labs/standalone/equipment-lab/` 提供运行页、Puck 编辑器、Grid 工作台三个入口，接入首页普通 Lab 分组及 Vite 多页构建。六个共享状态的独立窗口为仓库、按钮列表、人物、信息、装备、技能，默认 JRPG 列表布局。model.ts 统一物品目录、有限库存及装备槽规则，技能与物理装备走相同装卸流程，主动/被动共用八槽；提供属性预览、最强装备、全部卸下、单份丢弃。示例人物和库存仅存当前页面，独立于 Press Turn。

Grid 支持自由叠放、不补位、四角缩放、锁定显隐、精度/阈值及几何微调；Puck 提供面板标题/高度和多列容器，设计模式禁用业务交互。布局分别存储 equipment-lab.grid.v1 / equipment-lab.puck.v1，导入校验隔离其它 Lab。专项检查为 tsconfig.equipment.json 和该目录 model/layout 测试，详见 README.md。

## 2026-10-16：Press Turn JRPG 整备面板与八技能槽

新增 PreparationPanel，选择双方角色后编辑武器/防具及八个有序技能装备槽；共享 PreparationOptions 提供替换、卸下、主动/被动筛选、技能仓库和攻防预览。角色 skills 保留为技能库存，skillSlots 是装配结果，兼容旧 disabledSkillIds；主动和被动共用八槽、同一技能不可重复，普通攻击是固定行动不占槽。applyPreparation 在任何改动前校验槽数、归属、重复及兼容字段，旧超额列表读取时最多启用八个。

Skill 增加 passive 类型与攻防加成；combatStats 动态合计已装配被动，伤害、自动策略、角色卡、观察报告读取同一有效数值，被动不可主动执行、未装配技能不可施放。示例增加未装配的力量/坚守心得，角色数据可编辑被动类型与加成。configurePreparation 用于配置编辑，不扣行动点；战斗 prepare 共用同一装配逻辑，仍扣一次普通行动。Grid v7 增至九窗口，旧布局在底部补可见整备面板并保留几何、锁定及设置；工具栏入口定位并置顶该窗口。Puck 同步注册 Preparation 并迁移补齐。

## 2026-10-16：Press Turn 撤回合并与扩展行动

恢复独立 BattlefieldPanel（回合/全员总览）与 PlayerPanel（行动者信息、面板内行动选项及目标信息）。Grid v6 回到八窗口，v4 保持原几何，v5 合并布局补回 player 并缩短总览、将冲突窗口下移；锁定、显隐、拖拽设置保留。Puck 增加 Overview 组件，旧 Player/战场布局补独立总览并恢复操控标题。

新增 prepare/escape/talk/observe。preparation.ts 提供示例武器与防具及装备攻防差额更新，已有技能以 disabledSkillIds 切换装配，原有技能定义保留；PreparationOptions 只编辑本地草稿，确认整备才原子应用并扣一次普通行动（用户确认），取消不扣点，加成不重复叠加。自动策略和手动施法均排除未装配技能。基础逃跑必定成功并用 escapedBy 结束战斗，禁止继续行动/换阶段，重开清除状态；基础对话提供固定警戒回应，观察报告真实资源、攻防、装备、相性和已装配技能，对话与观察各扣一次普通行动，结果展示在面板与日志中。

## 2026-10-16：Press Turn 战场合并

BattlefieldPanel 合并 TurnPanel、BattlefieldRoster 与 PlayerActions，双方角色卡片直接承担攻击、治疗和换手选人，分别标记行动者、可选目标与已选目标；全体技能标记所有有效角色。移除重复行动者/目标基础卡与 Grid 独立 player 窗口。Grid v5 为七面板，兼容 v1–v4，合并旧 battlefield/player 的可见性及空间、扩大战场并下移冲突窗口，保留布局设置与锁定。快捷排列改为“战场置顶”。Puck Player 兼容渲染同一战场，旧操控窗口改名并移除指令窗口的重复 Turn。

## 2026-10-16：Press Turn 统一行动确认

PlayerPanel 改用 PlayerActions 的统一“执行行动”：普通攻击、技能、防御、换手、空过共用确认流程。有选项时直接在操控面板行动列表下方展开目标、技能或存活队友 UI，无选项时选中后直接确认；取消不执行。actionContext 统一推导有效选项与确认条件，BasicPanel 复用于行动者及内嵌选项的目标概况。普通攻击为固定零 MP 物理单体行动，即使删除对应技能也可执行。引擎增加 attack/swap/skip；用户确认换手、空过均沿用原让过的半点规则，换手指定队友、空过顺序轮转，点数耗尽仍切换敌方阶段。旧 pass 保留兼容自动策略，日志统一称空过。

## 2026-10-16：Press Turn Grid 布局手感设置

碰撞处理增加 overlap“自由叠放”，使用 allowOverlap 的无补位策略，自动关闭 autoCompact，精确输入也允许重叠。窗口点击/键盘聚焦时提升层级，拖动窗口临时置顶；层级为当前会话 UI 状态，几何与 overlap 设置随布局保存。保留网格吸附、工作区边界及窄屏单列显示。

Grid 工具栏增加“布局设置”，支持拖动触发距离、12/24/48 列精度、自动补位、独立碰撞处理和窗口/落点框预览。默认 6px、24 列、关闭向上补位并允许碰撞让位；旧设置缺失 collision 时补 push，阻止碰撞须单独选择 block。GridSettingsPanel 支持窗口位置/尺寸输入并拒绝重叠，锁定或窄屏时禁用微调。“操控面板放到总览左侧”通过 gridPlacement.ts 将两窗口顶部并排、自动缩窄总览并将冲突窗口下移，保留隐藏窗口几何。布局逻辑坐标支持 0.25 格，渲染时按精度缩放并反算拖动结果，切换精度保持原几何；settings 跟随 v4 布局保存与导入导出，旧文件缺失设置时补默认值。

## 2026-10-16：Press Turn Grid 战场总览

Grid 增加独立 BattlefieldPanel，复用 TurnPanel 展示回合/阶段、大小行动点与行动者，双方全员概况同步显示 HP/MP 资源条与数值、攻防、存活人数和行动/防御/倒下状态。Grid 指令窗口移除 TurnPanel 并改称“行动指令”；Puck 保留独立 Turn 组件。Grid 格式 v4 增至八面板，默认总览置顶，下方四列；读取 v1/v2/v3 时保留旧窗口几何、显隐与锁定，在已有窗口下方追加可见总览，存储键保持不变。

## 2026-10-16：Press Turn 双方数据面板与自动一步

角色数据恢复为我方/敌方两个 FieldEditorPanel，绑定独立的 selected[side]；PlayerPanel 对外改称“操控面板”，明确显示当前操控方。autoAction.ts 提供确定性单步选择策略：只选可支付 MP 且目标存活的技能，避开无效/反射/吸收，评分考虑弱点、伤害、击杀和受伤队友治疗；无安全技能时让过。store.autoStep 原子更新选中技能/目标，并通过既有引擎与掷判模式执行恰好一次行动，不启动循环。自动理由写入独立日志。

Grid 格式 v3 增至七面板，默认四列展示两方编辑、操控、行动点/日志；兼容 v1/v2 布局。Puck FieldEditor 增加 side 属性，旧合并编辑组件拆为左右两个窗口，旧玩家操控窗口改名。运行页、编辑器和 Grid 共用更新后的组件。

## 2026-10-16：Press Turn 数据编辑与玩家操控分区

Press Turn 的双方编辑器合并为“场上角色数据”，用带队伍标识的角色标签编辑场上任意单位，支持分别新增我方/敌方。新增 PlayerPanel 显示实时行动者与选中目标的 HP/MP、攻防、相性，并提供技能、目标选择和执行/防御/让过。原“行动点与指令”只保留行动点/阶段与行动者调试、掷判模式、主动换手；结算与扣点摘要独立为日志面板。Grid/Puck 共用组件，Puck 设计模式仍禁用业务操作。

playerContext.ts 从当前战斗统一推导显示/提交的目标，治疗切到己方、死亡或删除目标自动回退；目标与掷判模式存在 store 中，多个 Player/Command 组件同步。Grid 布局格式 v2 将旧 left/right 映射到 field/player；旧 Puck Team 组件转换为 FieldEditor/Player，嵌在指令窗口的日志迁成独立窗口。保留已有几何/锁定/显隐，存储键不变。

## 2026-10-16：Press Turn 大小行动点独立 Lab

`labs/standalone/press-turn-lab/` 新增 index.html 运行页、editor.html Puck 编辑器、grid.html Grid 工作台，接入首页普通 Lab 和 Vite 多页构建。独立 types/data/store/engine，未导入 Clash 战斗代码。按用户确认规则实现大/半行动点、弱点/暴击奖励、未命中双消耗、无效/反射/吸收清空、存活人数补点、行动者轮转、治疗/防御/让过、全体攻击结果优先级及胜负。双方手动操作，支持强制命中/暴击/未命中复现测试。

XP 风格队伍/技能/相性、行动点与指令、规则、日志和运行数据控件供三个入口共用。布局校验后分别存入 press-turn-lab.grid.v1 与 press-turn-lab.puck.v1；战斗状态仅存在当前页面内存。按当前配置重开保留编辑并恢复资源；恢复示例重建队伍。说明与代码地图见该目录 README.md；专项检查使用 tsconfig.press-turn.json 与 engine/layouts 测试。

## 2026-10-16：Grid 单位与技能纵向合并

`grid/UnitParameters.tsx` 按单位摘要、名称、技能标签与骰子编辑器、基础参数、特殊状态的顺序在同一窗口常驻展开。单位和技能仍保留项目标签，不增加功能切换页。Grid 默认四窗口，左右单位各占两行高度；旧六窗口布局完整校验后将各侧技能面板高度加到单位面板，并移除独立技能面板，保留其余位置、显隐和锁定。Puck 装配保持独立。

## 2026-10-16：单位与技能标签页

Grid、Puck 业务控件和完整参数页统一使用 `shared/EntityTabs.tsx` 与 `CombatEntityTabs.tsx` 管理单位/技能。标签切换详情、新建即选中、重命名同步更新，支持横向滚动、方向键与 Home/End；设计模式禁用业务操作。属性枚举保留下拉框。

store 的新增单位动作同步选中；删除选中单位/技能时优先选右侧相邻项，再选左侧项，清空后显示空态；删除非选中项保留当前选择。技能 ID 改用 UUID，避免快速连续新建重名 ID。业务规则与布局持久化保持原样。

## 2026-10-16：XP 工业控制台与紧凑战斗参数

Clash Grid 使用 XP 风格标题栏、系统按钮、凹陷输入框和底部实时状态栏。`shared/xp-console.css` 同时统一 Grid、Puck 运行页及其画布控件外观；`grid/xp-grid.css` 定义工作台窗口与参数表。压缩标题、间距、控件和网格行高，默认六个窗口按三列两行展示，不通过放大内容填满剩余桌面。

`grid/UnitParameters.tsx` 将原折叠单位编辑器改为常驻的紧凑参数与状态表，复用现有 store，支持新增、删除、切换单位及参数修改；删除选中单位后选中剩余第一个单位。原有 Grid/Puck 保存布局保留，恢复默认布局使用新的六窗口排列。

## 2026-10-16：Grid 战斗逻辑工作台

安装 `react-grid-layout` 2.3.0，在 `labs/standalone/clash-lab/grid.html` 增加独立工作台，并接入首页、Puck 运行页与 Vite 构建。使用 v2 GridLayout/useContainerWidth，支持单位、技能、战斗日志和运行数据面板的拖动、缩放、显隐与布局锁定；业务控件始终可操作，复用原有管线。

`grid/` 管理工作台及布局边界，`shared/CombatWidgets.tsx` 与公共样式供 Grid/Puck 复用。几何、显隐和锁定状态校验后自动保存到当前浏览器 `clash-lab.grid-layout.v1`，与 Puck 的布局独立；支持 JSON 导入/导出，不持久化战斗数据。小于 900px 时只做单列显示转换，不覆盖桌面布局。说明见 `labs/standalone/clash-lab/GRID_GUIDE.md`。

## 2026-10-16：Puck 战斗界面编辑器

安装 `@puckeditor/core`，在 `labs/standalone/clash-lab/editor.html` 提供独立编辑入口，加入首页普通 Lab 导航和 Vite 构建。`puck/` 保存组件配置、布局数据边界和运行/编辑界面；默认运行页通过同一配置的 Render 展示布局，原完整参数编辑器保留在 `index.html?legacy=1`。

首批组件包含标题、网格、卡片、单位状态、单位/技能控制、技能详细编辑器、战斗动作与日志。组件订阅现有 Zustand 状态，设计模式禁用业务操作，交互预览运行原管线。布局经校验后保存到当前浏览器 `clash-lab.puck-layout.v1`，支持 JSON 导出/导入；不写项目预设、不发布云端、不保存战斗状态。说明见 `labs/standalone/clash-lab/PUCK_GUIDE.md`。

## 2026-10-16：Clash 独立战斗逻辑 Lab

原根目录 `clash/` 迁至 `labs/standalone/clash-lab/`，入口统一为 `index.html` 与 `clashLabMain.tsx`，先初始化战斗 API、管线插件和示例阵营，再挂载 React 界面。首页普通 Lab 分组和 Vite 生产构建接入 Clash Lab；Battle Lab 的 `combat-test.html` 跳转到新地址，并纳入构建。

当前管线、插件、编辑器和 Zustand 状态均为 Lab 自包含的实验战斗实现，不依赖组合式 Host，也不启动主游戏场景。保留原有拼点与回合结算语义；稳定后再按游戏复用需要抽取业务能力到 `core/`。`typecheck:clash` 更新到新目录，并显式覆盖原来将自身排除的 exclude。`test:clash` 验证初始化、固定骰子下的护盾/HP、烧伤结算和无有效技能时的拒绝行为。

## 2026-10-16：Lab 目录与入口分组

Lab 页面从 `tools/` 迁移到 `labs/`：独立实现的页面归 `labs/standalone/`；使用 `createLab + modules + catalog` 的 9 个地牢页面归 `labs/composable/`。Lab 基础设施与可复用模块分别归 `labs/kit/` 和 `labs/modules/`。分类依据是页面装配方式，不代表功能数量或新旧程度。

根 `index.html` 与 Vite 多页构建入口按组合式 Lab、普通 Lab、工具、应用分组。独立资源编辑器、Entity 编辑定义、现有公共工具组件和历史 game-runtime 仍在 `tools/`；游戏业务能力继续归 `core/`。路径引用、测试命令、专项构建与验证工具已同步迁移；旧 Lab URL 改用 `/labs/standalone/…` 或 `/labs/composable/…`。目录规范见 `labs/README.md`。

## 2026-10-14：对话与选项合并

V5 节点统一为 choice/condition/event 三类。choice 同时保存对白和选项出口，新建时默认一条对白和一个“继续”选项；可在同一卡片增加对白或选项。编译后的 choice 指令包含 lines 与 choices，单选项和多选项使用同一结构。唯一 village_gate 示例已更新，不提供旧 dialogue 类型兼容或迁移。

# Babylon.js Better 项目地图

## 2026-10-14：Dialogue Map V5 四类卡片与显式编译

对话图直接采用 V5，删除 V1–V4 迁移及 legacy 规则读取。DialogueEditorNode 按 dialogue/condition/choice/event 区分：对白属于对话节点，判断表达式属于判断节点，选项文本属于 choice 出口，事件节点声明 send/wait 模式及协议参数。连线仍独立存储 from/to 节点与端口，connectDialogueNodes 不替换已有目标；每个出口至多连接一条线，入口允许多条线汇入。草稿允许悬空连线及未完成规则。

Dialogue Map Canvas Lab 提供四种卡片创建按钮、节点类型与规则摘要、独立判断/事件 Inspector 和逐条删除连线。保留文字测量、鼠标锚点缩放和撤销重做。保存接口校验可读写的数据形状及出口连线数量，流程语义由显式“检查／编译”处理；诊断可定位节点、端口或连线，草稿修改或入口切换后旧编译结果失效。dialogueCompiler.ts 输出独立 instructions 数据，错误阻止编译，未接出口、不可达节点及无结束出口流程只警告；未接分支编译为结束。旧端口运行器移除，本批不执行 Lab 事件或读取运行内存。

判断节点的“成立／不成立”出口固定为两个，编辑器不允许添加、删除或修改其分支，V5 文档保存也校验这个不变量。画布连线只能从输出圆点拖到输入圆点；出口行、卡片内容及 Inspector 目标选择不再创建连线，拖动时显示虚线预览。

同一节点的出口不能连回自身入口：画布拖线松开时拒绝并提示，connectDialogueNodes 拒绝该连接，V5 客户端与 Python 保存校验也拒绝外部写入的自连线。不同节点组成的循环仍由编译诊断按原规则处理。

画布在已占用出口不启动拖线，并提示先删除旧连线；多个出口可拖到同一入口汇流。connectDialogueNodes 与 V5 客户端/Python 保存校验都拒绝同一出口的第二条线。

python/dialogue_rules.py 与 server.py 仅接受 V5 草稿；village_gate 已替换为包含四类卡片、共享内存判断、发送/等待示例事件的新流程。示例协议目录仅是编辑元数据。验证用例更新为 V5，并覆盖草稿保存、编译、节点规则、排版和缩放。


## 2026-10-14：Dialogue Canvas 鼠标锚点滚轮缩放

`core/ui/node-graph/graphViewport.ts` 增加 zoomGraphViewAtPoint、normalizeGraphWheelDelta 和 zoomGraphViewWithWheel：先记录鼠标所在的世界点，变更 scale 后同步反算 x/y，保持该点的屏幕位置。滚轮 pixel/line/page 单位统一为像素，单次增量限制 ±200，使用指数缩放；比例继续限制为 0.3–2.2，达到边界或增量为零时保留原 view 引用和位移。Dialogue Canvas 用 passive:false 原生 wheel 监听接入，使用画布局部 CSS 坐标，不乘 DPR；卸载清理监听，拖动/连线期间忽略缩放。

本批只接入 Dialogue Map 编辑器，其他 Lab 的缩放行为保持原样。`graphViewport.test.ts` 验证平移后及不同锚点的不漂移、反向滚动恢复、滚轮单位、触控板小增量和缩放边界；纳入 test:dialogue-map。实际页面确认 50%→110% 放大后原鼠标坐标仍命中同一输出端口。

## 2026-10-14：Dialogue Canvas 字体笔画安全区与像素对齐

`dialogueCanvasText.ts` 使用 alphabetic 基线和实际 glyph ascent/descent/左右边界，将字形放在原裁剪区内部的安全位置；字体大小、绘制坐标按 DPR 对齐，屏幕字号至少 10px。排版字体提高到正文 12px/标题 14px，行高 18px；世界排版预留笔画与取整空间，渲染时按当前字号重新检查单行宽度。90% 以下使用简略文字，45% 以下隐藏正文，仅保留节点概览；节点几何仍不随缩放改变。标题与 PREVIEW 按屏幕字体宽度及安全区分配空间。文字在本节点的背景、高亮、分隔线和端口之后绘制，保持其他节点原有叠放关系。

`codex-tools/dialogueTextVerification.html` 对比旧版顶部基线裁剪与新绘制方法，在 8 种缩放、DPR 1/1.25/2 下比较裁剪/未裁剪的字形像素，并确认两行均有绘制；24 组检查中新绘制没有丢失笔画像素。回归测试覆盖实际字形边界、像素对齐和阅读模式。原有换行、末行省略、共享命中布局及 Vite 测试缓存隔离继续保留。

## 2026-10-14：Vite 开发与验证服务依赖缓存隔离

`vite.config.ts` 将正常开发服务的 cacheDir 固定到 `node_modules/.cache/vite-dev`。使用 Vite createServer 的模块/UI 回归测试和 Scene Environment 浏览器验证各自使用 `node_modules/.cache/vite-tests/<测试名>-<进程 ID>`，不再与开发服务或其他测试共用依赖元数据。修复临时测试服务覆盖默认 `.vite/deps` 后，正在运行的 Dungeon Map Canvas 继续请求旧 Three.js/OrbitControls 预构建版本并返回 504 Outdated Optimize Dep 的问题。配置更新后由 Vite 自动重启并重建开发缓存，不修改预设、模型资源或 Python 数据服务。

## 2026-10-14：Dialogue Canvas 文字测量、换行与区域裁剪

`core/ui/canvas-text/canvasTextLayout.ts` 提供可注入测量函数的纯文字排版：按实际宽度省略、显式换行、英文单词优先换行、长单词拆分、grapheme 完整性和最大行数。Dialogue 编辑器使用 `dialogueCanvasLayout.ts` 的独立 Canvas 按世界坐标字体测量，通过 WeakMap 缓存不可变节点的排版结果；缩放和 DPR 不改变节点几何。

`core/dialogue-map/dialogueNodeLayout.ts` 可接收测量函数，保存行内文字块并按实际行数向上对齐网格：说话者/输出标签单行，正文最多 3 行，输出摘要最多 2 行，末行省略。绘制、命中、连线端口、适配视图、Inspector 高度及诊断共用同一份测量布局。标题为 PREVIEW 预留空间；`dialogueCanvasText.ts` 每个文字区域独立裁剪并恢复绘图状态，不压缩字形。简略视图保持单行宽度省略，关闭说话者/正文显示时不绘制对应块。保持节点保存的位置和设定高度，文字增长只增加派生的最小/实际高度，不修改 schema。

`npm run test:dialogue-map` 增加文字宽度、中文/英文/手动换行、emoji、窄节点、行高/端口及裁剪状态回归；通过生产构建页面验证实际换行、省略及放大后的命中位置。

## 2026-10-14：Dialogue Map V4 规则与可视化编辑

`core/dialogue-map/` 写出 schemaVersion 4，保留统一节点、输入/输出端口与连线。condition 使用 compare/all/any/not；值引用支持 literal 或 memory 的 key + path。effects 使用带 eventType/version/payload 的事件对象；接收事件也保存协议版本。V1–V3 读取后统一为 V4，旧条件和效果字符串保留为显式 legacy 对象，不猜测表达式含义。dialogueRules.ts 负责解析、结构/目录校验及摘要；草稿通过 structuredClone 复制，保存时校验，未完成规则不妨碍继续编辑。

`labs/standalone/dialogue-map-canvas-lab/DialogueRuleEditor.tsx` 提供递归条件组、共享内存字段和常量编辑、接收/触发事件、参数添加/删除/重命名、事件排序与显式旧规则转换。dialogueRuleCatalog.ts 是独立编辑器的静态字段/事件目录，首批覆盖玩家状态、地图尺寸、会话状态和三种 Dungeon 事件；未登记引用可手填，显示警告，目录不分配运行内存。Canvas 显示出口规则摘要。dialogueHistory.ts 保留最多 100 次文档库编辑，支持撤销/重做；输入框内保留原生文本撤销，画布范围支持 Ctrl+Z、Ctrl+Shift+Z/Ctrl+Y。

`python/dialogue_rules.py` 校验 V4 规则，`/api/dialogue-map-presets` 接受 V1–V4。编辑器按目录额外检查字段类型与必需参数，结构错误阻止保存，未登记引用和 legacy 给出警告。现有 Core runtime 的条件调用扩展 evaluateRule，保留 legacy evaluator，返回结构化 effects；本批不连接 Lab 内存或执行事件。运行规则与游戏 UI 文档继续分离。

验证：`npm run test:dialogue-map`、`npm run typecheck:dialogue-map`、`python -m unittest discover -s python -p test_dialogue_map_v4.py -v`。`codex-tools/buildDialogueMapLab.mjs` 独立构建编辑器；使用生产构建预览验证真实编辑操作、撤销/重做和面板宽度，不写入用户的预设保存服务。

## 2026-10-14：三面板拖动分区与场景纹理资源分析

左侧工作区升级为对象、材质、纹理三个独立面板，默认对象在左、材质与纹理在右上下排列。sceneEnvironmentDockLayout.ts 管理受校验的二叉分区树：拖动标题栏到其他面板的上下左右边缘可重新分区，落点预览、分区尺寸拖动／键盘调整／双击重置、独立显隐折叠、上下／左右快捷排列和恢复默认布局均沿 sceneEnvironmentWorkspace.tsx 实现。面板 DOM 保持挂载以保留搜索与滚动；隐藏后剩余面板占满区域，布局通过 workspace:v2 保存并读取 v1 显隐、边框与宽度偏好，损坏布局回退默认。第一版不合并标签页。

sceneEnvironmentTextures.ts 以实际 InternalTexture 身份建立纹理资源目录，统计所有模型与几何材质的引用对象、材质、用途、分辨率、mipmap 和估算显存；复用引擎保存的解码图像、编码图像缓冲或已有图像 URL 展示缩略图和详情预览，不进行 GPU 像素读回，也不重新加载模型文件。编码缓冲生成的 Blob URL 在目录替换和卸载时释放。材质行增加可关闭的纹理显存与共享提示，纹理行显示尺寸与显存。资源选择和对象选择共用关联状态，点击材质／纹理关联选中全部使用对象，其他列表保留完整内容并高亮关联条目，Inspector 可在引用材质和对象间定位，不改写搜索或过滤。

UV Worker 队列扩展到模型、材质和纹理三个口径。meshesUvTextures 按 SubMesh 材质与实际 GPU 纹理筛选区域，相同 UV／索引缓冲和纹理变换去重；材质与纹理的覆盖率合并所有使用者的区域并集，不相加模型百分比，继续使用 128×128 栅格估算、像素面积加权与未知数据提示。仅开启 UV 开关后串行后台计算，关闭保留缓存，资源变化重建目录与缓存，切图／卸载取消旧线程。纹理汇总独立于显隐、搜索与视野。

## 2026-10-14：场景材质与对象双面板工作区

Scene Environment Lab 的左侧工作区通过 sceneEnvironmentWorkspace.tsx 管理对象／材质面板：上下或左右排列、独立隐藏与折叠、交换顺序、内部比例和外侧宽度拖动（分隔线支持键盘，双击恢复尺寸）。顶部保留恢复按钮，两面板都隐藏后释放场景宽度，布局以 scene-environment-lab:workspace:v1 保存，不写场景声明。宽度随窗口空间约束，重排后通知引擎调整画布。

sceneEnvironmentMaterials.ts 在装载和材质更新后按实际 Material 身份收集模型 SubMesh 及基础几何材质，模型／几何使用者去重，同名不同资源独立展示。材质列表沿用 ObjectHierarchy 的搜索和选中样式，点击只关联选中使用者，不修改对象搜索或滚动；独立材质选择状态使 Inspector 展示资源类型、纹理统计和可定位的关联对象，普通对象选择切回对象属性。原有单 Gizmo 仍只作用于最后选中对象。

sceneEnvironmentSelectionEdges.ts 提供可关闭的黄色三维包围外框（并非像素轮廓后处理），只针对选中对象生成不参与拾取的 LinesMesh，独立处理共享硬件实例，不修改源模型／材质或阴影；仅选中对象的包围信息随渲染同步，坐标未变时不更新线缓冲，隐藏、取消选择、切图和卸载释放相关资源。材质与外框回归测试覆盖资源身份、使用者去重、几何对象、实例隔离、变换更新及释放。

## 2026-10-13：场景环境层级列表显示设置

Scene Environment Lab 左侧列表固定在面板宽度内，长名称省略并在悬停时显示完整名称。顶部工具栏在「挂点标记」右侧提供「面数」与「对象种类」独立切换按钮，亮色表示开启；面数位于种类左侧，偏好以 scene-environment-lab:hierarchy-display:v1 保存到浏览器，默认面数关闭、种类开启，不写场景预设或触发场景重建。工具栏与列表通过同一显示状态订阅同步，右键菜单保留对象创建操作。

环境 Adapter 在实例装载时按 ModelEntity.meshes 统计模型自身的三角面，基础几何按实际网格统计；不递归包含其他挂载对象、编辑标记或隐藏的实例源副本，切换显示仅查询已读数值。共享 ObjectHierarchy/SceneEditorHierarchy 提供可选行元数据与种类显示参数，其他消费者保持原默认布局与行为；面板宽度约束仅作用于 Scene Environment Lab。

底部场景信息区展示当前已加载场景的模型数量、模型平均三角面数（最多一位小数）和模型总三角面数；每个模型声明实例分别计入，不含基础几何体、编辑标记，不受视野裁剪或列表筛选影响。成功装载新实例时从 Adapter 缓存汇总一次，变换和显示开关不进行每帧统计，加载失败继续显示当前已加载场景的数据。

sceneEnvironmentTextureStats.ts 在模型加载与材质增量更新成功后收集模型材质实际引用的纹理，以 InternalTexture 身份去重，缓存单模型明细与全场景汇总。底部显示纹理数量、平均/总估算显存，模型 Inspector 显示名称、实际分辨率、mipmap 和估算显存；包含普通格式、常见块压缩格式、立方体/数组/3D 与 mip 链，未知格式、未就绪和渲染目标显式列为无法估算，平均仅使用可估算资源。统计仅覆盖模型引用纹理，不包含独立场景环境、阴影纹理或驱动开销，不解析文件字节、不读回像素、不进行 UV 分析或每帧扫描。

工具栏「纹理尺寸」开关控制模型列表行内的分辨率，位于面数左侧，默认关闭并沿用显示偏好保存；同模型的相同分辨率合并，多种尺寸显示首种与额外种数，悬停列出全部纹理名称和尺寸，无纹理模型明确标注。行内直接读取缓存，不需要逐一打开 Inspector。

工具栏「UV 覆盖率」按需开启模型行的 UV 百分比，默认关闭并保存偏好。sceneEnvironmentUvCoverage.ts 按实际 SubMesh 材质、UV 通道和纹理矩阵提取三角形，后台 Worker 使用 128×128 栅格扫描线估算区域并集，处理 clamp/repeat/mirror，相同 GPU 纹理合并，多纹理按像素面积加权；悬停显示逐纹理结果和估算口径。无纹理、缺失 UV、非普通二维映射、未知或超出分析预算的数据明确显示 UV —，不作为零覆盖率。主线程按模型串行提交，开启时分析、结果缓存，关闭或切图/材质更新/卸载时终止 Worker，重新开启复用缓存；变换和每帧渲染不触发分析。该指标不表示显存节省比例，也不分析透明像素和视野可见度。

## 2026-10-13：真实 Dungeon 场景的静态变形缓存与格子绘制

变形注册表在读取世界矩阵前先同步父链，用公共 markAsDirty/computeWorldMatrix 的非强制路径处理同一 Render ID 的编辑，避免强制重算父链导致兄弟对象互相失效。缓存保留实际世界矩阵快照：版本号改变时比较矩阵值，姿态未变就复用变形矩阵、逆矩阵和包围盒；真实姿态、设置、材质变化和动态骨骼/顶点/Adapter 保持更新。回归覆盖嵌套兄弟对象、连续帧、外部强制矩阵更新及同帧父节点/单个模型编辑。

`labs/modules/dungeon/dungeon-grid/dungeonGridDebugMesh.ts` 将全部格子 Debug 盒按 8×8 空间块构建静态 Thin Instance 缓冲，每块保留原盒子材质线框和实例化粗边线，父节点继续承接俯视比例，隐藏/切图/卸载沿原根节点释放资源。19×19 地图由 361 个 Mesh 改为 9 个空间块，仍由块包围盒进行视锥裁剪；不改变格子数据、选择、颜色、透明度、线宽或阴影档位。

`test:dungeon-grid-rendering` 验证格子位置、分块数、实例总数、样式、父变换及资源释放。`codex-tools/dungeonRenderVerification.html` 验证真实 dungeon-agent-lab 的静态缓存、父节点编辑及 Debug 绘制数，并在正交/透视下对比分块格子与原独立盒子的像素。当前 crossroads 在同一测试视角下，227 个静态网格连续 50 帧无变形重算；全部格子开启时主画面 277 次绘制降为 51 次，原 40 次阴影绘制保持，两种投影的像素对比一致。此验证使用软件 WebGL，不证明用户实体 GPU 的 60fps。

## 2026-10-13：场景预设控制完整渲染预热

场景预设新增可选 `renderWarmup: { enabled: boolean }`，缺省关闭，沿场景继承并支持显式 false 覆盖；Scene Environment Lab 的场景属性提供「加载时预热全部场景」，声明保存沿现有目录 API。crossroads 开启，其他预设保持原行为。

`core/scene/sceneRenderWarmup.ts` 在最终光照、阴影、视角及视觉变形就位后，对全部当前可绘制网格（含视野外硬件实例）启动完整材质/阴影就绪检查，暂时跳过视锥裁剪，执行两次真正的主画面/阴影/深度渲染并等待图形提交；调用方用不透明加载层遮住画布并暂停正常渲染/输入。结束、异常、取消均恢复裁剪，按 Scene 串行，超时不作为成功。隐藏源网格和禁用旧地图不参加绘制。

Dungeon Loader 保持运行时暂停，先发布新领域内存并等待地图监听者应用最终视角/变形及角色，然后预热，最后提交 Session ready、完成切图请求并释放加载层。取消信号覆盖整个加载和预热阶段。预热失败保留失败提示与暂停，可重新加载或从侧栏切换地图；卸载释放失败层。场景编辑器完整加载也预热，原变换/材质增量路径保持即时编辑，不触发整场景预热。

`test:scene-warmup` 覆盖关闭、视野外对象、取消/超时、并发恢复，以及真实 Loader 通知顺序、准备期间暂停、失败重试和关闭开关。`codex-tools/sceneWarmupVerification.html` 使用真实 crossroads 模型与阴影/变形/深度，先在场景外预热，再浏览检查是否新增着色器编译。

## 2026-10-13：移动查询与 Debug 摘要优化

`core/dungeon-obstacle/dungeonObstacleIndex.ts` 在每个 Traversal Session 构建按格子/侧边归类的静态放置索引；通行、斜向切角及玩家地图外移动仅查询相关桶，原障碍启用 Map 仍为权威状态，开关无需重建索引，候选地图拥有独立索引。保持原扫描结果顺序，地图结构重新装载时重建。

`DungeonPlayerMovementOptions.onBlockedAttempt` 在 Core 已有预检后同步执行受阻接管，返回 true 时不创建动作或预约。Lab 不再先调用独立 inspect，同一次正常移动由三次检查减为 Core 预检加 Resolver 最终仲裁检查，保留回调/世界坐标解析之后的权威验证。玩家和 Agent 的 JSON/控件刷新改为独立 Debug 任务，4Hz 合并刷新且隐藏时跳过；模拟仍按帧更新 3D 姿态，格步规则顺序和仲裁/提交/回退不变。

玩家摘要至多读取 20 个活动请求，只查询这些请求涉及的格子和交叉点预约，障碍仅输出前 20 项及总数；不再遍历完整预约表。Resolver/MovementControl 的 debugActiveMoves 支持可选上限，默认保持完整输出。完整数据沿原共享内存分页检查，地图切换时释放旧 Debug 订阅，卸载注销两个调度任务。回归覆盖索引顺序/开关/局部查询、受阻接管和检查次数、模拟阶段不序列化、隐藏跳过和有界摘要。

## 2026-10-13：模块级 Lab 性能统计工作台

实时悬浮窗和工作台通过 `runtime/nativeBridge.ts` 识别 Electron，由主进程汇总应用关联进程内存。浏览器在支持跨源隔离测量时显示网页内存估算，缺少结果时读取 JS 堆。Vite 开发和预览仅为地牢交互 Lab 文档启用跨源隔离。Electron 的 `--dungeon-interaction-lab` 参数把主窗口入口指向该 Lab。

`labs/kit/performance/` 提供 LabPerformance 和全窗口统计面板，createLab 自动安装，运行采集默认关闭。Host 在 scoped scheduler 注册时包装任务和启用判断，不修改 Core SystemRunner 调度规则；LabCommunication 可选计时钩子按接收模块统计监听/处理入口，原请求、Promise、异常隔离和发布行为保持。setup/start/dispose 独立记录，Host 调度、相机、scene.render 单独归属。

调度计时按模块/阶段/任务 ID 同时保存任务明细；玩家与 Agent 的 simulation/update、debug/debug-summary 可在「模拟与 Debug 任务」视图分别比较。实际运行与启用判断分列计数/耗时，每个任务有含零帧的平均/P95/峰值；晚出现任务补齐有界零帧样本。沿原计时区间汇总，不引入重复计时，模块总计及 categories 保持原口径。导出 version 1 新增 modules[].tasks；旧报告需重新采集。未改变调度、移动或同步格步规则，玩家入口直接调用的未计时 Agent 规则仍包含在玩家模拟中。

界面按模块显示次数、同步累计、平均/P95/最大每帧及每次入口耗时，运行/生命周期/异步完成分开，支持搜索、排序、开始/停止、清空、JSON 导出。同步栈扣除已测子调用，不跨 await 保留栈；Promise 完成仅记录经过时间。停止、清空和卸载后丢弃旧异步结果；样本每统计项最多 1024，UI 可见时 1Hz 刷新并复用行。直接 DOM、定时器、独立 Observable、await 后续和 GPU 不自动归属，帧间通信仅计入累计/每次指标。新增 test:lab-performance 与说明文档。

## 2026-10-13：编辑与调试界面的重复工作优化

Scene Environment Lab 通过 prepareSceneEnvironmentDeclaration 复用当前解析结果，候选仍完整校验一次，WeakMap 按不可变历史版本缓存解析库；普通提交由四次整库解析减为一次，撤销/重做复用缓存，历史相等比较跳过未变化的声明引用。Adapter 按目标 ID 同步，并只给实际变化的变换赋值和强制计算矩阵；场景级批量同步仍检查全部声明。隐藏挂点标记、隐藏/折叠相机面板停止后台更新，面板展开同步当前相机并保留未应用草稿。

通信和共享内存图平移/缩放仅更新画布变换，选中仅更新原节点/连线样式，内存节点拖动复用节点及相邻连线。通信规范/关系/历史按内容变化更新，历史按 messageId 一次建立索引；共享内存模块卡片保留 DOM，仅更新摘要和 revision。可见内存值仍保持原 4Hz 采样。回归验证对象身份、隐藏更新计数、矩阵计算次数、继承校验以及原选择/搜索/历史行为。

## 2026-10-13：通信系统选中与搜索分离

模块通信系统沿用共享内存面板的单一 `kind + id` 选中状态：选中模块仅高亮其直接发布/监听连线，选中事件高亮其入线/出线，仅选中对象显示选中边框。点击模块、事件或详情中的事件链接保留当前搜索、筛选、图中节点及画布视角；重复选中同一对象保留历史记录选择、参数展开状态和详情滚动，切换对象才重置。模块详情列出声明发布、实际发布与当前监听事件；搜索仅由手动输入改变。通信和共享内存图点击空白取消选中，平移不取消选中。通信面板回归覆盖直接连线范围、重复选择、鼠标/键盘选择、详情跳转、搜索和视角保留以及空白取消。

## 2026-10-13：场景环境编辑器变换增量预览

`labs/standalone/scene-environment-lab` 的历史提交先比较已预览配置：仅改变模型、几何体、空节点的位置/旋转/缩放或点光/方向光位置时，通过现有 Adapter 同步原节点，不再重新导入模型或创建材质、动画与阴影。Inspector、Gizmo、批量变换及撤销/重做共用此路径；资源、几何体、层级和其他声明变更保留原重建流程。手动加载与 CSM Debug 切换不使用变换快捷路径。浏览器回归检查变换前后模型、材质、光源、动画和阴影对象身份及实际节点值。

## 2026-10-12：2D 移动权威状态归属整理（第一步）

组合式 Dungeon 在 `.memory.ts` 分配候选玩家/障碍、通行与移动状态，再注入 Core。Loader 在存档/入口恢复和系统准备成功后发布同一份候选数据；失败不替换旧共享状态。Core Runtime 仅保留玩家字段的兼容门面，Traversal/Resolver 直接操作传入的数据；实占位、路径预约及反向索引、移动请求、Actor 请求索引、请求序号和配置均由领域共享数据持有。订阅者和可重建执行索引仍属于能力实现，不创建第二份业务状态。无 Lab 的便捷 Core API 保留原默认分配以兼容已有调用。

Agent 在准备阶段由 dungeonAgentStorage.memory.ts 分配基础状态、活动 Agent ID 索引、完整动作、Controller 覆盖/内部状态、寻路计划/预约同步标记、设置、回合与决策计时；Core Agent 门面反向读写这些领域记录，替换动作/路径无需复制同步。成功切图通知时发布五块原有内存，失败候选不覆盖旧会话；旧活字段适配函数仅作为兼容入口保留。未统一推进、未改变玩家/Agent 调度、同步格步优先级、仲裁、提交/回退规则或存档格式，未引入特殊效果。

新增 dungeonStateOwnership.test.ts（纳入 test:lab-memory），验证状态实际归属、配置/对象替换、占位提交、抢占连续回退、反向索引清理、Agent 计时/计划/覆盖、失败候选隔离与存档恢复。模块集成继续覆盖地图切换与卸载。

## 2026-10-12：模块通信工作台第一批

LabCommunication 增加事件目录、声明发布关系和 bindings 订阅；LabModule.events 在 Host setup 前注册，未触发/无监听事件也可显示。on/publish 自动兼容登记旧事件；同协议版本的冲突描述在登记时报错，复用同一事件对象发布时不重复比较。声明不授予权限，不检查发布者资格，不增加业务轮询或逐条 payload 校验。

通信工作台复用全窗口 Viewport、节点画布坐标工具和有限嵌套检查器，提供搜索/无监听/失败筛选，声明与实际发布来源、实际监听模块/回调数、最近 50 次触发及参数预览。关系图按注册变化更新，日志详情动画帧合并刷新，隐藏不渲染。每次发布记录当时 listenerId/moduleId 与逐回调结果，取消订阅不改变历史；参数沿用深度 3、每容器 12 项、总 120 节点的有界快照，截断明确提示，日志默认最多 500 条阶段记录。原请求和异步广播行为不变，现有通信日志仍保留；Core 同步 PlayerStepEvents 属于独立能力，不经过此目录。

Dungeon 地图切换、Agent 装载和 Agent 动作变化补充字段/触发说明及发布声明。新增 labCommunicationPanel.test.mjs 和目录/历史/兼容性回归，Host 在正常销毁和失败回滚中清理工作台。

## 2026-10-12：Agent 状态第三批——寻路与撤出旧 Reader

新增 dungeon.agent-navigation，按 entityId 索引目标、路径数组、执行索引、成本、计划版本、修复次数和阻塞/重试字段；活字段读取 Core 当前计划，路径及 blocked 替换无需同步，Inspector 分页原 Map/路径。Agent 申请已有 dungeon.traversal-state 与 dungeon.movement-state，显示复用权威数据，不再复制完整占位、预约表或调用 Resolver debugSnapshot。

Agent 面板不再长期持有 DungeonAgentRuntimeState：选择、参数编辑、显示和标记通过领域内存关联，转向/通行模式通过 Core AgentControl 委托原逻辑，保留路径预约清理。调试输出限制前 20 个 Agent 和所选路径前 20 项，完整数据从系统图分页检查。停止注册 dungeon:agent-runtime；旧 references 文件仅留弃用兼容导出。五块 Agent 内存在有效切图通知后发布、卸载置空；Core state/settings 目前仍仅作为切图建立活字段适配的过渡入口，尚未从 Commands 类型移除。Debug 固定 4Hz，无权限与业务轮询。

## 2026-10-12：Agent 状态第二批——决策设置与 Controller

dungeon-agent 发布/读取 dungeon.agent-settings（总开关、决策间隔、寻路预算）和 dungeon.agent-controller-state（回合数，以及按 entityId 索引的行动计时、有效 Controller ID/参数、配置来源和内部状态）。Session 活字段连接原 Core 状态，参数和内部状态整体替换后自动可见；Inspector 分页原 Map，不复制全部 Agent。自定义 Controller 内部状态暂保留原结构，使用有限嵌套检查。

Controller 显示、参数编辑来源和回合显示改用共享内存；切换/参数修改/恢复通过 DungeonAgentControl 委托原 Core API，保留参数规范化、计时/内部状态/寻路重置及预约清理。旧 Session 命令拒绝操作新地图，卸载清空四块 Agent 内存；无权限机制、无业务轮询，Debug 仍固定 4Hz。寻路、通行操作和旧 Runtime Reader 尚待下一批。

## 2026-10-12：Agent 状态第一批——描述与基础运行状态

dungeon-agent 新增 dungeon.agents 与 dungeon.agent-state，按 entityId 的 Map 关联浅层记录；描述去掉 Entity/Component，运行状态平铺位置、朝向、启用、优先级覆盖和移动进度。Session 建立时创建索引和活字段适配，直接连接 Core 原状态，movement 整体替换后仍可见，不复制业务状态、无权限或变化检测轮询。Inspector 直接分页 Map，不为采样遍历所有 Agent。

模块在有效 mapChanged 后发布并在 agentsLoaded 前完成两块内存更新；列表、位置/朝向、阵营/优先级显示与 Debug 标记已迁移。离散面板更新 markChanged 通知 Debug，连续动画不逐帧广播内存变化。旧 Session 广播被忽略，卸载置空。Controller、寻路、操作及旧 Runtime Reader 本批保留，后续继续拆分。共享内存面板仍固定 4Hz。

## 2026-10-12：共享内存第十二批整理——撤出完整装载内存

最后一个完整装载消费者 dungeon-agent 改为仅申请 dungeon.grid；Core DungeonAgentControl 按 Session 提供准备好的 Agent 系统状态/设置、推进、玩家格步响应和手动移动，不向模块暴露 Runtime 或地图对象。Loader 缓存准备结果，不逐帧重复查询；旧命令不能操作新 Session。Agent 自身 Domain State 与旧 Agent Runtime Reader 本批保留，尚未完成细分，不建立新的大内存块。

当前 Loader 不再创建/发布 dungeon.loaded-references，也不再生成已无消费者的 DungeonMapCanvasView；装载所需资源仍由 Loader 内部持有。loaded-dungeon 的原 LabState 调试摘要由 Session、格子、玩家和障碍状态内存组合，原字段与存档格式保持。旧完整内存定义/别名和 Reader 工具只作为弃用兼容导出，不进入正常 Lab 系统图。所有当前 Dungeon 模块均不再申请完整装载内存；后续重点是 Agent 自身状态与领域能力的整理。

## 2026-10-12：共享内存第十一批按模块迁移——地图传送

`dungeon-transition` 脱离完整装载引用，只申请 dungeon.transitions、dungeon.player-state、dungeon.grid、dungeon.libraries。入口/出口描述保留标识、触发方式、目标预设/入口和空间地址，不包含 Entity、Component 或旧 Edge 对象图；Loader 提交后广播前发布，释放置空，Inspector 分页原描述列表。

Core 新增 DungeonTransitionControl Token，按当前 Session 委托原文档规则完成 enter/interact/move-attempt 查询，返回轻量描述，旧 loadId 查询被忽略。传送控制器新增 transitionTo 小型目标接口，旧 transition(binding) 继续兼容；目标入口预校验、同步 PlayerStepCompleted / 100 停止续步、输入锁、失败/完成广播与 Loader 原子落点不变。Debug 布局复用格子参数和原空间公式。模块集成验证覆盖自动规则优先于 Agent、交互/PUSH、输入锁释放及卸载。

## 2026-10-12：共享内存第十批按模块迁移——俯视显示协调

`dungeon-overhead-view` 仅申请 dungeon.overhead-settings 与 dungeon.grid，不再读取完整装载引用、地图文档或场景组件。俯角、水平朝向、投影、正交范围、比例策略、目标屏幕比例、手动倍率和第一人称恢复选项平铺；布局原点和尺寸复用格子内存，坐标/补偿公式仍由 Core resolveOverheadView 计算。

Loader 提交后广播前解析地图配置一次，释放置空；无/禁用组件维持原布局，配置错误作为诊断数据保留且不阻断地图加载。原 LabState 草稿与启用开关、相机模式/lease 协调、显示比例和变形服务保持原链路，旧地图广播被忽略，无新增权限或业务轮询。真实多模块集成测试改为发布领域内存并提供 Session 能力，验证切图、快照、模式切换及资源释放。

## 2026-10-12：共享内存第九批按模块迁移——物体视觉变形

`dungeon-visual-deformation` 只申请 `dungeon.deformation-settings`，不再读取完整装载引用或地图文档。新内存平铺 Session 标识、enabled、restoreOutsideOverhead、selection、mode、参考俯角、强度、高度倍率、倾斜量及规则列表。Loader 提交后广播前解析发布，释放置空；缺少配置维持原启用默认，配置错误保留为诊断数据，不使地图加载失败。

地图配置每次切图解析一次，视角变化直接读取小型领域内存，不再重新建立全地图查询索引。LabState 草稿仍作为显式覆盖独立保存；恢复地图配置重新读取当前共享值，切图不清除草稿。原变形 lease、对象注册表、俯视协调和存档格式不变，无权限或业务轮询。集成测试覆盖规则 UI、快照、晚加入对象、切图/草稿/错误恢复与释放。

## 2026-10-12：共享内存第八批按模块迁移——玩家输入与移动

`player-movement` 脱离完整装载引用，复用 dungeon.player-state、dungeon.grid、dungeon.movement-state、dungeon.obstacle-state，不新增内存块。显示、输入续步判断与回退判断读取同一份 Core 活数据，世界坐标计算使用原 Core 布局函数；Debug 仅输出非空预约项，不再复制完整空预留表。

Core 新增 DungeonPlayerControl 的 Session 命令接口，Loader 缓存已准备的 DungeonPlayerSystem 能力，提供 move/moveRelative/turn/update、检查、移动模式与瞬移，不暴露 Runtime。旧 Session 命令不能操作新地图，没有权限机制。玩家模块仍注册原 preparation 和同步 PlayerStepEvents，格步事件/传送优先级/停止续步、输入路由、暂停、调度和存档链路保持原行为。

## 2026-10-12：共享内存第七批按模块迁移——移动仲裁模块

`dungeon-movement` 仅申请 `dungeon.movement-state` 与 `dungeon.grid`，不再读取完整装载引用。内存包含配置、活动请求 Map、逐格临时预留与交叉点临时预留 Map 数组；配置直接连接 Core（updateConfig 整体替换后立即可见），集合复用原引用，Inspector 分页且不克隆预留表。Loader 提交后广播前发布，未安装 movement 时为 null，释放置空。

Core 新增 DungeonMovementControl Token 与 Session 适配，提供配置更新、变化订阅和小型活动进度摘要，旧 Session 操作与通知被忽略，无权限检查。Resolver 暴露活动请求活集合，并从原 debugSnapshot 提取 debugActiveMoves，旧快照格式/仲裁逻辑不变；Lab 不再为进度采样复制完整格子/交叉点预留表。切图清空 dirty/待更新索引，保留原变化广播、增量标记、可见活动进度采样与 View Consumer。其他消费者与存档逐步迁移。

## 2026-10-12：共享内存第六批按模块迁移——通行模块

`dungeon-traversal` 仅申请 `dungeon.traversal-state` 与 `dungeon.grid`，不再读取完整装载引用。新状态包含 Actor Map、逐格实占位 Set 数组和寻路软预约 Map 数组，直接复用 Core 集合，Inspector 按页显示，不复制整张通行世界或扫描全部格子生成采样摘要。Loader 提交后广播前发布，未安装通行系统时为 null，释放置空。

Core 新增 `DungeonTraversalControl` Token 与 Session 适配，Loader 提供 inspectStep/subscribe；旧 loadId 操作和旧世界通知不会进入新 Session，无权限检查。模块沿用原通行工厂、变化广播、dirty 合并调度与增量标记；切图重置待更新状态和检查结果。内存中无能力方法、文档、障碍绑定或 Runtime，其他模块和存档格式维持原链路。

## 2026-10-12：共享内存第五批按模块迁移——障碍模块

`dungeon-obstacle` 改为申请 `dungeon.obstacles`、`dungeon.obstacle-state`、`dungeon.grid`，脱离完整装载引用。新增浅层障碍描述列表（标识、名称、放置、占位范围），不暴露完整 Entity/Component；放置及标量从 Core binding 活读，Debug 直接分页小型记录。Loader 提交后广播前发布，释放置空。

Core 新增 `DungeonObstacleControl` 类型 Token，Loader 提供当前 Session 的启停与障碍变化订阅能力，沿用 setDungeonObstacleActive 的 Map 修改和通行通知。旧 loadId/暂停时不执行操作，属于原生命周期与暂停语义，没有新增权限。障碍模块仍安装原 obstacles 工厂、提供原 View Consumer；布局函数缩小参数为 placement 与四项空间设置，公式不变。其他消费者逐批迁移，存档格式不变。

## 2026-10-12：共享内存第四批按模块迁移——玩家相机

`dungeon-player-camera`（实现仍在 `dungeon-first-person-camera/`）不再申请完整装载引用，仅申请 `dungeon.player-state`、`dungeon.player-spawn`、`dungeon.session` 元信息。玩家内存补充连续旋转 `playerWorldRotationY`，沿用直接连接 Core 的活字段 getter/setter；格子顶部偏移从已解析出生点的 tileSize 计算，地图标识从 Session 元信息读取，不再经 Runtime/场景组件访问。

切图广播按 loadId 更新绑定和高度，presentation 任务继续读取连续姿态完成相机跟随、平滑和自由观察，没有新增变化检测轮询或权限机制。相机模式服务、View Consumer、投影 LabState 存档与旧模块 ID 保持原行为。相机模块集成测试改用真实共享内存与调度接口，覆盖连续位置/旋转替换、切图高度变化、旧通知、视角/投影与存档恢复。

## 2026-10-12：共享内存第三批按模块迁移——运行态观察

`dungeon-runtime` 不再申请完整装载引用，改为复用 `dungeon.grid` 的地图标识/尺寸，并申请 `dungeon.player-state` 和 `dungeon.obstacle-state`。新定义位于 `labs/modules/dungeon/dungeon-runtime/dungeonRuntime.memory.ts`，玩家字段与障碍 Map 分开，无地图文档、场景资源、通行系统或移动仲裁器。

普通 getter/setter 作为旧 Core Runtime 的过渡活字段接口，Core 整体替换坐标/移动/Map 后立即可见，共享写入直接回到 Core，无复制同步、Proxy、权限或轮询。Loader 提交后广播前发布，释放置空，运行态 commit 通知 Debug 后广播。观察面板按通知读取当前共享句柄并核对 loadId，存档和其他业务模块维持原链路。Debug 玩家投影小型复制、阻碍 ID 限 20 项，障碍 Map 直接交给有限嵌套面板分页。

## 2026-10-12：共享内存第二批按模块迁移——格子 Debug

`dungeon-grid` 改为只申请 `dungeon.grid`，不再申请完整装载引用。新内存位于 `labs/modules/dungeon/dungeon-grid/dungeonGrid.memory.ts`，平铺地图标识、尺寸、格子 ID 和四项世界布局参数；ID/布局数组复用 Core 原引用，Debug 仅复制小型参数和前 20 个 ID 预览。Loader 成功提交后、通知前发布，释放时置空，失败候选保留旧值。

`core/scene/dungeonMapSceneLayout.ts` 将坐标函数参数缩小为 DungeonMapTileLayoutSettings（Pick 四项布局字段），函数实现与旧组件调用不变。格子模块继续按 loadId 消费地图通知，沿用原坐标计算、Debug 清理和俯视 View Consumer；其他模块和 LabState 存档维持现有链路。

## 2026-10-12：共享内存第一批按模块迁移——出生点

新增 `labs/modules/dungeon/player-spawn/playerSpawn.memory.ts` 定义 `dungeon.player-spawn`：仅会话 ID/预设 key、出生实体/组件 ID、格坐标、世界位置和格子尺寸。位置与尺寸直接引用 Core 出生 Binding，Debug 投影小型复制，不创建第二份工作状态。Loader 成功提交 Session 后、通知观察者前发布，失败加载保留旧值，释放置空。

`player-spawn` 不再申请 dungeon.loaded-references 或读取完整 Runtime/地图/场景/Entity；收到地图变化后按 loadId 更新 Debug。原完整对象暂留供其他模块逐项迁移，其他 Core 系统和 LabState 存档不变。本批迁移以单模块为界；申请关系图能看到 Loader 与出生点模块共同连接新的小型内存。

## 2026-10-12：有限嵌套内存面板与 Session 元信息

共享内存详情默认两层分组、可选三层；更深对象进入独立详情并用面包屑返回，集合每页 20 项，保留平铺路径模式。新增 `sharedDataInspector.ts`，保留分组/分页/导航状态和字段 DOM，4Hz 采样仅更新变化的值。数据深度约定写入 Lab 规范，作为软规范，不增加权限或逐帧结构检查。

`dungeon.session` 改为浅层会话元信息，由 Loader 在准备、提交、失败和释放边界更新；失败保留旧活动身份，过期异步结果不能覆盖新候选。完整 LoadedDungeonReferences 暂存 `dungeon.loaded-references`，显示“完整装载引用（迁移中）”，旧导出兼容别名及各模块读取链路保留。该阶段未将地图、玩家、障碍等一次性拆开；后续按模块实际所需的数据逐项迁移。原 LabState 存档数据与 Core Runtime 不变。

## 2026-10-12：组合式 Lab 共享数据申请与系统图

`labs/kit/shared-memory/` 新增每个 Host 独立的 LabMemoryRegistry：模块按领域统一定义 acquire，同 key 不存在则创建、同 schema 则复用同一句柄、类型冲突报错；没有读写权限、所有权或依赖授权检查，日常读写不校验、不克隆、不套 Proxy。创建/替换时校验，markChanged 只通知调试界面，不发布业务事件。Host 记录并清理模块申请关系。

系统面板“系统与共享内存”打开覆盖完整 Lab 窗口的节点工作台，沿用对白编辑器的列表/画布/详情布局；抽出 `core/ui/node-graph/graphViewport.ts` 供两个画布共用坐标转换及适配。支持实际模块/内存连线、选中高亮、拖动/缩放/搜索、模块面板导航和按字段路径平铺的数据表。4Hz 可选详情采样只在打开时运行。LabViewport 增加 fullWindow HTML Layer 选项，仍沿用相机输入暂停/恢复和 Host 释放机制。

Dungeon 迁入 dungeon.libraries、dungeon.session、dungeon.runtime-saves；Loader 提交 Session 后通知观察者，原地图 Reader 消费模块统一申请共享 Session；配置与存档切换读取共享库/存档。存档继续使用同一份 LabState 活数据，Core 工厂、同步玩家格步规则与能力 Service 未改变。其余活数据 Service 尚未全部迁移；通信图与时间线属于后续阶段。规范和入口见 labs/kit/README.md。

## 2026-10-12：明确 Codex 工具归档目录

scripts/ 更名为 codex-tools/，集中保存辅助工具与资源处理档案。现行 package 命令、Vite 导入、类型检查配置和验证页面路径同步更新；目录 README 与 AGENTS.md 约定先复用已有工具，一次性工具放 .asset-migration/ 并在完成后清理。


## 2026-10-12：再次检查临时资源残留

清理工作区外层 `.tools/` 模型处理工具与预览、codex-tools/model-assets 下1091张未跟踪且运行代码未引用的处理图片副本，以及根目录 `_chilly_inspect.txt`，共2077文件、233.69 MiB。保留public正式资源、原有代码、项目命令依赖、来源/许可/清单记录及恢复快照；外层texture-compression含原始备份，未清除。现有package命令入口检查通过，原历史导入/优化脚本已删除，其副本图片也已清理。

## 2026-10-11：清理一次性资源处理脚本

按用户要求删除 373 个新增的一次性模型导入、修复、分类、预设生成与审计脚本，.tools 临时目录已移除。Git HEAD 中原有12个 scripts 文件逐字节保留；package.json/原有工具依赖的11个新增验证与共享贴图工具文件保留。资源文件、现有预设、JSON清单、来源及排除记录未删除。删除清单和恢复副本存于被Git忽略的 `.asset-migration/temporary-script-cleanup/`；下方历史记录所述一次性入口已停用，不应再引用其作为现行工具。

## 2026-10-11：public 交由 Drive，同步取消 Git LFS

按用户要求整个 public/ 改由 Drive 同步，.gitignore 忽略 /public/，现有 public 文件只从 Git 索引移除、本地保留。删除仓库 .gitattributes 的 LFS 跟踪，仓库 LFS hooks 卸载；public 外 app-icon.svg 与 chain/chain.png 转回普通 Git 文件。代码、配置和 scripts 中的资源清单仍由 Git 管理。新机器需在开发/构建前将对应版本的 public/ 放回仓库根目录，同步删除已移除资源。未重写历史或清除远程 LFS 对象，不影响其他仓库的全局 LFS 安装。

当前 public 目录的资源忽略规则仅覆盖 `public/resources/Model/`，该目录的 3D 模型和纹理由 Drive 同步。其他 public 资源可纳入 Git。

## 2026-10-11：按剩余模型重建展示预设

用当前发布 manifest 重建 56 个 `artist-loafbrr-showcase-*`，每个剩余资源文件夹一份，每件模型只展示一次，共 3234 件模型，最大预设188件；旧 artist-loafbrr-*model-test 页面及索引已替换，未恢复贴图审查页与已删除资源。父节点按文件夹分区编号，六列网格双区域摆放；名称显示模型数量、GLB大小、去重依赖图大小与合计，每模型显示自身GLB及依赖图大小。入口 `node --experimental-strip-types codex-tools/buildLoafbrrShowcase.mjs --by-folder`，配套 `--check` 完整重建对照；showcases.json 更新。原配置快照 `.asset-migration/loafbrr/showcase-rebuild-snapshots/`。当前资源哈希/引用、完整覆盖一次、目录配置与父节点名称验证通过；未做浏览器视觉验证。

## 2026-10-11：Loafbrr 贴图统一限制 256

按用户要求缩小全部 1088 张当前发布贴图，最长边不超过 256、保持比例、小图不放大，法线缩小后归一化。模型/UV/材质引用不变，文件名保留为稳定资源 ID，当前内容哈希以清单为准。图片 169551243→55981963 字节，减少 113569280 字节（108.31 MiB）；3234 件模型加图合计 145830635 字节（139.07 MiB）。public 与现有 dist 图片、依赖及 manifest 同步，导入器通过 `resolution-256/report.json` 与 images 发布副本覆盖旧源图，并拒绝大于256的新图发布。处理脚本 `codex-tools/model-assets/loafbrr/resizePublished256.py`；恢复快照 `.asset-migration/loafbrr/resolution-256-snapshots/`，未修改 D:/Model。全部图片实际解码/尺寸、哈希、GLB引用、导入副本及已有dist一致性验证通过；未进行运行时视觉对照，缩小会损失细节。

## 2026-10-11：删除 Loafbrr 贴图审查预设

按用户最终要求删除全部 127 个贴图审查预设（71 个合并页、56 个文件夹页）、目录索引及两份审查映射，不创建新预览。原主题预设和资源保留，仍为 3234 模型、1088 图、259399915 字节，资源验证通过。旧配置恢复快照位于 `.asset-migration/loafbrr/review-removal-snapshots/`；下方审查创建记录为历史状态。

## 2026-10-11：按发布文件夹的贴图审查预设

后续按用户要求全局删除 MoonDesert 的 191 件模型与 306 张不再引用的贴图：GLB 11595880 字节、图片 65672055 字节，合计 77267935 字节（73.69 MiB）。对应文件夹审查预设移除，其他展示引用、依赖与排除清单同步，剩余 3234 模型、1088 图；重建审查分页为 71 页，文件夹审查为 56 页。

新增 57 个 `artist-loafbrr-folder-texture-review-*` 预设，一份对应 GLB/artist_loafbrr 下一个非空文件夹，内部按单张贴图分组，不限制模型数量；覆盖 3425 件模型、13250 次展示，最大页 975 实例。预设名称显示独立模型数、展示数、去重 GLB 大小与全部依赖贴图大小；父节点显示图大小、完整文件名、模型数量与组内 GLB 大小；模型名称显示自身 GLB 大小、本图与全部依赖图大小。多图模型仍在对应组重复展示。入口 `node --experimental-strip-types codex-tools/mergeLoafbrrTextureReview.mjs --by-folder`，映射 `codex-tools/model-assets/loafbrr/folder-texture-review-presets.json`。保留原合并审查与主题预设，未修改资源。

## 2026-10-11：贴图审查预设合并分页

后续清理第 043 页 2fd6dd23 贴图组：全局移除 13 件模型及 6 张无人引用贴图（含指定图片），释放 596544 字节（0.57 MiB）。重建后仍为 74 页，每页最多 200 模型，现有 3425 件模型与 1394 张图；资源验证及父节点名称检查通过。

后续清理：合并第 001 页用户指定的 5c6eecfc、62aaf202、a4c2d0df 三组已全局移除，共 88 件独立模型与 9 张不再引用的贴图（含指定三图），实际释放 3505499 字节（3.34 MiB）。重新按原规则生成 74 页，现有 3438 模型、1400 图；依赖、排除清单与展示大小同步更新。

最新展示规则：1409 个单图模型组完整装入 76 个 `artist-loafbrr-texture-review-merged-001` 起的预设，每页最多 200 个模型实例；3526 件独立模型共 13640 次展示，引用多图的模型保留在各对应组。每组模型和展台共用一个父节点，名称为贴图文件大小与完整文件名，分区双列摆放。预设名称显示实例数、去重模型文件大小、全部实际依赖贴图的去重大小及合计，均为文件字节而非显存估算。`codex-tools/buildLoafbrrTextureReview.mjs` 重建后自动调用 `codex-tools/mergeLoafbrrTextureReview.mjs` 合并，映射仍在 `codex-tools/model-assets/loafbrr/texture-review-presets.json`；原单图配置与索引快照保存于 `.asset-migration/loafbrr/review-merge-snapshots/`。未修改资源与主题预设。

## 2026-10-11：Loafbrr 按贴图组审查预设

后续清理：无贴图审查预设及 4 件无贴图模型已按用户要求删除，目录索引和映射同步；现有 3526 模型，单图审查预设仍为 1409 个。

最新规则：撤销组 514 删除，恢复 MoonDesert/DemoLvl 与三张专用贴图及自然第 03 页展台。原 36 个完整贴图集合审查预设已替换为 `artist-loafbrr-texture-review-0001` 至 `-1409`，每张图片一个预设，每个预设包含所有实际引用该图的模型，不按其他材质图片拆分；同一模型可出现在多个单图预设。另有 `artist-loafbrr-texture-review-untextured` 放置 4 件无贴图模型。入口仍为 `codex-tools/buildLoafbrrTextureReview.mjs`，调用 `.tools/finishSingleTextureReviews.mjs` 完成覆盖验证与目录注册。全部 3530 模型覆盖、1409 张图片逐图引用集合一致、配置目录验证通过。

新增 `artist-loafbrr-texture-review-01` 至 `-36`，在场景预设目录及 index.json 注册。现存 3530 模型按完整贴图文件集合分为 515 组，每件模型在新审查预设中展示一次，分组按贴图总字节降序，同组模型及展台分区排列。节点和模型名称包含每张贴图哈希前缀、单图大小及合计，含仅被 ≤2 件模型引用的图片标注低复用。生成入口 `codex-tools/buildLoafbrrTextureReview.mjs`，完整映射 `codex-tools/model-assets/loafbrr/texture-review-presets.json`。现有主题预设及资源文件不变，多个组可能共享部分贴图，组体积不能简单相加。

## 2026-10-11：Loafbrr 墙梁纹理区域优化

按收益清单先完成 Rowhouses/Wall_Beam_Corner、Wall_Beam_2、Wall_Beam_2_Corner。整组颜色/法线/金属粗糙度PNG采用保留循环边缘的512×384裁剪和KHR_texture_transform，原像素密度、模型BIN与采样不变。实际模型+贴图658893→503875字节，净减155018字节；当前3530模型/1409图合计340777673字节。保守裁剪通过90组多角度/距离WebGL对照；实际共享加载器与候选像素一致，最粗mipmap不承诺数学无损。紧裁剪512×256因远景差异被拒绝。当前manifest/dependencies及dist对应资源同步；importLoafbrrAssets.mjs通过replayTextureOptimization.mjs确定性重放，来源哈希变化即拒绝；publication-exclusions继续先行过滤。恢复快照在.asset-migration/loafbrr/wall-beam-optimization/snapshot，详细范围、未处理原因与复核入口见codex-tools/model-assets/loafbrr/texture-optimization/README.md。其余3527模型/1406图未变，未修改D:/Model。

## 2026-10-08：资源许可不明确时继续导入并记录来源

按用户最新约定，缺失、不明确或存在冲突的许可不阻止模型导入；模型与共享贴图继续分别按 `artist_作者名称` 归档。作者目录的 NOTICE/许可来源记录及导入清单须保留作者、套件、模型映射、原始路径、已取得的来源链接、许可原文与署名信息，明确标记“许可未核实、按用户要求导入”。导入决定与作者授权证据分开记录，不把未知改写成CC0或已核实商业许可；同作者不同套件逐项记录。已有许可证据与历史明确的非商业资源排除记录保留。后续导入入口约定见 `codex-tools/model-assets/README.md`，AGENTS.md已指向该约定；本次仅更新约定，不修改Loafbrr已核实的许可记录或运行时资源。

## 2026-10-08：Loafbrr 模型、共享贴图与主题分页

只读审计7381个来源文件，83个原生glTF2场景及Blender/FBX补充库；发布GLB/artist_loafbrr下6832个GLB，共享SharedTextures/artist_loafbrr下2353张最大512 PNG。模型加图688972778字节（657.06 MiB）；合并140重复候选，排除3630碰撞辅助节点与制作/预览格式。作者商业说明与署名保留于SourceNotices，许可不是全作者统一CC0，详细license-sources记录正文/元数据冲突。

顶点/程序材质烘焙成PBR；特殊遮罩542图元新增烘焙UV，并在来源有UV时保留旧UV，绘制位置/法线字节复制不变。混合BSDF加权近似、缺失屋顶金属图非金属回退有记录；102组恒定关键帧动作、1骨架保留。39个artist-loafbrr主题预设每页≤200、完整覆盖一次；逐件/整预设真实WebGL、默认构建、正式file:// Lab/Inspector及四消费者、公用缓存/实例隔离、public/dist一致均通过；原文件全SHA未改、核心3D加载器未改。图片目录选择器改用virtual:app-public-assets和core/resources/publicAssetManifest.ts提供的路径清单（public全目录），替代eager图片导入，避免EMFILE及重复打包；atlas JSON同样只列路径；图集编辑器图片统一经resolveAppAssetUrl解析，开发期增删热更新及正式file://图片目录验证通过。复核入口与限制见codex-tools/model-assets/loafbrr/README.md，来源/依赖/别名/逐件/生产报告同目录；日志截图在.asset-migration/loafbrr。

## 2026-10-07：Kyle Fuji 成品套件与材质恢复

只读检查 D:/Model/ARTIST——kyle-fuji，五个 ZIP 与解压来源内容对照、19 个 blend 用用户提供的 Blender 5.2.2 LTS 检查，并补查床头柜备用 FBX。218 个作者 GLB 均为 glTF2.0，但没有材质/图片；圣诞套件26份保留原几何、骨架与动画BIN后恢复材质，其他套件用成品集合评估网格转换。发布 public/resources/Model/GLB/artist_kyle-fuji/ 下304个GLB，备用床头柜与已用模型签名一致、去重1件；排除工作网格、烘焙模板、重复格式与展示背景，source-plan记录选择。作者官网及五个套件页均CC0，LICENSE-SOURCES记录网页来源与核实日期，未虚构本地附带许可。

111张实际引用PNG共享于 SharedTextures/artist_kyle-fuji/，最大512，小图不放大；59个图像角色缩小，法线重归一化。图集alpha粗糙度打包标准G/B材质图，不作实体透明；火焰MASK/unlit。模型3052552字节、图27674182字节，合计 **30726734字节（29.30 MiB）**。床原Diffuse缺失，按作者RGB区域遮罩补配棕色框架/蓝被子/浅色枕头；源材质槽为空的柜体/灯接供给图，少量程序材质采用明确记录的PBR近似，不宣称外观无损。恢复床头柜FBX内7动作，加大小抽屉各1及火焰1，共10动作、1骨架；实际运行采样逐个确认运动，静态几何/法线/UV保留、Y-up居中落地。

三个展示预设 artist-kyle-fuji-life-model-test（89）、artist-kyle-fuji-mushrooms-model-test（138）、artist-kyle-fuji-rocks-model-test（77），覆盖每件一次，原索引项保留。复核入口及材质取舍见 codex-tools/model-assets/kyle-fuji/README.md；manifest/images/source-plan/validation记录依赖、来源和逐件加载；逐件与完整预设WebGL、默认构建、正式file:// Lab/材质Inspector及四消费者均通过，417个public/dist发布文件一致；记录见overview-validation/production-validation。核心加载器未改，原始来源SHA未改；日志/截图和本轮中间副本清理记录位于 .asset-migration/kyle-fuji/。

## 2026-10-07：Craigsnedeker Classic64（仅 CC0）

按用户商业使用要求移除Cartoon Truck Download及Lowpoly Semi v1.0两款CC BY-NC-SA卡车：public/dist模型、两份许可目录、预设/展台/清单均移除，减少4326576模型字节；两车无贴图，137共享图仍全被使用。convert.py、prepare.mjs、importCraigsnedekerAssets.mjs按publicationPolicy.mjs的Classic64包规则过滤，防止再导入NC资源，原D:/Model不改。

879文件、132主blend、3 ZIP的876条目SHA审计；当前191件CC0 glTF2.0 GLB在public/resources/Model/GLB/artist_craigsnedeker/，合并229重复候选。Classic64 646来源网格有模型/别名，历史审计保留许可排除记录。137PNG/JPEG共享于SharedTextures/artist_craigsnedeker/，最大512、2张缩小。模型3422336字节、图2500541字节，共5922877字节（5.65 MiB）。Y-up居中落地、修改器求值、保留比例/几何/UV/有效法线，无骨架/动作。修复旧节点/同包名字/短货架色图，叶片/网格/灌木MASK，实体OPAQUE；4来源部分旧材质无可恢复图节点，保持源纯色，棚屋原本未上图。SourceNotices保留Classic64四份CC0/来源文本，核心加载器未改。

artist-craigsnedeker-model-test单一预设展示191件、23区域，原索引不变。保留GLB SHA及原逐件验证保持，移除后完整预设WebGL、默认构建、正式file:// Lab/Inspector和四消费者、public/dist一致结果见codex-tools/model-assets/craigsnedeker/production-validation.json；转换/限制/许可/复核见同目录README.md，截图/日志/许可删除/缓存清理在.asset-migration/craigsnedeker/。

## 2026-10-07：Starkcrafts 骷髅、森林、地牢与雪地

只读检查 D:/Model/ARTIST——starkcrafts 的66文件、6 ZIP；60归档文件内容逐字节对应已解压来源，无原生GLB/glTF。Blender4.3.2将5个FBX场景拆为31件glTF2.0 GLB，位于 public/resources/Model/GLB/artist_starkcrafts/：骷髅1、森林11、地牢7及破损版4、雪地8。9个OBJ备用格式的几何对应FBX（骷髅顶点集合一致，三角化不同），不重复引入。31网格全部覆盖，共3353三角形；保留UV/有效法线与比例，Y-up、实际绘制边界父级居中，不简化/重铺UV，最大float32误差2.384185791015625×10⁻⁷，零法线修复0，无骨架/动画。草和树桩忽略闲置顶点计算中心，BIN不改。

22张实际引用的FBX内嵌PNG按原编码提取，共享于 SharedTextures/artist_starkcrafts/，64～256像素，无缺图、不缩放重编码。点采样/nearest mipmap用于像素风格，实际植被透明使用MASK=.5，实体OPAQUE；标准PBR、原高光/双面保留，省略空法线占位。模型426692字节、图片1022363字节，合计 **1449055字节（1.38 MiB）**。HDR天空/预览/未用地表图/其他格式保留在来源，不进入模型发布，原全文件SHA未改，无附带许可文本。

单一 artist-starkcrafts-model-test 展示31件、五分类内部区域，原索引项不变。逐件/完整预设WebGL、UV/法线/材质/镂空/贴图/布局/缓存/材质隔离通过；默认构建与正式file:// Lab/材质Inspector、四消费者启动通过，54作者发布文件及预设/索引public/dist一致，核心加载器未改。详细记录、复核入口见 codex-tools/model-assets/starkcrafts/README.md；截图/日志/本次中间副本清理记录位于.asset-migration/starkcrafts/。

## 2026-10-07：Keysrec 空调、手推车与纸箱

只读审计 D:/Model/ARTIST——keysrec 全部9文件；3个7z的6个条目与已解压文件逐字节一致，没有原生GLB/glTF。Blender4.3.2将3个FBX转换为7件glTF2.0 GLB，位于 public/resources/Model/GLB/artist_keysrec/：空调外机、独轮手推车、5种独立纸箱。7来源网格全部覆盖一次，共2141三角形；世界形状转Y-up、居中落地，保留法线/UV/比例，不简化或重铺UV，最大float32误差2.9802322387695312×10⁻⁸，零法线修复0，无骨架/动画。采用FBX导入后的标准PBR/高光，纸箱图集alpha222..255沿OPAQUE处理实体纸板，修复首次BLEND造成内侧覆盖外侧的排序问题，UV/几何/贴图不变，空法线占位不发布。

3张原编码512×512 PNG共享于 SharedTextures/artist_keysrec/，不缩放重编码，5款纸箱共享一图；手推车原16bit PNG保留，实际浏览器加载通过。模型243088字节、图片1644929字节，合计 **1888017字节（1.80 MiB）**。原来源SHA复核未改，无附带许可文本，不推断授权范围。

单一 artist-keysrec-model-test 展示全部7件，空调/手推车与纸箱两区域，原索引项不变。逐件/完整预设WebGL、原材质与贴图采样/尺寸/透明、布局、材质隔离、共享缓存通过；默认完整构建与正式file:// Lab/材质Inspector、四消费者启动通过，11个作者发布文件及预设/索引public/dist一致。核心加载器未改。来源、转换、验证及复核入口见 codex-tools/model-assets/keysrec/README.md，截图/日志与本次中间副本清理记录位于.asset-migration/keysrec/。

## 2026-10-06：Heyheythere 模型与共享贴图

只读检查 D:/Model/ARTIST——heyheythere 的6044文件、35套模型目录、35份blend及39个ZIP；导入498件作者原生glTF2.0 GLB到 public/resources/Model/GLB/artist_heyheythere/。498份Godot副本与便携GLB的几何、动画、骨架数据一致，不重复发布；FBX/OBJ目录与物件清单一致，压缩包无额外独有模型。跨套件静态几何/UV/法线/顶点色/材质图像签名未发现可安全合并对象，不近似合并动画与骨架。131件带动画、174个原始动作组、2件骨架动物保留；全部BIN字节保持，静态物件以父级居中落地，PSX采样按作者README设为nearest无mipmaps，其他采样保留。

38张实际引用PNG共享于 SharedTextures/artist_heyheythere/，最大512，33张缩小、5张保留原编码，纹理875584字节；模型8511952字节，模型加图 **9387536字节（8.95 MiB）**。模型目录保留35份CC BY 4.0原许可及署名；图标、闲置图、纯贴图包、其他引擎脚本和制作文件不进入运行时，原来源全文件SHA复核未修改。

新增三个 artist-heyheythere-* 展示预设：城市交通179件、室内生活168件、自然武器冒险151件，套件内分区，覆盖498件各一次，原索引项不变。全部逐件与预设实际WebGL、默认完整构建、正式file:// Lab/材质Inspector与四消费者启动通过；572个作者发布文件与dist一致。核心加载器未改。来源、映射、图片尺寸、验证记录与复核入口见 codex-tools/model-assets/heyheythere/README.md；日志/截图位于.asset-migration/heyheythere/，本次中间副本/测试缓存清理记录见cleanup.json。

## 2026-10-06：Elbolilloduro 场景物件与共享贴图

只读检查 D:/Model/ARTIST——elbolilloduro 的 2763 文件（2278.24 MiB）；100 个解压模型来源加1个归档旧 DAE，其中10原生GLB、91非GLB场景经Blender4.3.2转换，另补查四份备用blend并补齐Ban/hydrant/Road.019三件独有物件。按完整父子/骨架组拆为 6792 件 glTF 2.0 GLB，发布于 public/resources/Model/GLB/artist_elbolilloduro/；合并 8664 个重复候选/摆放实例，比较几何/UV/法线/实际材质和图像，保留不同外观，骨架动作不近似去重。48 个带骨架模型、31 个原始动作组保留。source-plan/aliases 保存映射；来源全文件SHA复核未修改。

1845 张实际引用 PNG/JPEG 共享于 SharedTextures/artist_elbolilloduro/，按用户选择最大512，小图保留编码，法线缩图后归一化。模型 132002124 字节加图 178814743 字节共 **310816867 字节（296.42 MiB）**，制作文件/重复格式/闲置图不进入运行时。修复旧COLLADA路径和51个改名贴图模型；23个模型仍缺作者原图，另1个消防栓只有未绘制空黑生成测试图，均采用来源默认纯色回退并记录近似，未虚构贴图。20个静态模型291个退化零法线修复，其他BIN字节不变；11190渲染网格、1231647三角形实例，不简化、不重铺UV，核心加载器未改。

按8主题分页的 41 个 artist-elbolilloduro-* 展示预设，每页最多180件，覆盖全部模型且每件一次。全部逐件/预设WebGL检查、默认完整构建、正式file:// Lab/Inspector与四消费者通过；8638个public/dist发布文件及配置一致，原索引项未改。原始压缩包采用大小+CRC清单核验，不宣称逐字节全部解包验证。详细限制、来源/转换/验证、复核入口见 codex-tools/model-assets/elbolilloduro/README.md；截图/日志在.asset-migration/elbolilloduro/。中间副本/测试缓存清理释放1202286169字节（1146.59 MiB）。

## 2026-10-06：Feldagger 道具与备用外观

按用户补充要求，现保留完整棺材 `Coffin/Coffin.glb`，同时提供独立 `CoffinBody.glb` 与 `CoffinLid.glb`。完整模型保持作者两物件相对位置，新增 12,960 字节，不增加贴图；原 12 GLB 和 18 PNG 哈希不变。拆件对齐整件后 64 三角形全部覆盖，位置误差 0、法线/UV/索引完全相同。当前 13 GLB、17 渲染网格、797 三角形，模型 119,376 字节加图 1,083,643 字节共 **1,203,019 字节（1.15 MiB）**；同一预设 26 实例，完整/拆件均展示四色。逐件/概览、默认构建、正式 Lab/Inspector 与四消费者复核通过，32 发布文件 public/dist 一致。full-coffin-restoration.json 保存保留/拆分证明；累计清理中间副本和测试缓存 91,288,452 字节（87.06 MiB）。以下为首次导入历史。

只读审计 `D:/Model/ARTIST——feldagger` 14 文件，无原生 glTF/GLB。Blender 4.3.2 读取七个 blend，转换 12 件 glTF 2.0 GLB 至 `public/resources/Model/GLB/artist_feldagger/`：匕首、坩埚、冰淇淋、五款钞票、南瓜、棺材本体/盖、树桩。15 来源网格恰好覆盖一次，15 渲染网格、733 三角形；世界形状转 Y-up/底部居中，不简化/重铺 UV，位置/法线/UV 编码核验最大 float32 误差 2.9802322387695312×10⁻⁸、零法线修复 0。棺材原文件缺骨架，修改器目标为空、动作无效，第 1/24 帧实际顶点不变，作为静态本体和盖发布，不虚构动画。

18 张原编码 PNG 按哈希共享于 `SharedTextures/artist_feldagger/`，最大 256×256，不缩放/重编码。钞票/南瓜转 unlit，其他沿 PBR/法线/原采样；修复匕首 RGB→Normal 为标准线性切线法线，冰淇淋各口味改用自身 alpha。镂空采用 MASK=.5，省略未连接的棺材顶点颜色和 Blender 专用影子分支，材质取舍有记录，不宣称逐像素无损。模型 106,416 字节加图片 1,083,643 字节，共 **1,190,059 字节（1.13 MiB）**。原来源未修改，未用参考图/PDN 不发布，核心加载器未改。

单一预设 `artist-feldagger-model-test` 展示全部 12 款、22 实例、六个内部类别；无标记匕首、四口味冰淇淋及四色棺材用 materialOverrides 共享换图。导入复核、布局/整库目录检查、逐模型和概览实际 WebGL 全通过，22 独立材质、18 图各请求/上传一次；默认完整构建、正式 file:// Lab/材质 Inspector 与四消费者通过，31 发布文件 public/dist 一致。审计、最终报告及复现说明见 `codex-tools/model-assets/feldagger/README.md`，截图/日志在 `.asset-migration/feldagger/`。本次中间副本与 Blender/Electron 缓存已清理，释放 46,257,655 字节（44.11 MiB）。

## 2026-10-05：Puszke 像素风国际象棋

只读审计 `D:/Model/ARTIST——puszke` 16 文件，ZIP 的 15 项与解压来源一致，没有 glTF/GLB。Blender 4.3.2 正常读取作者 blend：棋盘及 32 黑白棋子，共 33 网格、7,876 三角形。按同种同色的局部几何/法线/UV/三角形哈希与线性变换证明复用重复实例，发布 13 件 glTF 2.0 GLB 至 `public/resources/Model/GLB/artist_puszke/`：棋盘 1、白棋 6、黑棋 6。全部对象映射在 instance-aliases.json，13 渲染网格、3,500 三角形、7 种局部几何。原世界形状/姿态保留，三角形面角转 Y-up/底部居中、不简化/重铺 UV，最大 float32 误差 2.9802322387695312×10⁻⁸、零法线修复 0；无动画/骨骼/修改器。

13 张原编码 PNG 按哈希共享于 `SharedTextures/artist_puszke/`，棋子 128×128、棋盘 512×512，不缩放/重编码。按 blend 相对路径区分黑白同名图，作者 Image Color→Emission strength=1 转标准 `KHR_materials_unlit`，保留烘焙外观、Closest 点采样、双面与不透明；没有法线/PBR 图。模型 400,152 字节加图片 293,641 字节，共 **693,793 字节（0.66 MiB）**。来源未修改，FBX/ZIP 不重复发布，核心加载器未改。

一个预设 `artist-puszke-model-test` 展示全部 13 款，黑白棋子/棋盘三个内部区域，按真实边界缩放到最大边 2.8、底部落地。`importPuszkeAssets.mjs --verify`、`buildPuszkeShowcase.mjs --check`、`verifyPuszkeAssets.mjs` 及 `--overview` 全通过；13 独立材质、13 图各请求/上传一次。默认构建、正式 file:// Lab/材质 Inspector 和四消费者通过，`puszke/checkPublication.mjs` 核验 27 个 public/dist 文件及配置/新增索引一致。来源/转换/去重/最终验证见 `codex-tools/model-assets/puszke/`，复现说明见该目录 README；截图/日志在 `.asset-migration/puszke/`。本轮中间几何和 Blender/Electron 缓存已清理，释放 40,458,120 字节（38.58 MiB）。

## 2026-10-05：Caliberuk 岩石、海岛构件与油桶

继续按用户要求移除 `IslandTerrain/Sea_0.glb`：纯色材质，没有图片纹理；public/dist 各减少 221,428 字节（216.24 KiB）与 9,800 三角形。预设对应模型/展台同步移除，40 张图和其余模型逐字节不变。当前 201 GLB、40 PNG、212 渲染网格、210,152 三角形，模型加图 **13,347,853 字节（12.73 MiB）**，一个预设、10 分类。`caliberuk/pruneSea.mjs --verify` 和 sea-removal.json 保存引用/删除/保留哈希证明；verifyRemovals.mjs 支持累计移除复核，旧 Island 删除记录里的 Sea 只有匹配新删除证明才允许不存在。以下为前次删除和首次导入历史。

Sea 删除后 201 模型逐件/完整预设 WebGL 加载通过，212 独立材质、40 图各请求/上传一次；默认构建、正式 file:// Lab/Inspector 及四消费者通过，244 发布文件与 dist 一致。此次测试缓存清理 60,539,634 字节，记录在 sea-removal/cleanup.json。

当前按用户要求从 public/dist 移除整块 `IslandTerrain/Island_0.glb` 及两张独占地形图；扫描全部 4,506 GLB 和配置确认没有其他消费者。模型 1,870,332 字节，512×512 地形/草地图分别 398,431/415,902 字节，共减少 2,684,665 字节（2.56 MiB，每份 public/dist）。其余模型与图片哈希不变，预设去掉对应模型/展台并重排，当前 202 GLB、40 PNG、213 渲染网格、219,952 三角形，模型加图 13,569,281 字节（12.94 MiB）。`caliberuk/pruneIsland.mjs --verify` 与 island-removal.json 保存全库引用/删除/保留文件证据；当前 manifest、展示清单和验证报告同步，来源和首次导入审计保留。以下为首次导入记录。

删除后 202 件单模型/完整预设加载、40 图各请求/上传一次、213 独立材质复核通过；默认构建、正式 file:// Lab/Inspector 和四消费者通过，245 发布文件与 dist 一致。复核测试缓存已清理（60,788,278 字节），另记 island-removal/cleanup.json。

只读审计 `D:/Model/ARTIST——caliberuk` 的 491 文件，5 ZIP 的 486 项与解压来源一致。直接采用作者已有 glTF 2.0：96 岩石、95 海岛构件以及按完整物件拆出的 12 油桶版本（4 PBR、4 烘焙 512 外观、4 烘焙 256 外观），共 203 GLB 至 `public/resources/Model/GLB/artist_caliberuk/`。三个油桶套件 GLB 相同，只读取一份；选取 97 不同 GLB 与 95 glTF，原几何/法线/UV/索引/顶点颜色缓冲、材质、扩展与采样经反向索引和 JSON 核验保留，新增底部居中根节点、不简化。215 渲染网格、287,294 三角形；三个新版 blend 无法由 Blender 4.3 读取，使用作者原生导出，不宣称恢复专用 shader。

42 张实际引用 PNG 按哈希共享于 `SharedTextures/artist_caliberuk/`，21 张岩石图最大 256×256，其他最大 512×512，不放大小图；34 缩小、2 原编码、6 仅优化编码保持像素。按来源点/线性采样选择 nearest/lanczos 缩图，透明通道/packed PBR/色彩空间与原采样保持，法线图缩小后归一化。油桶两种烘焙版本来源图均实际 1024，均按非岩石最大 512 处理。模型 8,083,464 字节加图片 8,170,482 字节，合计 **16,253,946 字节（15.50 MiB）**。Unity 专用图、未引用独立图、Update_2 备用涂装及工业材质不入运行时；原来源全部保留，油桶/海岛说明在 notices/，核心加载器未改。

一个作者预设 `artist-caliberuk-model-test` 展示全部 203 件，10 个内部分类区域；实测边界布局最大边 2.8、底部落地、source 透明策略，展台顶部 -.01 避免平面共面。`importCaliberukAssets.mjs --verify`、`buildCaliberukShowcase.mjs --check`、`verifyCaliberukAssets.mjs` 及 `--overview` 全通过；完整 WebGL 场景 215 份独立材质、42 图各请求/上传一次。默认完整构建、正式 file:// Lab/材质 Inspector 与其他四消费者启动通过。`codex-tools/model-assets/caliberuk/checkPublication.mjs` 核验 248 个 public/dist 文件、配置/新增索引、来源哈希和最终几何证明；审计/最终报告/复现说明见该目录 README。截图/日志在 `.asset-migration/caliberuk/`；本轮中间副本和 Electron 缓存已清理，释放 229,524,823 字节（218.89 MiB）。

## 2026-10-05：Retrovandal 动物玩具、BMX 与飞船

BMX 外观复核已恢复作者同套 3DS 中的绿色车架；源套件只有轮辐贴图，其他部分使用颜色/PBR 材质。原深色后备已替换，几何和其他资源不变，证据见 `retrovandal/3ds-materials.json` 与 `bmx-material-restoration.json`。

只读审计 `D:/Model/ARTIST——retrovandal` 62 文件，无原生 GLB/glTF；3 ZIP 的 59 项与已解压来源一致。Blender 4.3.2 将 6 动物玩具、BMX 自行车、飞船转为 8 件 glTF 2.0 GLB 至 `public/resources/Model/GLB/artist_retrovandal/`。玩具/飞船沿 FBX，BMX 沿保留 5 材质分组的 OBJ，三角形数与 FBX 相同；总 27,876 三角形、12 渲染网格。世界变换/单位烘入原面角，底部居中/Y-up，位置/法线/UV float32 最大误差 2.9802322387695312×10⁻⁸，无零法线修复/简化/动画/骨骼。

恢复 Blender 忽略的旧 FBX 单层 LayeredTexture 颜色连接及原 Diffuse；玩具沿作者配套法线图（Bunny 使用 toyrabbit），normal linear/scale=1；轮辐原 PNG alpha 保留为 MASK=.5。BMX OBJ 未附 MTL，FBX 缺少 frame；从同套 3DS 恢复原绿色车架，车架采用非金属漆材质，原 shininess 与 colour 一致，使用对应 PBR 粗糙度近似。旧 Phong/层纹理转换为 PBR 为材质近似，不声称逐像素无损。35 张原编码 PNG/JPEG 按哈希共享于 `SharedTextures/artist_retrovandal/`，最大 1024×1024，不缩放/重编码；22 张飞船涂装 512×512，uvmap.jpg 为制作指南而非运行时贴图。模型/图像 7,499,391 字节（7.15 MiB），沿既有作者 URI/缓存，加载器未改；玩具/飞船原说明和署名在 notices/，BMX 来源未附独立说明。

单一预设 `artist-retrovandal-model-test`，玩具/BMX/飞船三内部区域，29 展示实例；22 涂装共享 Fighter.glb，以 materialOverrides 切共享图。实测最大边 2.8/底部落地，玩具转向展示视角。`codex-tools/model-assets/retrovandal/` 保存审计、复现和最终报告；`importRetrovandalAssets.mjs --verify`、`buildRetrovandalShowcase.mjs --check`、`verifyRetrovandalAssets.mjs` 及 `--overview` 通过；单模型 14 图片、概览 35 图片各请求/上传一次，33 独立材质。默认 dist 构建、正式 file:// Lab/材质 Inspector 与其他四消费者通过；`retrovandal/checkPublication.mjs` 核验 46 文件 public/dist 哈希、配置和新增索引一致。截图/日志在 `.asset-migration/retrovandal/`；清理本次中间副本和 Blender/Electron 缓存释放 105,841,904 字节（100.94 MiB，包含 BMX 材质复核新增缓存），来源未修改。

## 2026-10-05：Bitsoft 游戏机、日用品与家具

只读审计 `D:/Model/ARTIST——bitsoft` 的 128 文件，无原生 GLB/glTF；14 ZIP 的 114 项与解压来源一致。Blender 4.3.2 读取作者 12 个 blend，按独立物件和成套组件转为 53 件 glTF 2.0 GLB 至 `public/resources/Model/GLB/artist_bitsoft/`：游戏机 17、日用品 12、其他家具 4、卧室桌组组件 19、房屋 1。保留作者各款式，PlayStation 含线缆、日式桌子含影子组件。应用 Mirror/SmoothByAngle 等来源修改器，37 来源网格、55 发布网格、67 渲染网格、6,023 三角形；实际有面顶点用于底部居中/Y-up，原面角位置/法线/UV/颜色编码核验，最大 float32 误差 5.960464477539063×10⁻⁸，零法线修复 0，不简化。学校椅子只有 frame=1 的 scale=1 静态关键帧，没有运动动画。

原 `Furniture/BedroomDesk.glb` 已由 `Furniture/BedroomDesk/` 下 19 个完整物件替代，41 个连通块按语义组合，不拆碎瓶盖/支架/椅腿；全部面恰好分配一次。`bedroom-split-validation.json` 对整套与拆件逐三角形核验：1,231 三角形完整、位置最大误差 2.9802322387695312×10⁻⁸、法线/UV 精确相同，34 个其他模型及全部图片逐字节不变。空桌的旧图集含物品影子，仅第 454 面的两个三角形改用原白漆色的纯色 PBR 材质，UV/图集不改，其他材质精确保留，无新图片。整套和迁移前元数据备份在 public/dist 外。

30 张 PNG 按哈希共享于 `SharedTextures/artist_bitsoft/`，沿既有作者 URI 映射；25 张保留原编码，5 张派生图转镜框/影子透明度、金属颜色亮度和木/金属粗糙度 G 通道，量化误差 ≤1/255，原尺寸最大 1024×1024。源程序 AO/ColorRamp 乘色近似烘焙到浮点 COLOR_0，隔离备选物件避免互相遮挡，不宣称逐像素材质无损。直接图像表面沿 KHR_materials_unlit，其他保持 PBR/透明裁切及采样；学校木/金属法线沿来源实际链和强度，两张缺失的橡胶图沿黑色/roughness=.5 后备，省略缺失法线。模型/图像共 11,637,960 字节（11.10 MiB），无额外压缩解码要求，核心加载器未改。12 套原许可说明随模型保存，来源未修改。

单一预设 `artist-bitsoft-model-test` 展示全部 53 件，五个内部类型区；按实测最大边 2.8/底部居中/source 透明策略，展台顶部 -.01 避免原影子共面。`codex-tools/model-assets/bitsoft/` 保存审计和最终验证；`importBitsoftAssets.mjs --verify` 核验来源/发布/图片/无孤立图，`buildBitsoftShowcase.mjs --check` 检查覆盖/布局/整库目录，`verifyBitsoftAssets.mjs` 及 `--overview` 实际 WebGL 全通过，67 份独立材质，30 图各下载一次；SNES 相同图片的不同来源采样分别保留，纹理上传 31 次。默认 dist 构建、正式 file:// Lab/材质 Inspector 与其他四模型消费者启动通过，`bitsoft/checkPublication.mjs` 核验 96 个 public/dist 文件及配置一致。截图/日志在 `.asset-migration/bitsoft/`，中间副本和 Blender/Electron 缓存已清理，累计释放 117,688,339 字节（112.24 MiB），本次拆分清理 57,185,381 字节（54.54 MiB）；详见该审计目录 README。

## 2026-10-05：Qabsurdo 模块化房屋构件

只读审计 `D:/Model/ARTIST——qabsurdo` 20 文件，无原生 glTF/GLB；ZIP 的 19 项与解压来源逐字节一致。Blender 4.3.2 读取单一 FBX，按作者已有独立物件拆为 28 件 glTF 2.0 GLB 至 `public/resources/Model/GLB/artist_qabsurdo/`：墙体 12、完整门 2、立柱 1、地板 13；窗框/玻璃随墙，门/把手一起保留。28 来源网格、47 渲染网格、1,130 三角形，无动画/骨骼/顶点颜色；原三角形面角烘入世界变换、转 Y-up 并底部居中，位置/法线/UV 数组编码核验，最大 float32 误差 5.960464477539063×10⁻⁸，零法线修复 0，不简化/重铺 UV。

12 张原编码 PNG/JPEG 共享于 `SharedTextures/artist_qabsurdo/`，沿既有 `__shared_textures__/artist_qabsurdo/` 映射；原尺寸最大 480×480，不缩放/重编码。修复作者旧绝对路径，按路径文件名匹配真实图。普通材质 TransparentColor 白色被 Blender 回退成 alpha=0，结合 FBX 缺省 Opacity/TransparencyFactor 和作者截图修复为不透明；玻璃以显式来源 Opacity=.5 转 BLEND，不照搬非标准 RGB-to-alpha 路径，材质取舍有记录。织物地板 2.5 倍重复沿 KHR_texture_transform，包含 V 翻转补偿；其余沿标准 FBX PBR/双面/线性采样/mipmap/repeat，省略未接图片的法线占位。模型/图片共 511,316 字节（0.49 MiB），无压缩解码要求，核心加载器未改。

单一预设 `artist-qabsurdo-model-test` 展示全部 28 件，四个内部类型区；实际顶点测量最大边 2.8/底部居中/source 透明策略，墙与门的展示实例转向初始视角。`codex-tools/model-assets/qabsurdo/` 保存来源/拆分/转换/材质审计及最终验证；`importQabsurdoAssets.mjs --verify` 核验来源/发布/图片/无孤立图，`buildQabsurdoShowcase.mjs --check` 检查覆盖/布局/整库目录，`verifyQabsurdoAssets.mjs` 及 `--overview` 实际 WebGL 全通过，47 份独立材质、12 图各请求/上传一次。默认 dist 构建及正式 file:// Lab/材质 Inspector、其他四模型消费者启动通过，`qabsurdo/checkPublication.mjs` 核验 41 个 public/dist 文件与配置一致。截图/日志在 `.asset-migration/qabsurdo/`，转换 GLB 和 Blender/Electron 缓存已清理，累计释放 76,514,159 字节（72.97 MiB）；来源未修改，复现与透明策略取舍见该目录 README。

## 2026-10-05：Codyanka 医疗道具与易拉罐

只读审计 `D:/Model/ARTIST——codyanka` 59 文件，无原生 glTF/GLB；3 ZIP、1 RAR 的 55 项与已解压来源逐字节一致。两个新版 blend 无法由 Blender 4.3 读取，采用作者同套 17 FBX 转 glTF 2.0 GLB 至 `public/resources/Model/GLB/artist_codyanka/`：医疗 5、易拉罐形状/状态 12。药箱本体/盖/搭扣、药瓶本体/盖、注射器筒/活塞/液体保持完整。22 来源网格、23 渲染网格、4,268 三角形；静态世界变换烘入原面角、转 Y-up 并底部居中，位置/法线/UV/颜色数组编码核验，最大 float32 误差 3.725290298461914×10⁻⁸，零法线修复 0。原药瓶/药片顶点阴影作为 COLOR_0 接入，FBX 未重连该属性的取舍已记录；保留标准 PBR/高光与液体贴图发光，不宣称恢复新版 blend 专用 shader。

24 张原编码 PNG（医疗 4、10 套易拉罐包装 clean/worn 共 20，最大 256×256）共享于 `SharedTextures/artist_codyanka/`，沿既有 `__shared_textures__/artist_codyanka/` 映射，不缩放/重编码；修复 FBX .fbm 旧路径，不发布未用 512×512 合集。注射器沿作者 Unity Point/mipmap/repeat、玻璃 BLEND、Body/Fluid OPAQUE，玻璃原图 alpha=255 不人为改透明度；其余沿 FBX 线性采样。保留原 CC0 注射器说明，不扩展至其他套件。模型/图片共 1,062,539 字节（1.01 MiB），核心加载器未改，无动画/骨骼/Draco/KTX2 要求。

单一预设 `artist-codyanka-model-test` 展示 17 款及 19 个复用标准罐的备用包装样例，共 36 实例、三个内部区域；沿 materialOverrides 切共享图，不复制几何，实际顶点测量最大边 2.8/居中落地/source 透明策略。`codex-tools/model-assets/codyanka/` 保存来源/转换/材质审计与最终验证；`importCodyankaAssets.mjs --verify` 检查来源/发布/图片/无孤立图，`buildCodyankaShowcase.mjs --check` 检查覆盖/布局/整库目录。`verifyCodyankaAssets.mjs` 及 `--overview` 实际 WebGL 全通过，完整展示 38 份独立材质、24 图各请求/上传一次。默认 dist 构建及正式 file:// Lab/材质 Inspector、其他四模型消费者启动通过，`codyanka/checkPublication.mjs` 核验 43 个 public/dist 文件和配置一致。截图/日志在 `.asset-migration/codyanka/`；转换 GLB 和 Blender/Electron 缓存已清理，释放 45,526,625 字节（43.42 MiB），来源未修改。复现和跨平台材质取舍见该目录 README。

## 2026-10-05：Oxygen3d 环境构件、设施与道具

只读审计 `D:/Model/ARTIST——oxygen3d` 全部 83 文件，13 ZIP 的 70 项与已有来源逐字节一致。8 套原生 glTF 2.0 GLB 拆出 175 件，保留原几何缓冲/UV/法线/索引/PBR/采样并逆向核验；完整大门、电话听筒、文件柜抽屉和军事大门组件一起保留，集装箱六颜色 LOD0–3 全部保留。另 5 套作者 FBX 转为 211 件；同套 Blender 5.x blend 无法由 Blender 4.3 读取，采用 FBX 标准材质，不宣称恢复新版 blend 专用 shader。静态三角形面角逐项核验，float32 最大误差 5.960464477539063×10⁻⁸、零法线修复 0，不简化、不重铺 UV。

386 件发布至 `public/resources/Model/GLB/artist_oxygen3d/`，19 张原编码 PNG/JPEG 共享于 `SharedTextures/artist_oxygen3d/`，沿既有 `__shared_textures__/artist_oxygen3d/` 映射；没有缩放或重编码，最大图 2731×2048。保留实际标准 PBR/normal/ORM/emissive/alpha/采样；不把未接图片的 FBX 法线占位或常量材质名称推断为缺图。模型与图片共 53,897,195 字节（51.40 MiB），无动画/骨骼/Draco/KTX2 要求，核心加载器未修改。新增单一预设 `artist-oxygen3d-model-test`，13 个内部类型区展示全部模型，真实顶点测量统一最大边 2.8、底部居中与 source 透明策略。

`codex-tools/model-assets/oxygen3d/` 保存来源/分包/转换审计及 validation/overview-validation/production-validation；`importOxygen3dAssets.mjs --verify` 核验来源/发布/图片/无孤立图，`buildOxygen3dShowcase.mjs --check` 核验覆盖/布局/整库目录，`verifyOxygen3dAssets.mjs` 和 `--overview` 实际 WebGL 检查通过：475 渲染网格、487,425 三角形、439 份独立材质，19 图各请求/上传一次。默认 dist 完整构建、正式 file:// Lab/材质 Inspector 与其他四消费者启动通过；`oxygen3d/checkPublication.mjs` 核验 406 个 public/dist 文件及预设/索引一致。截图/日志在 `.asset-migration/oxygen3d/`，转换副本和 Blender/Electron 缓存已清理，释放 159,278,324 字节（151.90 MiB），来源未修改；复现与材质取舍见该目录 README。

## 2026-10-05：Aleksicluka 与 Dysfunctional-games PSX 道具和角色

只读审计两作者 `D:/Model/ARTIST——<作者>` 共 45 文件，无原生 glTF/GLB。Aleksicluka 三 ZIP 与现有 OBJ/MTL/PNG 重复；Dysfunctional-games 外 RAR 的 30 项与已解压内层包/说明一致，29 个内层 RAR 安全解包到项目临时目录。导入 41 件 glTF 2.0 GLB：`artist_aleksicluka` 3，`artist_dysfunctional-games` 38（道具 22、工具 6、武器 7、角色 3）。围栏/石墙按完整模块拆出；树、枪等组件保持完整。现实男性两个作者头部各与原衣裤组成完整角色；Baconleaf 保留六组件、16 骨骼、49 通道当前动画及发型 morph，来源没有有效骨架的现实角色不伪造骨架。

40 静态模型按原三角形面角编码，烘入世界变换后居中落地，位置/UV 最大 float32 差 5.961×10⁻⁸，有效法线最大差 1.193×10⁻⁷；hammer 原 24 零法线面角修复为原三角形面法线。Coffee/Glock 镜像修改器生成完整几何；角色沿 Blender 4.3.2 原生 glTF 导出，独立验证骨骼/动画/morph，不宣称通过静态面角证明。源 shader 的 multiply 顶点阴影及 RGB-to-BW 转标准 COLOR_0，来源金属/粗糙、双面、镂空阈值、树皮 UV Mapping 和圣诞树发光保留；Flintlock 程序化高光色用标准 PBR 默认表现。来源缺失的 GraveDirt、OldCamera、GladiatorBaton 三法线图及离线围栏位移节点省略并明确记录，颜色贴图正常。

46 张原编码 PNG/JPEG（最大边 1024，不缩放/重编码）按作者放在 `SharedTextures/artist_<作者>/`，继续使用既有 `__shared_textures__/artist_<作者>/` 映射；旧 blend 路径按同包原图解析，Glock 颜色图从原 blend 内嵌图片提取。模型 1,760,296 字节 + 图片 11,503,885 字节 = **13,264,181 字节（12.65 MiB）**，不发布重复格式、压缩包、GIF 和备用分辨率图；核心加载器未改动，原始来源未修改。

新增一个预设 `artists-aleksicluka-dysfunctional-games-model-test`，全部 41 件、五个内部作者/类型分区，按真实顶点（角色含蒙皮/morph）测量生成最大边 2.8、居中落地及 source 透明策略，不自动播放动画。来源/分包/材质/转换审计在 `codex-tools/model-assets/two-psx-authors/`；`importTwoPsxAuthorAssets.mjs --verify` 核验来源/发布，`--refresh` 可在已发布文件和路径集合核验后重建；`buildTwoPsxAuthorShowcase.mjs --check` 校验布局、覆盖及整库目录。

`verifyTwoPsxAuthorAssets.mjs` / `--overview` 实际 WebGL 逐件/整场景检查通过：56 渲染网格、10,313 三角形、原图/采样/正确图片索引、UV/法线/顶点颜色、透明度、材质隔离；52 份独立材质，46 图各请求/上传一次。角色中间帧动画真实改变蒙皮顶点且坐标有限。默认 dist 构建、正式 file:// Lab/材质 Inspector 与其他四消费者启动通过；`two-psx-authors/checkPublication.mjs` 核验 89 个 public/dist 文件、预设和索引，结果在 validation/overview-validation/production-validation。截图和日志在 `.asset-migration/two-psx-authors/`；本轮解包副本、嵌入 GLB、图片副本及 Blender/Electron 缓存已清理，释放 194,576,512 字节（185.56 MiB），保留来源审计和最终验证。复现步骤、标准材质取舍和缺图说明见该目录 README。

## 2026-10-05：Doctor-sci3nce PSX 工具、医疗与香烟道具

只读审计 `D:/Model/ARTIST——doctor-sci3nce` 全部 163 文件：32 FBX / 32 OBJ / 32 MTL / 51 PNG / 13 JPEG / 3 ZIP，无原生 GLB/glTF。ZIP 的 160 项与已解压内容逐字节一致；同款 OBJ/MTL 不重复发布。Blender 4.3.2 读取 FBX，导入 32 件完整 glTF 2.0 GLB 至 `public/resources/Model/GLB/artist_doctor-sci3nce/`：工具 16、医疗 8、香烟 8。工具箱满/空/闭、医疗包开合及烟盒/香烟原状态保留；满工具箱六组件整体保留，独立工具另有作者原模型。37 来源网格 / 2,327 三角形，烟盒多材质使 Babylon 渲染网格共 38；无动画/骨骼/压缩解码要求。

按来源三角形面角直接编码，静态世界变换烘入坐标后居中落地，保留原形状/比例/方向、对象组合、UV 和有效面角法线，避免 Blender glTF 导出器对个别法线的改变。位置/UV 最大 float32 差 2.981×10⁻⁸，法线最大差 1.193×10⁻⁷。仅开放医疗包原 **9 个零法线面角** 修复为合法 glTF 单位 +Z；不删除三角形、不简化、不重铺 UV，不声称这些无效法线原样保留。几何与接入材质前后的 BIN 相同，材质分组保留。

24 张原编码 PNG/JPEG 共享于 `SharedTextures/artist_doctor-sci3nce/`，沿既有 `__shared_textures__/artist_doctor-sci3nce/` 映射。旧 FBX 图片绝对路径解析到同套真实纹理，排除同名宣传截图；手锯/背锯同内容图片去重，满工具箱复用独立工具原图。实际图最大边 715，不缩放/重编码；宣传和未用绘制参考图不发布。标准 baseColor、来源 roughness=0.5 / metallic=0、双面及 Linear/mipmap/repeat；植物/药瓶真实 RGBA 镂空使用 MASK 0.5，完全不透明图片的重复 alpha 链接及无图片的法线占位省略，取舍记录于 materialSettings。模型 307,984 字节 + 图像 938,484 字节 = **1,246,468 字节（1.19 MiB）**，来源和其他作者资产未修改，核心加载器未改动。

新增一个作者预设 `artist-doctor-sci3nce-model-test`，32 件全部展示，工具/医疗/香烟为三个内部类型分区。按真实顶点测量生成最大边 2.8、居中落地布局，指定 source 透明策略。`doctor-sci3nce/auditSources.py`、`auditBlender.py` 审计来源及物件/材质，`convert.py` / `geometryProof.py` 转换及面角验证；`importDoctorSci3nceAssets.mjs --verify` 核验发布/来源/图片/无孤立图，`buildDoctorSci3nceShowcase.mjs --check` 校验布局、覆盖和整库目录。

`verifyDoctorSci3nceAssets.mjs` / `--overview` 逐件和完整场景的真实 WebGL 验证通过：原图尺寸及每部位对应图片、单位法线/UV、三角形、PBR/透明度/采样、居中落地与实例材质隔离，24 图各请求/上传一次，完整场景使用 38 份独立材质。默认完整构建、正式 file:// Lab/材质 Inspector 及其他四消费者启动通过；`doctor-sci3nce/checkPublication.mjs` 核验 57 个 public/dist 资源文件、预设及索引。永久记录在该目录 validation/overview-validation/production-validation，日志/截图在 `.asset-migration/doctor-sci3nce/`；本轮转换中间文件和浏览器/Blender 缓存已清理，释放 54,673,195 字节（52.14 MiB），保留审计/记录/日志/截图。复现及取舍见该目录 README。

## 2026-10-05：旧 cuboid 纸箱统一至 T4Kum 作者目录

根目录 `public/resources/Model/GLB/` 的 16 个 cuboid / cuboid2–8 / Opened 同款从 public/dist 删除，public 减少 491,104 字节（479.59 KiB）；它们重复内嵌同一张 546×1091 PNG。按居中世界几何/法线和贴图像素坐标逐件核对到现有 `artist_t4kum/ClosedBoxes/`、`OpenBoxes/`，不是按编号盲目映射：例如 cuboid→ClosedBox02，cuboid2→ClosedBox01，cuboid5Opened→OpenBox08。旧 Blender 编码/裁过空白区域的图集与原作者 glTF 不同，不声明整个文件逐字节一致；模型形状与图集取样像素对应一致，沿用作者共享 PNG、原材质和像素采样，不修改作者资源。

`local-model-loading-test`（20 模型）与 `crossroads`（161 模型）的 32 处引用更新为对应作者路径，保持 ID、朝向、缩放及其他声明，只补偿新模型居中原点导致的位置差异；不把旧偏移注入作者公共资产。三个旧 modelAssetProfiles 条目没有有效变换（均为默认值），随旧路径清除，其他条目不变。场景编辑器菜单/添加/失败撤销验证的测试资源同步到作者纸箱，支持实际目录层级选择。

`t4kum/auditLegacyCuboids.mjs` 在删除前确定唯一匹配，`replaceLegacyCuboids.mjs` 更新配置及记录，`--verify` 检查旧资源不存在、新路径 public/dist 和配置一致，反向还原核对其他预设字段与资产校正没有变化。删除前 `verifyT4kumAssets.mjs --legacy` 实际加载 32 对新旧实例并双向比较世界顶点，最大距离 2.056×10⁻⁶；原图尺寸变化按像素 UV 比较，最大误差低于 0.00005 像素。默认完整构建、六个菜单/字段测试、实际编辑器浏览器回归、两个正式 file:// 预设及材质 Inspector、四个其他消费者启动均通过；T4Kum 作者预设整库校验通过。映射及配置变更持久化在 `codex-tools/model-assets/t4kum/legacy-cuboid-replacement.json`，最终验证在 legacy-cuboid-validation.json；本轮日志/旧配置小型副本/顶点验证在 `.asset-migration/cuboid-replacement/`，不保留重复 GLB 备份，浏览器临时缓存已清理。

## 2026-10-05：T4Kum 像素风书架、书籍、纸箱与时钟

只读检查 `D:/Model/ARTIST——t4kum` 全部 27 个文件：三个套件各自 glTF/OBJ/FBX/MTL/PNG/EN、ES 授权/网页，以及三个 RAR；压缩包 24 项与已解压文件逐字节一致。来源三份 glTF 已为 2.0，直接无损封装并按完整物件拆为 27 个 GLB 至 `public/resources/Model/GLB/artist_t4kum/`：3 书架、6 书、8 封闭纸箱、8 开放纸箱、2 时钟。31 来源网格唯一覆盖，868 三角形；时钟机身、指针及摆件保持完整，纸箱父组变换保留。新增底部中心父节点，不重编码几何，不简化或重铺 UV；保留的顶点/法线/UV/索引缓冲、材质、采样经反向索引及 JSON 核验一致。无需 Blender。

三张原 glTF 内嵌 PNG 沿原编码在 `SharedTextures/artist_t4kum/` 按内容哈希共享，使用既有 `__shared_textures__/artist_t4kum/` 映射；与旁边独立 PNG 的像素内容不同，未盲目替换。尺寸 2048×2048 / 1024×2048 / 512×512，合计 815,478 字节；保留 NEAREST 无 mipmap / CLAMP、标准 baseColor、metallic=0、roughness=1、MASK cutoff=0.05 和双面。模型 112,192 字节，模型加图 **927,670 字节（0.88 MiB）**。原 OBJ/FBX/MTL、重复 RAR 和网页不重复发布，三个套件授权原文留在作者目录 Licenses/。原始来源未修改，核心加载器未改动。

新增并登记一个预设 `artist-t4kum-model-test` 展示全部 27 件，场景内部五类型分区，实际顶点边界测量生成最大边 2.8、居中落地布局，指定 source 透明策略。来源审计、拆分及图片依赖在 `codex-tools/model-assets/t4kum/`；`auditSources.py` 审计来源和压缩包，`importT4kumAssets.mjs --verify` 从原 glTF 精确重建并核验全部发布文件，`buildT4kumShowcase.mjs --check` 校验布局、完整覆盖和整库目录。

`verifyT4kumAssets.mjs` / `--overview` 逐件及完整场景的实际 WebGL 验证通过：31 网格、868 三角形、原图尺寸/采样、PBR/透明度、居中落地、27 份实例独立材质，三图各请求/上传一次。默认完整构建和正式 file:// Lab/材质 Inspector、其他四消费者启动通过；`t4kum/checkPublication.mjs` 核验 37 个 public/dist 资源文件、预设与索引，结果在 validation/overview-validation/production-validation。截图和日志位于 `.asset-migration/t4kum/`；本轮解包副本及浏览器缓存已清理，释放 46,672,674 字节（44.51 MiB），保留审计及验证结果。复现步骤见该目录 README。

## 2026-10-04：Electron 验证工作目录隔离

根目录的 84 个乱码/空拼写目录仅含空 `Microsoft/Spelling/neutral` 子树或为空，与 Windows Codex 沙箱原生拼写检查问题相符；已移至忽略目录 `.asset-migration/stray-spelling-directories/`，清单保存原路径与时间，未改动模型或图片。

所有 20 个 Electron 验证入口使用 `codex-tools/electronWorkspace.cjs`，资源及报告路径通过 `resolveRepoPath` 锚定仓库；19 个启动脚本统一用 `codex-tools/spawnElectron.mjs` 在进程启动前指定系统临时工作目录，进程关闭后清理。`verify:file` 经 `codex-tools/runElectronVerification.mjs` 使用同样隔离。此措施隔离异常写入，不宣称修复 Windows/Codex 的底层缺陷。三次实际隐藏窗口验证真实 PNG 加载、两次正常退出和一次失败退出均通过，临时目录清理成功，根目录无新增乱码目录。新增入口须遵循 AGENTS.md 的同样规则。

## 2026-10-04：旧 Ggbot 汽车引用统一至作者资源

`local-model-loading-test` 中旧 `Car1_ggbot_itch_io.glb` 替换为作者展示预设同款 `artist_ggbot/Cars/Car01.glb`，保持模型声明 ID、位置、朝向和缩放；名称更新为 Ggbot Car01 原版。两模型的 POSITION/NORMAL/TEXCOORD_0/索引四份二进制数据逐字节相同，新版沿作者共享贴图和居中落地原点。旧 53,808 字节内嵌 GLB 从 public/dist 清除，原作者来源和其他模型不改动，资源选择和已有预设统一使用作者目录。

默认完整构建通过，正式 file:// `local-model-loading-test` 全部 20 模型及材质 Inspector、其他四消费者启动通过；新汽车与更新预设的 public/dist 内容一致，运行时目录已无旧路径引用。作者 41 配色展示预设校验通过；本轮生产验证缓存已清理，日志在 `.asset-migration/ggbot-car-replacement/`。

## 2026-10-04：Ggbot PSX 汽车与全部原作者配色

审计 `D:/Model/ARTIST——ggbot` 的全部 96 个文件：12 blend / 12 OBJ / 12 MTL / 42 PNG / 16 OGG / 1 ZIP / 1 URL；来源没有 glTF/GLB，ZIP 95 条内容与已解压文件完全一致。Blender 4.3.2 从 blend 导入 12 个 glTF 2.0 GLB 至 `public/resources/Model/GLB/artist_ggbot/`：10 款完整汽车（Car01–08、Car05Police、Car05Taxi）、独立 Wheel 与 CarShadow。共 12 渲染网格 / 4,207 三角形，仅新增底部中心父节点，不简化、不重铺 UV、不拆散汽车。逐三角形面角集合核验位置/UV（最大误差 1.014×10⁻⁶）及 split normals（Blender 重编码最大分量差 5.648×10⁻⁵）；材质/外图接入前后 BIN 相同。OBJ/MTL/ZIP 同款及音效/URL 不重复发布，原始来源保持只读。

41 张来源 PNG 沿原编码逐字节共享于 `SharedTextures/artist_ggbot/`，使用现有 `__shared_textures__/artist_ggbot/` 映射。车辆 128×128、车轮 48×48、车影 64×128，不升降尺寸；保留 NEAREST 像素采样与来源标准 PBR 常量。车影沿原 RGBA alpha×0.5，BLEND 双面，预设显式 `transparencyPolicy: source` 保留渐变，避免默认裁切策略改变外观。模型 306,924 字节 + 图片 844,027 字节 = 1,150,951 字节（1.10 MiB），换色不复制几何。本轮不修改核心加载器。

新增并登记一个作者预设 `artist-ggbot-model-test`，12 款 / 41 件展示，11 个内部车型/配件分区。原作者全部颜色、积雪和警车涂装通过 glTF 材质索引 0 的实例贴图覆盖；按用户选择，单配色模型保留原版，不额外制作涂装。实际顶点边界测量布局，最大边 2.8、居中落地，平面车影抬高 0.02。来源/转换/配色依赖和说明在 `codex-tools/model-assets/ggbot/`；`auditSources.py`/`audit.py`、`prepare.mjs`/`convert.py` 完成审计和转换，`importGgbotAssets.mjs --verify` 核验来源/发布/原 PNG/几何和无孤立图片，`buildGgbotShowcase.mjs --check` 验证预设及整库目录。

`verifyGgbotAssets.mjs` / `--overview` 实际 WebGL 验证 12 款、全部 41 配色的采样/尺寸/PBR/透明车影、实例材质隔离及完整场景位置/落地，41 张共享图各请求/上传一次。默认完整构建及正式 file:// Lab/材质 Inspector、其他四消费者启动由生产验证检查；`ggbot/checkPublication.mjs` 核验 54 个 public/dist 资源文件、预设与索引，结果存入 validation/overview-validation/production-validation。日志及截图在 `.asset-migration/ggbot/`，本轮临时几何和浏览器缓存完成后清理。

上述检查已全部通过，完整场景使用 41 份独立材质。已释放本轮临时几何及验证缓存 45,271,119 字节（43.17 MiB），清理后再次核验来源/发布/预设和 public/dist；保留审计、配色截图和日志，原始 96 文件未修改。

## 2026-10-04：Rayzngames 台式风扇四配色与 PBR 缩至 512

按用户后续指定，`artist_rayzngames/Fan/TableFan.glb` 的蓝/绿/淡红/黄四颜色图、法线及 ORM 六图全部从 2048×2048 缩为 512×512，合计 21,067,896 → 1,731,885 字节（20.09 → 1.65 MiB，减少 91.78%）。只改 GLB 图片 URI，BIN 和其余 JSON 相同，7 网格/7,014 三角形、UV/法线/材质/采样不变；四配色实例覆盖路径同步，原作者预设仍为 107 款/163 件。六张无其他引用的旧图从 public/dist 清理，39 个 D:/Model 来源只读且哈希不变，其余 106 模型及其图片不变。Ray 作者现为 21 张图片，模型加图 35,149,362 字节（33.52 MiB）；下方此前 TableFan 保留大图的记录为历史。

`codex-tools/optimizeTableFanTextures512.mjs --verify` / `model-assets/tablefan-512/report.json` 校验尺寸、来源、旧图清除和非图片数据不变；既有 `selected-textures-512/replay.mjs` 及 Ray 导入器支持默认图和配色覆盖图的确定性重放，重导入保留 512 并不发布旧图。前次飞刀/城市风扇审计沿原始基线验证后续调整链。Ray 实际逐件加载验证严格核验优化图片 512 和四配色更新，完整作者场景验证尺寸/落地/独立材质、21 图各上传一次；正式发布验证沿 `rayzngames/checkPublication.mjs`。记录和复现说明见 `model-assets/tablefan-512/README.md` 与 Ray 最新验证文件，小型调整前 GLB/清单/预设备份及日志在 `.asset-migration/tablefan-512/`，不额外保留旧大图副本。

## 2026-10-04：Realduende 飞刀与 Rayzngames 城市风扇贴图缩至 512

按用户指定，`artist_realduende/Weapons/ThrowingKnife.glb` 的颜色/法线/ORM 三图从 4096×4096 缩为 512×512，共从 11,917,249 字节降至 284,705 字节（278.03 KiB）；`artist_rayzngames/CityIndoor/Fan.glb` 的颜色/法线/金属粗糙/自发光四图从 2048×2048 缩为 512×512，共从 8,191,757 字节降至 734,681 字节（717.46 KiB）。PNG 颜色/数据 Lanczos，RGBA 预乘透明；法线 BOX 在线性编码域平均并重新归一化。仅改 GLB 图片 URI，BIN 字节和其余 JSON 反向核对相同，顶点/索引/网格法线/UV/节点/材质/采样不变，飞刀 2,376 三角形、城市风扇 6,886 三角形保持原值。

飞刀三张旧图无其他引用，从 public/dist 移除。城市旧图集仍由其他 51 件城市道具使用，为风扇单独生成四张小图；其余城市模型及独立 TableFan/四配色哈希不变。public 资源净减少 10,897,863 字节（10.39 MiB），城市共用大图不计为删除。Rayzngames 现有 21 张图片，模型加图 54,485,373 字节；七作者仍 112 张图片，模型加图 13,754,651 字节，下方原导入大小属于调整前历史。

两套 manifest、图片来源/尺寸记录、测量哈希和作者 README 已同步。`codex-tools/optimizeSelectedModelTextures512.mjs --verify` 校验两模型图像尺寸、来源/其他模型图片不变、旧图无残留及几何/材质不变；`selected-textures-512/resize.py` 执行确定性缩图，`replay.mjs` 接入两原导入器，重做转换时保持 512 调整；`verifySelectedModelTextures512.mjs` 实际加载两模型，检查 PBR/镂空、原边界/三角形、实例材质隔离及图片共享，七张图片各请求/上传一次。两个作者及其余六作者预设真实加载通过，Rayzngames 21 图、七作者 112 图各上传一次。默认完整构建、两变更预设的正式 file:// Lab/材质 Inspector、四其他消费者启动以及 public/dist 对应验证通过。记录在 `codex-tools/model-assets/selected-textures-512/`，本轮截图/日志和小型调整前 GLB/清单备份在 `.asset-migration/selected-textures-512/`，大图不另留副本，原始 D:/Model 来源保持不变。

## 2026-10-04：Rayzngames 模型、共享 PBR 与作者展示

只读检查 `D:/Model/ARTIST——rayzngames` 的 39 个文件（5 FBX、30 图片、4 ZIP），来源无 GLB。ZIP 文件与已解压素材重复。通过 Blender 4.3.2 转为 107 款 glTF 2.0 GLB，置于 `public/resources/Model/GLB/artist_rayzngames/`：运输船 1、台式风扇 1、城市街道 22、室内与杂物 30、医疗用品 52、医疗箱 1。城市 80 网格按完整物件拆为 52 款，医疗 43 网格拆为 53 款；电箱门/开关、风扇按钮/叶片/罩壳、剪刀及医疗箱扣件保持完整。九个单网格里合并的多瓶药/胶带卷/三叠敷料进一步拆为 28 件，瓶盖、胶带头及各叠敷料仍完整，顶点/面索引唯一覆盖；拆片后恢复来源面角法线，避免 Blender 内部重新编码的微小变化。船保留六组件，风扇使用作者 `Fan_Np` 游戏网格，排除同款高模。136 个来源网格的顶点及面覆盖一次（拆出后 155 个渲染网格），共 83,972 个三角形；不简化、不重铺 UV，仅父节点居中落地，独立医疗物品不重复导出原箱体父网格。

用户明确选择贴图最大 2048×2048；原始 4K/8K 不修改。FBX 无可用贴图链接，按同套来源补齐标准 baseColor/alpha、切线法线、ORM 及城市自发光；ORM R=AO（未提供则白）、G=roughness、B=metallic，城市 smoothness 转 1-smoothness，16 位灰度量化为 8 位。法线缩小后重新归一化，船采用明确的 OpenGL 来源，其他按来源方向；城市透明镂空 MASK，船玻璃和医疗透明度用 BLEND。图像降低分辨率属于经确认的有损处理。17 张 PNG 按内容哈希在 `SharedTextures/artist_rayzngames/` 共享，沿既有 core/model URI；风扇四配色和医疗两配色用实例材质覆盖，不重复几何。模型加贴图 53,750,692 字节（51.26 MiB），原全部 FBX+图片 430,126,579 字节（约减少 87.50%），不发布 ZIP、重复高模和非运行时烘焙图。

新增一个作者预设 `artist-rayzngames-model-test`，107 款 / 163 件展示，内部六类型分区、紧凑两列展台，最大边 2.8、居中落地，已登记 `config/sceneEnvironmentPresets/index.json`。逐件和完整预设的实际 WebGL 加载、PBR/UV/法线/配色、材质隔离及布局验证通过，163 件使用 164 份独立材质；共享图各请求/上传 17 次。默认完整构建、正式 file:// Lab/材质 Inspector 与四消费者启动，以及 125 个新资源文件、预设和索引的 public/dist 内容验证通过。来源/转换/通道配方与验证记录在 `codex-tools/model-assets/rayzngames/`，截图和日志在 `.asset-migration/rayzngames/`；转换副本、临时贴图和浏览器/Blender 缓存完成后清理，原始来源保持不变。核心加载器未修改。

`auditSources.py`/`audit.py`/`auditComponents.py`/`verifyArchives.py` 审计来源、独立医疗几何岛和压缩包，`prepare.mjs` 保证完整对象覆盖，`prepareTextures.py` 生成标准通道，`convert.py` 只导出选定完整物件并恢复拆片源法线；`importRayzngamesAssets.mjs --verify` 验证来源/发布哈希、三角形/PBR/图片尺寸与依赖，`buildRayzngamesShowcase.mjs --check` 检查预设及目录，`verifyRayzngamesAssets.mjs`/`--overview` 实际加载，`checkPublication.mjs` 记录正式发布检查。已清理本轮临时副本、浏览器/Blender 缓存和補拆前临时备份，共释放 152,705,562 字节（145.63 MiB），清理后来源/发布/预设及 public/dist 验证再次通过；保留源审计、转换记录、截图和日志。完整复现及取舍见该目录 README。

## 2026-10-04：Mayvector、Acchihaven、Heyitscdr、Blazowacho、Jacarandaes、Luriddream、Realduende 模型与作者展示

只读检查 `D:/Model/ARTIST——<作者>` 全部 485 个来源文件及压缩包。78 个有效原生 GLB 均为 glTF 2.0，优先沿原几何、法线、UV、PBR 和采样；FBX/OBJ/blend 同款不重复发布。导入共 126 件：`artist_mayvector` 29、`artist_acchihaven` 13、`artist_heyitscdr` 13、`artist_blazowacho` 11、`artist_jacarandaes` 27、`artist_luriddream` 7、`artist_realduende` 26，位于 `public/resources/Model/GLB/` 对应作者目录。41 件通过 Blender 4.3.2 转换：13 件 OBJ、27 件涂鸦完整物品、1 件飞刀；排除 macOS 辅助文件及原格式/压缩包副本。

电视屏幕与机身无损合并，安装位置从原 blend 的屏幕材质面恢复；冰箱箱体、外门及内冷冻门合并，以组件边界组装闭合状态（来源未提供安装变换，平移规则明确记于 componentAssembly）。11 件末日道具按原根节点拆出，涂鸦套件的盖、喷头、色环、提手、桶内颜料与主体组合；作者单独摆放的三个喷头保留配件。仅通过父节点平移去除展示位置或装配组件，顶点/索引/法线/UV/材质/采样不因原生拆分或装配改变。Heyitscdr 旧 MTL 路径按同包对应原图修复；缺图或歧义即报错，本轮没有缺图回退。

112 张实际使用 PNG/JPEG 在 `SharedTextures/artist_<作者>/` 按内容哈希共享，沿既有 core/model URI，模型加图 25,387,195 字节（24.21 MiB）。98 张保持来源文件或原 GLB 内嵌编码，14 张由 Blender 为颜色/透明或 ORM 通道合并生成，不主动降分辨率或有损压缩。飞刀连入作者原法线、金属度、粗糙度和 AO，保留 4K 原图，是主要图片占用；独立 bump 不与法线重复叠加。来源及尺寸见 `seven-authors/image-provenance.json`。

新增七个作者预设 `artist-<作者>-model-test`，每作者一个、每件展示一次（最多 29 件），按实际顶点测量统一最大边 2.8、居中落地，保留场景内部类型分区，已登记 `config/sceneEnvironmentPresets/index.json`。完整依赖/来源及导入说明位于 `codex-tools/model-assets/seven-authors/`；`prepare.mjs` 校验物件组合覆盖，`convert.py` 转换，`nativeModels.mjs` 逐字段/缓冲反向验证合并和原点调整；`importSevenAuthorAssets.mjs --verify` 从原生输入重建并校验来源/发布，可用转换中间结果重新外提逐字节比较。`buildSevenAuthorShowcases.mjs --check` 验证预设及整个项目目录；`verifySevenAuthorAssets.mjs` / `--overview` 实际加载逐件和完整场景，`checkPublication.mjs` 记录正式发布检查。本轮没有修改核心加载器。

126 件共 40,698 个三角形、185 个渲染网格，逐件居中/落地、几何/法线/UV/贴图、飞刀 PBR 及七个场景材质隔离验证通过，112 张图各请求/上传一次。默认完整构建、七个正式 file:// Lab/材质 Inspector、其他四消费者启动及 245 个 public/dist 文件、七份预设与索引哈希检查通过；记录在 `seven-authors/validation.json`、`overview-validation.json`、`production-validation.json`，截图/日志在 `.asset-migration/seven-authors/`。已释放本轮转换/验证临时副本和缓存 82,507,943 字节，清理后来源/发布/预设再验证通过；小型装配前备份和源审计仍留在 public/dist 外。

## 2026-10-04：五作者展示预设按作者合并

按用户反馈，最近一批五作者的 19 个细分/精选展示合并为 5 个完整作者展示：`artist-shayno-model-test` 7 件、`artist-izkeas-model-test` 4 件、`artist-alstrainfinite-model-test` 116 件、`artist-duendeds-model-test` 19 件、`artist-tiltamoose-model-test` 29 件。175 个 GLB 全部覆盖、每件仅展示一次，原作者主键保持不变；14 个细分预设从 config 文件和目录索引删除。类别作为场景内部层级保留；Alstrainfinite 十类使用两列分区排布，其他作者保持内部主题分区。其他作者的既有展示及先前明确合并的 Valsekamerplant 大型主题不变。

`codex-tools/buildFiveAuthorShowcases.mjs` 直接生成完整作者展示，首次合并在 `.asset-migration/author-preset-merge/before/` 保存旧预设、索引和报告；`--check` 校验全部覆盖及无旧键/文件残留。`five-authors/showcases.json`、README、展示验证及发布检查同步为 5 场景，避免再次生成 19 份细分预设。模型、贴图、八件缺图替代材质与来源未改动；下方 19 预设记录属于合并前历史。

五个作者完整场景的贴图、尺寸/落地、实例材质隔离验证通过，58 张图片仍各请求/上传一次。默认完整构建、五个正式 file:// Lab/材质 Inspector 和四个其他消费者启动通过；238 个 public 资源文件与合并前哈希相同，public/dist 资源、五份预设及索引一致，14 个旧预设在 config/dist 均无残留。最新记录在 `five-authors/overview-validation.json` 与 `production-validation.json`，本轮日志在 `.asset-migration/author-preset-merge/`；验证缓存已释放。

## 2026-10-04：八件缺图模型复用作者共享材质

按用户要求补充替代材质：`artist_izkeas/Weapons/DaggerPSX.glb` 复用同作者 Longsword 的四张刀刃/握柄/护手/柄头共享图，通过 KHR_texture_transform 取绘制区域，原 UV 缓冲不变；`artist_alstrainfinite/CabinetsDoors/Door1–6.glb` 复用同作者已有 8×8 调色板，按门板/把手/玻璃重映射 TEXCOORD_0；`artist_shayno/Electronics/Boombox.glb` 的 Material.078 复用同机身已有镜面图。缺失原图仍在 missingImages 中，textureRepair 明确记录替代，不声明原图恢复。所有顶点位置、索引、法线、节点变换保持不变，其余 167 件模型与 58 张图片哈希不变；无新增图片，GLB 合计增加 2,456 字节，五作者模型加图当前 33,108,159 字节。下方导入节为替代前记录。

`codex-tools/repairFiveAuthorMissingTextures.mjs` / `--verify` 从 public/dist 外小型备份重做并逐字节验证；`five-authors/missingTextureRepair.mjs` 声明替代规则；`repairDocumentation.mjs` 更新受影响作者说明及原始来源/图片复用关系。首次导入器自动执行替代，可用转换结果的校验先外提再应用替代；原始 D:/Model 来源保持只读。仅橱柜与门预设调整六扇门展示朝向，19 预设仍覆盖 175 件，每次最多 20 件。

全部 175 件实际 Babylon 加载和 19 场景验证通过，177,253 个三角形、492 个渲染网格不变，58 张图片各请求/上传一次；匕首四部位颜色图、六扇门颜色图、录音机三个部位镜面图均就绪。截图位于 `.asset-migration/five-authors/`；本轮日志/小型备份位于 `.asset-migration/missing-texture-repair/`，依赖及证明见 `five-authors/missing-texture-repair.json`。

默认完整构建通过；三个受影响预设（Shayno、Izkeas、橱柜与门）正式 file:// Lab/材质 Inspector 及其他四消费者启动再次通过。238 个 public/dist 文件、19 份预设及索引一致；正式发布报告更新至 `five-authors/production-validation.json`，未变更预设沿已有验证。验证缓存已释放，八件小型替代前备份留在 public/dist 外用于复验；核心加载器不变。

## 2026-10-04：Shayno、Izkeas、Alstrainfinite、Duendeds、Tiltamoose 模型与主题预设

审计 `D:/Model/ARTIST——<作者>` 的全部 258 个文件与压缩包，来源保持只读。本轮发布 175 个 glTF 2.0 GLB：`artist_shayno` 7、`artist_izkeas` 4、`artist_alstrainfinite` 116、`artist_duendeds` 19、`artist_tiltamoose` 29，位于 `public/resources/Model/GLB/` 的相应作者目录。Shayno 原有四个 GLB 虽为 glTF 2.0，但旧材质/图片导出不全，从 blend 与同包 RAR 恢复；其他作者的 FBX/blend 经 Blender 4.3.2 转换。相同内容 FBX 按哈希去重，保留新版/旧版不同款式，电脑拆为四设备、酒店走廊拆为 18 模块；车辆轮组、柜门抽屉、武器部件和蜡烛火焰保持完整。

58 张 PNG/JPEG 按作者共享在 `SharedTextures/artist_<作者>/`，使用既有 core/model URI；43 张与来源编码逐字节相同，15 张由 Blender 为标准 PBR 连接生成。旧 Diffuse/Glossy 混合近似转换为 PBR，酒店 RGB 法线通过 Normal Map 正确连接；保留作者比例、法线、UV，不主动降图片分辨率，外提阶段逐字段/缓冲反向验证无损。模型加图片合计 33,105,703 字节（31.57 MiB），其中 Izkeas 图片 17,354,741 字节是主要占用。来源确实缺少图片的 8 件（录音机一张镜面图、匕首四张图、Door1–6 的 TextureLowPoly）保留作者材质常量并记录 missingImages，没有猜测替代图片。

新增 19 个预设，每次最多 20 件，整库覆盖 175 个模型。Shayno 总览 7、Izkeas 总览 4；Alstrainfinite 精选 20 及车辆 15、旧家电 12、电子设备 14、武器农具 12、橱柜与门 13、旧橱柜 7、宝箱与配件 9、舟船渔具 16、家电 13、南瓜 5；Duendeds 总览 19、仙人掌 13、蜡烛 6；Tiltamoose 精选 8、走廊 18、箱柜与集装箱 11。完整键见 `codex-tools/model-assets/five-authors/showcases.json`，已登记 sceneEnvironmentPresets/index.json。实际顶点测量生成尺寸/居中/落地，武器转向宽面展示，资源姿态不变。

`prepare.mjs` 在 public/dist 外读取 RAR 原图；`convert.py` 修复来源路径并转换；`importFiveAuthorAssets.mjs --verify` 校验来源、发布及可用转换结果的无损外提；`buildFiveAuthorShowcases.mjs --check` 验证预设与整库；`verifyFiveAuthorAssets.mjs` / `--overview` 实际加载每件和 19 个场景。175 件共 177,253 个三角形、492 个渲染网格，几何/法线/UV/贴图、蜡烛发光与 PBR 图、走廊法线及预设尺寸/落地/材质隔离检查通过，58 张图片各请求/上传一次。来源/转换/图片依赖与测量在 `codex-tools/model-assets/five-authors/`，正式构建/加载日志和截图在 `.asset-migration/five-authors/`，发布校验由 checkPublication.mjs 记录。本轮未修改核心加载器。

默认完整构建、19 个正式 file:// Lab/材质 Inspector、四个其他模型消费者启动，以及 238 个新 public/dist 文件、19 份预设与索引哈希检查通过，结果在 `five-authors/production-validation.json`。已清理 143,236,016 字节本轮转换/解包/浏览器缓存；清理后来源、发布和预设再校验通过，原始来源未改动。

## 2026-10-04：Cursedlake 集市拆分与分主题展示

按用户要求，`artist_cursedlake/Market/Market.glb` 替换为 `Market/Parts/` 下 75 个独立可复用 GLB，90 个来源根网格各保留一次。棚架/布顶/隔帘、肉铺柜台/箱墩/树墩/桌布、杂货桌/横撑、草药/绳索及两件悬挂肉食/挂钩保留为完整物件；箱桶、粮袋、食物、武器、书籍、陶罐、瓶子等分开使用。每件以底部中心父节点平移，保留来源比例、节点局部变换、顶点/索引/法线/UV/采样。仅 HangingHerbs 与 LooseHerb 的 Plant 材质补设 `alphaMode=MASK` / `alphaCutoff=0.5`，修复原透明草药图片显示黑底；其他材质字段与图片不变。原 Market 401,664 字节，75 件合计 474,496 字节；共享纹理没有重复内嵌，其他 119 个 GLB 与全部 89 张图片哈希未变。

新增 `artist-cursedlake-market-model-test` 轻量精选 15 件，以及 `artist-cursedlake-market-structures-model-test`（结构与容器 22）、`artist-cursedlake-market-food-model-test`（食物与草药 25）、`artist-cursedlake-market-goods-model-test`（武器与杂货 28），三主题覆盖全部 75 件。Cursedlake 主预设更新为 38 件。三作者当前 194 个 GLB、89 张图片，共 22,262,408 字节；十预设覆盖整库，每次最多 44 件。

`cursedlakeParts.mjs` 声明完整物件与主题，导入器自动拆分，已有项目支持增量补拆；`splitCursedlakeScenes.mjs --verify` 重做四场景 158 件并逐字节验证，对两件草药透明字段单独记录和反向验证。旧组合 GLB 从 public/dist 和展示引用移除，备份及旧清单在 `.asset-migration/market-split/`，D:/Model 来源未修改。194 件实际 Babylon 加载仍为 54,278 个三角形、296 个渲染网格，十预设的尺寸/落地/材质隔离/贴图透明检查通过，共享图片仅请求和上传各 89 次。默认完整构建、五个变更预设的正式 file:// Lab/材质 Inspector、其他四个消费者启动及 286 个 public/dist 文件与十预设哈希检查通过，记录在本轮 production-validation.json。清理验证缓存后再次核对发布；既有核心回归结果保留，本轮未修改核心加载器。

## 2026-10-04：Duhgless 消防栓两图缩至 512×512

按用户明确要求，`artist_duhgless/Props/Hydrant.glb` 的颜色 `Hydrant_low` 和法线 `Hydrant_norm` 从 4096×4096 缩至 512×512，仍以 PNG 按作者共享。颜色图 Lanczos 重采样保留 alpha（383,767 字节），法线图在线性编码域平均后重新归一化（296,298 字节）；合计 680,065 字节（664.13 KiB），比原 26,517,229 字节减少 25,837,164 字节（97.44%）。这是按要求降低分辨率的有损调整。GLB 仅替换两张图片 URI，缓冲字节及其他 JSON 逐字段验证一致，原 820 个三角形、UV、法线、节点、材质、采样与 normal scale 0.5 保留。

新图按内容哈希保存于 `SharedTextures/artist_duhgless/`，旧两张 4K 图从 public/dist 移除，D:/Model 原始作者目录及全部来源哈希未修改；未额外复制原大图。Duhgless 仍为 11 个 GLB、23 张共享图，图合计 7,263,724 字节，模型加图 8,225,120 字节。三作者仍为 120 个 GLB、89 张图，合计 22,189,576 字节（21.16 MiB）。其余 119 个模型和 87 张图片哈希不变；下方原生导入/拆分节中的 4K 和 45.80 MiB 数值为优化前记录。

`optimizeHydrantTextures.mjs` 复用 `three-authors/hydrant512.py`，清单记录原图哈希和派生规则；`--verify` 从只读原图重做重采样逐字节比对。三作者首次导入器自动执行优化，既有校验器区分原始图片与派生图片，避免重建时恢复大图。同步作者说明、测量哈希与发布记录，展示预设无需修改。小型 GLB/清单备份、截图与日志在 `.asset-migration/hydrant-512/`，优化与实际加载记录在 `codex-tools/model-assets/three-authors/hydrant-512.json` 与 `codex-tools/model-assets/hydrant-512/`。

`verifyHydrant512.mjs` 实测 GPU 两张 512 图、原边界/法线/UV、法线强度、实例材质隔离及图片共享通过；全部作者来源/资源校验与六预设只读检查通过。默认完整构建、Duhgless 正式 file:// 展示及材质 Inspector、四个其他模型消费者启动、212 个三作者 public/dist 文件与六预设哈希检查通过。本轮仅修改资源及导入/验证记录，没有调整核心加载器。

## 2026-10-04：Tinsonator 原生模型与五分区展示

此前没有 Tinsonator 作者资源目录或预设引用。本轮审计 `D:/Model/ARTIST——tinsonator` 全部 70 个文件及压缩包，17 个原生 GLB 均为完整 glTF 2.0，保留几何、法线、UV、节点变换、PBR 与原采样，无需 Blender 重导出。发布在 `public/resources/Model/GLB/artist_tinsonator/`：公共设施 3、环卫 3、交通 3、生活道具 5、桶 3。油桶二原文件将两个完整桶叠在同一位置；根节点 0 与油桶一提取结果逐字节相等，仅发布根节点 1 独有款，保留灰烬，避免重复/重叠。其他完整物件保持组合，来源未修改。

22 张原编码图片（20 PNG、2 JPEG）无损共享在 `SharedTextures/artist_tinsonator/`，GLB 沿既有作者共享 URI。部分内嵌图与外部同名图不同，沿原 GLB 图片及实际材质区域，不凭 Texture1/2 文件名添加换色。模型 220,720 字节、图 2,068,722 字节，共 2,289,442 字节（2.18 MiB），比原 17 个内嵌 GLB 少 482,310 字节（17.4%，包括已证明重复的桶）；不缩图或有损压缩，不发布重复 FBX/OBJ、ZIP、快捷方式和未使用图片。

预设 `artist-tinsonator-model-test` 展示全部 17 件，五分区、独立展台，实际加载顶点测量最大边 2.8、居中落地，并调整电话、长椅和路牌正面展示朝向。登记 `config/sceneEnvironmentPresets/index.json`。`importTinsonatorAssets.mjs --verify` 从来源重建逐字节比对；`buildTinsonatorShowcase.mjs --check` 校验预设与整库；`verifyTinsonatorAssets.mjs` / `--overview` 实际检查逐件模型与完整展示。审计、来源/共享依赖、测量、布局及发布验证保存在 `codex-tools/model-assets/tinsonator/`，截图和构建/加载日志在 `.asset-migration/tinsonator/`。

17 件共 2,888 个三角形、29 个渲染网格，五区尺寸/居中/落地、Alpha 标记与 26 个实例材质隔离通过，22 张图片各读取/上传一次。默认完整构建、正式 file:// 展示与材质 Inspector、四个其他模型消费者启动，以及 40 个新 public/dist 文件、预设/索引哈希检查通过。清理本次验证缓存后再次核对来源与发布；本轮没有修改核心加载模块。

## 2026-10-04：Cursedlake 三组合场景拆分与主题预设

按用户要求，`Shelter/PostapocalipticShelter.glb`、`Playground/Playground.glb`、`Kiosk/FoodKiosk.glb` 已替换为三个类别 `Parts/` 下的 83 个可复用 GLB：Shelter 29、Playground 11、Kiosk 43。108 个来源网格各保留一次，卡车轮组、拖车地板、棚顶支柱、灯具光片、轮胎桌、滑梯梯子、跷跷板底座、秋千支架/双座椅、餐亭框架、全息终端和容器/内容物按完整物件组合。以底部中心父节点平移消除原场景摆放位置，原比例、局部变换、顶点/索引/法线/UV、材质与采样不变。三个旧 GLB 已从 public/dist 和展示引用移除，备份及旧清单在 `.asset-migration/cursedlake-split/`，D:/Model 来源未修改。

Cursedlake 当前 108 个 GLB，共 1,808,900 字节，64 张共享图共 12,043,025 字节；三作者当前 120 个 GLB 与原 89 张图共 48,026,740 字节（45.80 MiB）。拆分仅增加 67,712 字节元数据，其他 37 个 GLB 和全部共享图哈希不变，未重复内嵌或裁切图片。总览 `artist-cursedlake-model-test` 改为 36 件代表/配色，三主题 `artist-cursedlake-shelter-model-test`、`artist-cursedlake-playground-model-test`、`artist-cursedlake-kiosk-model-test` 分别展示 29、11、44 件（餐亭含原机器人）。六个作者/主题预设覆盖全部 120 个模型，每次最多 44 件。

`codex-tools/model-assets/three-authors/cursedlakeParts.mjs` 声明完整物件关系并调用既有逐字段/缓冲反向校验拆分器；`splitCursedlakeScenes.mjs --verify` 从原始源 GLB 重做全部拆分逐字节比对。首次导入器自动执行拆分，防止复现时恢复旧组合资源；清单、布局生成、逐件/主题与发布校验同步升级。120 件仍为 54,278 个三角形、296 个渲染网格；六预设的尺寸/落地、材质隔离、贴图和原机器人 Idle 验证通过，共享图片仅请求/上传各 89 次。默认完整构建、四个 Cursedlake 正式 file:// 预设/材质 Inspector、其他模型消费者及 public/dist 哈希检查通过。

本轮修复 `core/model/prefab/modelPrefabCache.ts` 加载隐藏源动画自动启动：glTF 设置 `GLTFLoaderAnimationStartMode.NONE`，保证缓存作者初始姿势，实例显式自动播放与 playAnimation 保留。新增共享纹理浏览器回归检查隐藏动画不播放、渲染后再次实例化姿势一致、显式动作和换图动作不变，在 HTTP/file:// 通过；像素差 0，17 项材质测试通过。截图与日志仍在 `.asset-migration/three-authors/`，验证缓存清理后再次核对来源与发布。

## 2026-10-04：Xeniithh、Duhgless、Cursedlake 模型与作者展示

本节记录首次导入；Cursedlake 当前资源及预设数量由上方拆分记录取代。

三个作者来源共 214 个文件及压缩包哈希记录，原始目录保持未修改。发布 `public/resources/Model/GLB/artist_xeniithh/` 一个 PSX 树、`artist_duhgless/` 十一件车辆/家具/生活道具、`artist_cursedlake/` 二十八件瓢虫/鱼/集市/蘑菇/游乐场/避难所/餐亭/铲子，合计 40 个 glTF 2.0 GLB。38 件原生 GLB 直接保留，只有树 OBJ 和铲子 FBX 经 Blender 4.3.2 转换。树保留十网格，按包内树皮/树叶图片修复原 MTL 的作者机器路径，不制造缺失法线/镜面图；原树叶 alpha 沿默认深度裁切。铲子保持 FBX 原血迹图和线性 mipmap。原生 GLB 的几何、法线、UV、PBR、节点、采样和动画逐字段/二进制验证不变；镜面颜色因子允许大于 1，沿作者原值。

图片按作者同名目录共享在 `SharedTextures/artist_<作者>/`，分别 2、23、64 张原编码 PNG，全部保留分辨率与原编码，不缩图或有损压缩。模型与图合计 47,959,028 字节（45.74 MiB），比原内嵌模型（含两件转换结果）减少 19,010,828 字节（18.13 MiB），同时保留瓢虫黄色和铲子无血迹两件可选配色。Duhgless 消防栓两张 4096×4096 图共 26,517,229 字节，为主要存储占用；部分其内嵌图与外部同名 PNG 不同，沿原 GLB 图。备用发光图片在 Cursedlake 源 GLB/FBX 没有连接，不凭文件名添加着色。厨师机器人保留 Idle 与骨骼节点，来源 skin 未绑定网格，实际为节点驱动刚体部件，已验证启动/定位动作帧。

作者独立预设 `artist-xeniithh-model-test` 展示 1 件，`artist-duhgless-model-test` 展示 11 件、三分区，`artist-cursedlake-model-test` 展示 30 件实例、八分区，包含两个复用模型的配色。完整组装场景与作者独立物件沿来源结构保留，没有拆散自行车、车辆、机器人或建筑部件。三份预设登记目录，实际加载顶点测量最大边 2.8、居中落地，薄平面提升 0.02。

`codex-tools/model-assets/three-authors/` 保存来源/转换/原生 GLB 审计与实际测量，`convert.py` 审计四个 FBX 并仅转换两件；`importThreeAuthorAssets.mjs --verify` 校验来源与发布哈希，重新外提 38 个原生 GLB 证明无损；`buildThreeAuthorShowcases.mjs --check` 校验三个预设与整库；`verifyThreeAuthorAssets.mjs` / `--overview` 实际加载全部模型、动画、配色与场景，`checkPublication.mjs` 验证正式 Lab 日志及发布哈希。暂存截图/日志在 `.asset-migration/three-authors/`，验证后清理 embedded 和 electron-test。

本轮 40 件共 54,278 个三角形、296 个渲染网格，三个预设 42 件实例尺寸/落地、贴图、透明、材质隔离检查通过，全作者顺序加载 89 张图片各请求/上传一次。默认完整构建、三个正式 file:// Lab/材质 Inspector、其他四个模型消费者启动、132 个新 public/dist 文件和三份预设哈希检查通过，清理后再次核对来源和发布。

## 2026-10-04：Philip Erd 八类模型与分主题展示

`D:/Model/ARTIST——philip-erd` 的 Castle/Windows 原生 GLB 虽是 glTF 2.0，却分别缺少材质/图片和原颜色，因此从同包 blend 重建；六个 blend 和 134 个 OBJ 经 Blender 4.3.2 转为 `public/resources/Model/GLB/artist_philip-erd/` 的 358 个 GLB。货物 29、城堡 15、万圣节 39、海盗 52、蒸汽朋克 63、窗户 26、模块建筑 114、石头 20，包含 67 个作者 LOD。十件海盗模型应用原 MIRROR 修改器；按完整评估网格移除作者展示位移，保留比例、形状、法线与 UV。参考人物、展示地面/背板、重复格式和重复组装场景不发布，来源没有动画或骨架。

旧 Diffuse/Glossy/Emission 节点映射为标准 PBR，恢复原色、图片、UV 重复变换和发光强度；海盗旧透明混合近似为图集 alpha BLEND，沿项目默认深度安全裁切策略。此为旧着色节点的近似迁移。45 张原编码 PNG 无损共享在 `SharedTextures/artist_philip-erd/`，保留尺寸、采样和 8/16 位编码；模型 11,490,804 字节 + 图片 23,433,701 字节，合计 34,924,505 字节（33.31 MiB）。六份来源 CC0 许可保存在作者目录的 Licenses；279 个来源文件及压缩包哈希记录，原始来源未修改。

`artist-philip-erd-model-test` 为八类 32 件代表的轻量总览，另有 cargo、castle、halloween、pirate、steampunk、windows、modular-buildings、stones 八个主题预设覆盖全部模型，单次最多 114 件。九份预设已登记至目录；普通/LOD 成对展示，基于实际加载顶点测量统一最大边 2.8、居中落地，薄平面提升 0.02。`codex-tools/model-assets/philip-erd/` 保存审计、来源/转换、逐件、主题和发布验证记录；`importPhilipErdAssets.mjs --verify` 检查来源/发布哈希与原图字节，`buildPhilipErdShowcase.mjs --check` 校验预设与整库，`verifyPhilipErdAssets.mjs` / `--overview` 验证实际模型与九个场景。暂存截图/日志在 `.asset-migration/philip-erd/`，验证后清理内嵌转换副本和测试缓存。

本轮修复 `core/model/material/sharedTextureLoader.ts` 的透明加载时序：共享图片异步分配晚于 Babylon 原 Alpha 设置，现等材质图片分配完成后重做原 glTF Alpha 设置，恢复 MASK/BLEND 的图片透明标记；默认裁切策略不变。新增原始 MASK/BLEND 与默认裁切回归检查，验证相同 GPU 图片、实例隔离，在 HTTP 与正式 file:// 均通过，嵌入/共享图片渲染像素差为 0。17 项材质测试、默认完整构建和正式 file:// Lab/材质 Inspector、四个其他模型消费者启动通过。

358 件实际加载共 157,324 个三角形、692 个渲染网格；总览及八主题的尺寸/落地、材质隔离、贴图、透明和发光检查通过。全主题顺序加载共享图只请求 45 次，原采样差异保留为 46 个 GPU 图片变体。public/dist 新资源和九份预设逐文件哈希一致，清理后再次检查来源与发布资源。

## 2026-10-04：McSteeg 城堡、家具与生活道具

`D:/Model/ARTIST——mcsteeg` 的七包原生 GLB 已是 glTF 2.0，保留原几何/法线/UV/PBR 与采样，按完整场景根子树无损拆成 166 件；哥特家具的 FBX 经 Blender 4.3.2 转为十件，合计 176 个 GLB 位于 `public/resources/Model/GLB/artist_mcsteeg/`。包括城堡 26、家具 10、农具 13、剑 6、箱桶 11、垃圾废墟 91、蔬菜 18、货车 1。箱盖跟随箱体、破碎路障保留所有碎片；货车完整保留一个动画，哥特宝箱保留蒙皮骨架。源 FBX 无动作，未绑定的空屏风骨架不发布；ZIP/RAR、重复源格式、PSD、宣传图和 Mac 元数据留在来源。

家具 FBX 没有贴图连接，按作者同包 Unity 材质 GUID 恢复九张原 PNG，沿颜色系数、最近点采样、背面剔除和烛台第二材质 MASK/0.5 阈值。九件刚体导出高度沿 -Z，添加 +90° X 根节点旋转使其 +Y 朝上，顶点/UV/法线不变；蒙皮宝箱原本 +Y 朝上。全作者 41 张原编码 PNG 按哈希共享，位于 `SharedTextures/artist_mcsteeg/`，沿既有作者共享 URI 和 core/model 解析；没有降采样或有损压缩。模型 932,088 字节 + 图片 5,973,586 字节，合计 6,905,674 字节（6.59 MiB）。箱桶许可及家具署名保存在作者目录的 Licenses。

预设 `artist-mcsteeg-model-test` 登记至目录，176 件分八主题排列，基于实际项目加载器包围盒最大边 2.8、居中落地，极薄平面提升 0.02 避免重面。`codex-tools/model-assets/mcsteeg/` 保存 123 个来源文件哈希、GLB/FBX 审计、材质映射、转换与测量记录；`convert.py` 仅转换家具，`splitRoots.mjs` 逐字段/缓冲反向验证拆分，`importMcsteegAssets.mjs` 导入及 `--verify` 校验，`buildMcsteegShowcase.mjs` 生成与 `--check` 整库校验，`verifyMcsteegAssets.mjs` / `--overview` 验证单件和总览。转换与截图在 `.asset-migration/mcsteeg/`，完成后清理内嵌副本和浏览器缓存，原始来源未修改。

本轮验证：176 件共 12,376 个三角形，货车动画和宝箱骨架可加载，八分区尺寸/落地正确，179 个独立材质，41 张图各请求/上传一次。总览与八类近景、默认完整构建、正式 file:// Lab/材质 Inspector、四个其他模型消费者启动与 public/dist 资源哈希检查通过；清理后来源与发布哈希再次检查。

## 2026-10-04：Ciprient PSX 车辆、武器与轮椅

`D:/Model/ARTIST——ciprient` 为 Blender/FBX/OBJ，已由 Blender 4.3.2 转为 `public/resources/Model/GLB/artist_ciprient/` 的九个 glTF 2.0 GLB：救护车、军用车、皮卡、红色汽车、刀、金属管、铲子、木棒与轮椅。车辆和轮椅使用五个可读取的源 blend，四武器使用 FBX；其他格式、blend1 与 ZIP 不重复导入，41 个来源文件哈希记录，原始来源未修改。车辆轮组和救护车灯具保留，轮椅保留座椅、管架、踏板与大小轮组六个网格，金属管保留双材质，来源和导出均无动画。

九张原编码 PNG 位于 `SharedTextures/artist_ciprient/`，默认图无损外提，图片与来源逐字节一致，沿既有作者共享 URI 和 core/model 解析。车辆/轮椅沿最近点 mipmap、武器沿 FBX 线性 mipmap，保留原 PBR 参数；八图 256×256、皮卡 246×246，没有缩图或有损压缩。GLB 248,808 字节 + 图片 173,694 字节，合计 422,502 字节（412.60 KiB）。源目录及四个 ZIP 没有许可说明。展示预设 `artist-ciprient-model-test` 登记至目录，九件按车辆/武器/轮椅三个区排列，基于实际加载器包围盒统一最大边 2.8、居中落地，救护车和军用车调整展示朝向。

`codex-tools/model-assets/ciprient/` 保存来源、修复/转换与测量记录；`convert.py` 审计并转换，读取后退出源文件保存的编辑模式再导出；`importCiprientAssets.mjs` 首次导入与 `--verify` 校验，`buildCiprientShowcase.mjs` 生成及 `--check` 校验整库，`verifyCiprientAssets.mjs` / `--overview` 检查几何、UV、法线、材质、贴图与场景。临时输出在 `.asset-migration/ciprient/`，验证后释放内嵌转换副本和测试缓存。

本轮验证通过：九件共 3,388 个三角形、32 个渲染网格，三分区尺寸与落地正确，11 个独立材质，九张图片各请求/上传一次。总览与三个近景、默认完整构建、正式 file:// Lab/材质 Inspector、四个其他模型消费者启动及 public/dist 资源哈希检查通过；41 个来源文件哈希未变，临时转换副本与测试缓存已清理。

## 2026-10-04：Bricchi Games 复古道具与车辆

`D:/Model/ARTIST——bricchi-games` 原包为 Blender/FBX，无原生 GLB。七包经 Blender 4.3.2 转为 `public/resources/Model/GLB/artist_bricchi-games/` 的 11 个 glTF 2.0 GLB：五种棒球棍，以及汽车、斧头、电脑、冰箱、水上摩托、奶昔机。六个源 blend 无法读取，采用同包 FBX；汽车使用原 blend 并修复贴图路径，保留全部十二个网格、透明/透射车窗和发光材质，冰箱保留主体与双门。全部来源和压缩包哈希记录在开发清单，原始来源未修改。

棒球棍成对网格的顶点、拓扑和 UV 完全相同，复用五个 GLB 展示双配色；汽车四配色、冰箱双配色、奶昔机三配色，`artist-bricchi-games-model-test` 按七物品区展示 22 件，通过 glTF 材质索引覆盖底色，汽车同时覆盖车身和车窗而保留发光图。按实际项目加载器测量的包围盒统一最大边 2.8、居中落地；电脑和冰箱面朝展示方向。保留九个活动动画组，五个为棒球棍旋转，四个为 FBX 恒定变换；只保留与导出物品关联的活动 action，避免重复的 FBX take。

15 张原编码 PNG 位于 `SharedTextures/artist_bricchi-games/`，默认图片无损外提，沿作者共享 URI 和 core/model 解析；网格/材质/动画二进制在外提阶段保持。模型 560,740 字节 + 图片 5,817,235 字节，合计 6,377,975 字节（6.08 MiB）。原目录与压缩包未发现许可文档。来源/转换及测量记录见 `codex-tools/model-assets/bricchi-games/`；`convert.py` 审计并转换，`importBricchiGamesAssets.mjs` 导入与 `--verify` 校验，`buildBricchiGamesShowcase.mjs` 生成并用 `--check` 校验整库，`verifyBricchiGamesAssets.mjs` / `--overview` 检查单件、全部变体、动画、车窗/发光和场景材质隔离。临时输出在 `.asset-migration/bricchi-games/`，验证后清理内嵌贴图副本和浏览器缓存。

本轮验证通过：11 个基础模型共 10,880 个三角形、九个动画组；22 件场景尺寸/落地正确，26 个独立材质，15 张图各请求/上传一次。总览和五个近景、默认完整构建、正式 file:// Lab/材质 Inspector、四个其他模型消费者启动及 public/dist 发布哈希检查通过。36 个来源文件/压缩包哈希未变；验证缓存与转换副本已清理。

## 2026-10-04：Gataki 环境模型导入与贴图整理

来源 `D:/Model/ARTIST——gataki` 保持未修改。当前 `public/resources/Model/GLB/artist_gataki/` 发布 79 个 glTF 2.0 GLB，六主题：复古路障 9、巴西环境 13、生存道具 5、垃圾车 1、沙滩道具 25、木筏 26。巴西来源使用同包 FBX 修复作者机器贴图路径；车辆保留七个车身/轮组网格；四份许可在作者目录的 Licenses。

按俯视角游戏范围，洞穴主题已移除，Blender 审计和导入排除 The Cave，原始来源保留。完整 `Island/Island.glb` 及其地形大图也已从 public 和 dist 移除；基础转换不再生成完整海岛，避免复现时恢复。`Island/Parts/` 保留 14 棵椰子树、7 把太阳伞和 4 张垫子。`islandParts.py -- --export` 从源 Blender 文件保留完整树干/叶片、伞杆/伞面并以底部为原点；垫子原本绘制在地面贴图中，现为独立平面。

`codex-tools/optimizeGatakiIslandTextures.mjs` 先扫描整个项目的 GLB 依赖，再将四个垫子使用的区域无损裁切、拼入 512×512 PNG 图集，并重映射四个 GLB 的 UV/图片引用；保留所有其他网格字节和材质字段。纹理未降采样，保留 2 像素采样邻域及 8 像素边缘延展，PNG 解码逐像素一致。2048×2048 地形大图 7,184,621 字节替换为 160,130 字节图集；椰子树/太阳伞原有贴图几乎整图在用，保持原分辨率。除四个垫子外，剩余模型与原有保留图片哈希不变。

当前 79 个 GLB 共 5,577,252 字节，44 张共享图片共 21,223,362 字节，合计 26,800,614 字节（25.56 MiB）。相对拆出道具后的 80 件版本减少 7,120,851 字节（6.79 MiB）。共享图片仍位于 `SharedTextures/artist_gataki/`，沿作者共享 URI 和 core/model 加载。`artist-gataki-model-test` 展示六分区的 79 件模型；最大边 2.8、居中落地，垫子抬高 0.02 避免重面闪烁。

`codex-tools/model-assets/gataki/` 保存来源/依赖清单、组件与原点、UV 测量及 `island-texture-optimization.json` 裁切记录；`importGatakiAssets.mjs` 首次导入 54 件基础模型和 25 件独立道具后自动整理贴图，`--verify` 检查来源与发布哈希，存在临时原始输出时重做 UV 变换比对。`buildGatakiShowcase.mjs --check` 校验预设与整库；`verifyGatakiAssets.mjs` / `--overview` 验证单件与完整场景。当前 79 件共 178,506 个三角形、44 张图各请求/上传一次，布局与近景检查通过。转换输出和截图在 `.asset-migration/gataki/`，验证后释放浏览器缓存和不再使用的完整海岛临时副本。

整理后默认完整构建、正式 file:// Lab/材质 Inspector、四个其他模型消费者启动及 public/dist 发布哈希检查通过。65,494 个保留像素与原图一致，UV 反变换正确；旧完整海岛和地形大图在两个发布目录均不存在，验证缓存和旧转换副本已释放。

## 2026-10-04：DDV23 模型与配色展示

`D:/Model/ARTIST——ddv23` 的油桶、廓尔喀刀、M9 刺刀已是原生 glTF 2.0 GLB，直接无损外提默认图片，保留几何、法线、UV、节点、材质和原采样，不经 Blender 重导出。3 个 GLB 位于 `public/resources/Model/GLB/artist_ddv23/`，全部 11 张原编码 PNG 位于 `SharedTextures/artist_ddv23/`；GLB 沿既有作者共享 URI 适配加载。独立预设 `artist-ddv23-model-test` 已登记至目录，按三个物品分区展示 11 种配色实例，通过 `materialOverrides` 复用 3 个模型，材质独立。模型 31,212 字节、贴图 346,626 字节，来源未修改。

`codex-tools/importDdv23Assets.mjs` 导入并用 `--verify` 比对来源与发布哈希、重新外提证明无损；拒绝覆盖已有目录。`codex-tools/buildDdv23Showcase.mjs` 使用真实项目加载器测得的包围盒生成居中落地布局，`--check` 校验已保存预设与整库。`codex-tools/verifyDdv23Assets.mjs` 验证单模型全部配色，`--overview` 检查完整场景的 11 张贴图、实例材质隔离与尺寸/落地。来源/依赖清单和测量记录在 `codex-tools/model-assets/ddv23/`，临时截图与日志在 `.asset-migration/ddv23/`，不进入发布目录。默认完整构建及正式 file:// Lab 加载、材质 Inspector 验证通过。

## 2026-10-04：共享贴图复核与收尾

模型和共享贴图现在按同一作者目录组织：`GLB/artist_flakdeau19/` 对应 `SharedTextures/artist_flakdeau19/`，Valsekamerplant 对应 `artist_valsekamerplant/`。1464 个 GLB 的 `images.uri` 改为 `__shared_textures__/artist_<author>/<hash>.png|jpg`；加载适配保留作者段并严格拒绝目录穿越、多层目录和编码分隔符。90 张图片仅移动、编码不变，模型二进制不变，来源与依赖清单同步更新。Valsekamerplant 权威清单位于其 SharedTextures 作者目录。目录整理候选及原 JSON 在 `.asset-migration/model-author-layout/`。

Flakdeau19 原 FBX/Blender 资源经 Blender 4.3 转为 225 个 glTF 2.0 GLB，按用户指定存放在 `public/resources/Model/GLB/artist_flakdeau19/`，独立艺术家预设 `artist-flakdeau19-model-test` 展示五个物品分区，不纳入 Valsekamerplant 的 1239 件分类。单张原编码调色板沿既有 SharedTextures 和 core/model 适配共享，最近点且无 mipmap。`codex-tools/model-assets/flakdeau19/` 保存转换脚本、来源清单和浏览器包围盒记录；`importFlakdeau19Assets.mjs` 导入/校验，`buildFlakdeau19Showcase.mjs` 生成并校验整库，`verifyFlakdeau19Assets.mjs` 检查实际加载与场景布局。正式浏览器脚本支持 `MODEL_TEXTURE_PRESET_KEY` / `MODEL_TEXTURE_PRESET_MODELS` 选择验证主题，缺省仍验证合并城市场景。来源及复现见该资源开发目录的 README。

Valsekamerplant 展示从 1239 件总览拆为 7 个主题预设：灌木（262 件）、办公（180 件）、中世纪（193 件）、围栏套件（79 件）、城市道路（104 件）、盆栽（10 件），以及合并城市围墙、交通路障、城市卫生和城市设施的城市场景（411 件）。旧总览及被合并的细分预设从目录和磁盘移除。`codex-tools/buildValsekamerplantShowcase.mjs` 生成居中布局，验证整库后写回并清理已登记的旧分类文件；支持 `--check` 只读验证。分类及键清单见 `docs/valsekamerplant-scene-presets.md`，正式浏览器验证加载合并城市场景，全部资源验证仍覆盖 1239 个 GLB。

Valsekamerplant 的 public 模型目录仅保留 GLB 和资源说明；展示预设生成所需的历史导入/包围盒记录移至 `codex-tools/model-assets/valsekamerplant/`，由 `buildValsekamerplantShowcase.mjs` 读取，不进入发布资源。无引用的旧截图及核查报告已清理，共享图片及权威依赖清单仍位于 `public/resources/Model/SharedTextures/`。

`PreparedModelMaterials` 补充 rollback/finalize；场景批量材质更新在所有提交成功后才释放旧材质，中途失败逆序回滚，浏览器故障注入验证旧材质对象和纹理租约恢复。Animation Workbench 的材质签名仅在成功后写入，以请求版本隔离过期回调，支持取消未完成覆盖并恢复继承。

默认 `npm run build` 已恢复通过：原 dist 中 12 份非构建资料经 SHA-256 校验后完整归档在 `.asset-migration/preexisting-dist-documents-20261004/`，未改 Vite 构建配置。正式验证脚本支持 `MODEL_TEXTURE_PRODUCTION_DIR=dist` 检查默认输出，缺省仍检查独立验证输出。源导入脚本拒绝覆盖已迁移资源；历史导入/验证 JSON 明确标记迁移前记录。1239 个工程模型逐文件与 D:/Model 原始来源重新提取结果一致。结果和限制见 `docs/model-shared-textures-implementation.md`；完整仓库类型检查仍有本轮范围外错误。

## 2026-10-03：模型共享贴图与实例材质事务

`core/model/material/` 统一拥有覆盖声明/校验、Scene 级图片字节与 GPU 纹理缓存、glTF 外部图片适配、独立材质和准备/提交/释放事务。`modelPrefabCache` 按调用启用共享 URI 映射，模板保持不可变；`createModelEntity` 隔离 Material/MultiMaterial 与 Texture 包装，公开 `materialSlots`、`prepareMaterialBindings`、`updateMaterialBindings`。透明策略不再污染模板或其他实例。几何仍共享，动画/骨骼仍沿原实例化流程；提交重绑变形及其阴影/深度适配。主动清缓存退休有存活实例的模板，最后实例释放后再销毁。

普通外部图片沿 glTF 模型目录加载；保留目录的项目 URI `__shared_textures__/<author>/<sha256>.png|jpg` 经公共资源根解析至 `resources/Model/SharedTextures/`，支持 HTTP、构建子目录和 Electron file://。这不是第三方工具自动认识的路径协议。图片请求与 GPU 缓存分别计数，采样/颜色空间决定是否共享内部纹理，UV 等包装状态隔离。特殊 texture 扩展和内嵌图片保留原 Babylon 加载流程，不承诺它们的跨模板 GPU 去重。

`SceneEnvironmentModel.materialOverrides` 使用 glTF 材质索引和五种显式贴图槽，缺省继承、null 移除；`core/scene/updateSceneModelMaterials.ts` 准备多个目标后同步提交。Scene Environment Lab 的逐槽路径/资源候选、高级 UV/采样/透明 JSON 与批量覆盖走既有 DocumentHistory、场景 parser 和单文件 PUT。单模型换图不重建场景；保存仍属开发 API，正式版导出 JSON。Model Scene、Model Display、武器 asset 和 Animation Workbench 的 asset.model.config 同步保留/验证覆盖，其他 createModelEntity 调用方直接继承共享资源能力；没有新增全局材质配置库或其他 Lab 的专用贴图 UI。Python Model Scene/Display 后备校验与只读场景目录检查同步。

Valsekamerplant 1239 个 GLB 已无损外提并真正移除图片二进制：作者目录整理后模型 12,205,952 字节 + 89 张原编码图片 3,770,510 字节，另有依赖清单 591,474 字节。`codex-tools/sharedTextureMigration.mjs --verify` 校验工程文件/图片哈希；备份和候选位于 public/dist 外的 `.asset-migration/`。完整验证和限制见 `docs/model-shared-textures-implementation.md`；`build:model-validation` 使用全仓原构建配置但输出至新的验证目录，`test:model-materials-production` 打开正式 file:// 页面。

## 2026-10-01：Scene Environment 父子节点第二阶段

最终展示约定：Lab 左侧树只使用场景声明的对象与 parentId，不调用 `withReadOnlyDescendants`，不展示任何 GLTF 内部根、网格或变换包装。用户手动挂载的子对象继续显示。共享资产校正值属于模型 Inspector 的“模型资产校正”只读折叠区；不更改资产配置或运行时父子关系。

Scene Environment Lab 接入共享 `ObjectHierarchy` 的拖入、前后排序和根末尾投放。`sceneEnvironmentHierarchy.ts` 根据声明 ID 解析目标，忽略包含只读行的 UI 索引，复用保持世界姿态的改父级逻辑，一次提交结构历史；`sceneEnvironment.hierarchy.ts` 统一排序，新建对象前归一化旧声明顺序，避免按类型数组插入引起无关同级节点跳动。只读节点、循环关系及无法保持姿态的变换在预览和提交边界拦截，拖动验证按声明与投放目标缓存。

`sceneEnvironmentMarkers.ts` 由 Lab adapter 创建并释放编辑器专属标记，独立跟随空节点/Rig/Socket 的世界位置和朝向，按相机保持近似固定屏幕大小；共享 SceneEditor 的 `pickNodes` 将辅助网格拾取映射至声明节点。显隐属于当前页面预览偏好，重建后保留，不写预设；标记不进入 Dungeon 工厂、阴影或变形注册。

视口拾取模型内部网格仍选中模型实例，内部渲染节点不成为编辑器对象。共享 Hierarchy 的拖放回调为可选参数，其他 Lab 保持原有结构操作。验证覆盖跨类型排序、无效投放、历史、JSON 往返、标记真实射线拾取/释放，以及多层导入节点不泄漏到树、手动子节点保留；浏览器验证模型无手动子节点时仅一行、无展开箭头，并验证拖放、属性面板、标记显隐和保存刷新。

## 2026-10-01：Scene Environment 父子节点第一阶段

`core/scene/sceneEnvironment.types.ts` 新增可选 `transformNodes` 和节点 `parentId/order`，几何声明补充局部缩放；`sceneEnvironment.hierarchy.ts` 提供稳定类型前缀索引、父节点候选和无环/唯一 ID 校验。旧预设继续按根层级加载，继承与保存将 transformNodes 作为整体数组覆盖，并在合并后验证引用。`createSceneEnvironment.ts` 在所有模型准备后建立实际层级；地面拆分逻辑变换节点与独立渲染网格，`ParentLocalHemisphericLight` 补足半球光父级方向继承。

`labs/standalone/scene-environment-lab` 右键可创建空节点/Rig/Socket 和子对象，Inspector 父节点选择器或根层级菜单保持声明世界姿态地改父级；结构/局部变换接入现有声明历史与单场景保存，不添加独立存储。`sceneEnvironmentHierarchy.ts` 从声明计算世界矩阵，拒绝循环、零缩放父节点及无法分解的剪切。Rig/Socket 当前仅为用途标签；无拖拽结构操作、骨骼绑定或可拾取挂点标记。共享 SceneEditor Hierarchy 复用既有树组件、显示图标/类型标签并展开新节点，领域规则仍归 Lab。

Dungeon `sceneEnvironmentDisplay.ts` 仅映射声明顶层位置，将子树作为装配保留局部布局；地面覆盖缩放仅作用于渲染网格，不影响子节点。旋转地面按自身局部 X/Z 轴扩展，不自动对齐世界格轴。验证包含 scene-environment/scene-editor/dungeon-overhead-view 测试、scene-environment 类型检查、四编辑器生产构建和临时预设浏览器往返测试；浏览器覆盖空节点→Rig→Socket→几何、父级移动、改父级姿态保持、撤销与重载，真实用户预设不回写。

## 2026-09-30：Dungeon 俯视场景对象坐标协调

`dungeon-overhead-view` 现在取得 Map Loader 提供的场景对象 View Consumer，与 Grid、玩家及 Debug 使用同一 `ResolvedDungeonView`。`core/dungeon-view/sceneEnvironmentDisplay.ts` 将场景几何、模型及有位置的光源映射到 Grid 显示坐标，模型自身 X/Z 尺寸与场景声明坐标保持不变，地面平面的覆盖范围随 Grid 比例调整。Loader 在切图时将当前映射交给新场景并恢复旧场景；关闭俯视、切换第一人称或释放控制时沿用现有显示恢复规则。Shader 高度倾斜仍由 `core/render-deformation/` 独立负责。

## 2026-09-29：Scene Environment 声明 Inspector 与单场景持久化

`labs/standalone/scene-environment-lab/sceneEnvironmentFields.ts` 定义场景、三类几何、模型和三类光源的显式字段，React Inspector 按选区生成可编辑表单，统一校验、草稿应用与 DocumentHistory 撤销/重做，不反射 Babylon 属性。几何/模型/阴影等变更通过隐藏候选实例异步重建，成功后替换旧实例，保留稳定 ID、选区、相机和 Gizmo；失败保留旧预览，过期请求按 AbortSignal 与代次释放。

`core/model/entity/createModelEntity.ts` 在加载/应用资产配置失败时清理临时节点与 prefab 实例；可选 parent 在异步准备前挂载模型根，供场景候选隐藏加载使用。场景工厂同步创建失败也释放已分配的阴影和根节点。

场景事实源现为 `config/sceneEnvironmentPresets/index.json` 与同目录每预设一个 JSON。`core/scene/sceneEnvironment.catalog.ts` 拥有目录校验、组装和继承声明编辑；`sceneEnvironment.loader.ts` 为 Lab / Dungeon 统一读取入口，开发同源 API、构建 eager glob 收录目录。Vite GET 组装库，PUT 接收 `{presetKey,declaration}`，由 `codex-tools/sceneEnvironmentPresetStore.ts` 串行验证整库及阴影引用后仅原子替换当前文件；目录 HMR 被抑制以保护草稿。Python GET 使用 `python/scene_environment_presets.py` 只读组装，完整类型校验继续由 TS 消费者承担。

继承保留 `extendsPresetKey` 与 `lightShadowOverrides`，新增明确的 objects/models/lights 顶层覆盖，编辑只写派生文件。`codex-tools/migrateSceneEnvironmentPresets.ts` 可重跑，比较迁移前后解析结果后移除旧总文件，拒绝覆盖不同内容的现有文件；5 个预设已迁移。对象树与画布右键可添加几何体、光源，并从 `public` 模型清单的压缩目录树中选取 GLB/GLTF 文件；新对象进入声明历史并通过当前预设保存。Inspector 不删除对象或改 ID，阴影高级覆盖使用 JSON；模型路径资源存在性在预览时检测，保存没有跨进程冲突检测。详情与验证命令见 `labs/standalone/scene-environment-lab/README.md`。本节取代 2026-09-26 条目中的场景整库保存和继承物化说明。

## 2026-09-28：组合式 Dungeon 系统装配工作台（第一阶段）

入口仍为 labs/composable/dungeon-agent-lab/main.ts，仅显式选择配置、Agent、传送和视觉变形；其余能力按依赖自动安装。Agent Lab 启动时注入与俯视 Lab 相同的 45° 正交俯视测试草稿，使已安装的视觉变形模块默认生效；该草稿只属于 LabState，不写入地图。Agent Debug 模型挂在共享显示根节点下，订阅俯视服务的有效显示映射；移动姿态继续使用原地图坐标，视角切换与切图时由根节点统一调整和恢复。labs/modules/dungeon/dungeonSystem.manifests.ts 提供统一职责、Core 源码、服务、协议与调度说明，区分游戏系统、Debug、配置界面及兼容入口。Host 的系统装配面板显示系统计数、安装顺序及原因、真实服务访问关系、协议处理/订阅和运行任务；各调试面板自动附带说明，所列 Core 文件按需读取源码。

core/system-runtime/SystemRunner.ts 提供 simulation / presentation / debug 显式阶段和稳定任务顺序，不依赖 Babylon 或 DOM。模拟暂停独立于 Viewport 绘制暂停；现有玩家、Agent、玩家相机与移动 Debug 已从各自 onBeforeRender 回调迁入运行器。新增 ServiceToken 将新增服务的 Key 与类型绑定；带 manifest 的模块必须直接声明其读取服务的所有者。未迁移模块保留旧依赖闭包兼容行为。

core/dungeon-runtime/dungeonRuntimeAssembly.ts 是每 Host 的显式系统安装及 Session 准备器。障碍、通行、移动模块分别安装工厂；Loader 不再无条件创建这些能力，也不再预先注册玩家占位。玩家系统准备时注册玩家 Actor。旧 createDungeonRuntime() 仍为其他调用方提供完整 Runtime；组合装配显式传入 systems，缺失能力的兼容属性访问会报错，不会偷偷创建对象。

core/dungeon-player-movement/dungeonPlayerSystem.ts 和 core/dungeon-agent/dungeonAgentSystem.ts 是不依赖 DOM 的系统实现；模块负责安装、输入适配与调试。两者在地图候选 Runtime 恢复存档及入口后、原子提交前准备，Agent 初始化失败不能伪装为地图加载成功。Loader 面板区分模块安装与 Session 准备/失败/就绪，加载期间暂停游戏推进并取消被后续请求取代的资源加载。

DungeonPlayerStepEvents 携带不可变 from/to、loadId、stepId、可用时的 requestId。必需格步规则同步执行，传送先于 Agent；传送可阻止续步。Lab 的 dungeon.player.step-completed 只记录观察事实，runtime.changed 不再承担 Agent 回合和入口触发的规则职责。

Agent 活动动作使用活动集合；连续 Controller 决策默认 100ms 一次，每次寻路预算默认 2，玩家格步 Controller 仍即时触发。Traversal/Movement Debug 合并同一帧的变化，按 Actor/格子缓存并增量更新标记；折叠摘要不生成 JSON，Actor 下拉框仅在集合变化后刷新。

本阶段保留既有相机、俯视、变形及传送 UI 适配代码，未实现运行中任意系统热插拔、通用 ECS 存储、全局到期任务堆或完整只读 Runtime 接口。系统声明中的说明性文字与 Core 引用仍需随实现维护，实际依赖、服务关系和周期任务由运行记录显示。未运行测试、构建或浏览器；只进行了源码检查和不产物的 TypeScript 静态类型检查，全仓既有类型错误仍需独立处理。


## 2026-09-28：Dungeon 格子、通行与移动 Lab 拆分

`labs/modules/dungeon/dungeon-grid/` 负责格坐标、索引、世界位置查询和格子 Debug；旧 `dungeon-grid-debug` ID 作为无 UI 的兼容依赖，格子 View Service Key 与显示偏好保持原值。`dungeon-traversal/` 展示 Actor 实占位、路径软预约和单步通行结果；`dungeon-movement/` 展示目标格临时预留、交叉点预约、移动请求和共享仲裁器本次运行参数。`dungeon-obstacle/` 只绘制静态阻碍，玩家与 Agent 面板继续管理各自的输入和控制器。俯视显示分别接入三层 Debug View Consumer。


Core 的 `DungeonTraversalWorld` 与 `DungeonMovementResolver` 在离散状态变化时发同步订阅通知，Lab 模块将其转换成带 `loadId` 的类型化 Communication 事件；同一次移动的请求与实占位提交用 `requestId` 关联。逐帧动画仍直接推进 Core，不逐帧广播或扫描全图 Debug。模块 Session 读取 Loader 的原子引用，切图时释放旧 Core 订阅。通信与状态边界见 `labs/kit/README.md`。

## 2026-09-27：可选世界对象俯视顶点变形

实例批次的隐藏源网格必须留在 `scene.meshes`，以接收 Babylon 的光源启用、替换与销毁更新；源网格使用 `isVisible = false` 和 `isPickable = false` 隐藏，而不能从 Scene 移除。InstancedMesh 从源网格共享光照列表，移除源网格会在 staged 地图激活后留下空光照列表（crossroads 重复树变黑）。实例回归页包含先禁用、后启用灯光的图形对比及实际树模型检查。

2026-10-13 渲染优化：`VisualDeformationRegistry` 对静态对象缓存矩阵及显示包围盒，姿态/材质/配置改变时才重算，骨骼/Morph/可更新顶点和粒子适配器保留动态更新。`core/model/prefab/modelInstanceBatch.ts` 为场景重复静态模型创建隐藏源批次，按透明策略与投射/接收阴影标志共享材质；四列逐实例矩阵接入 Standard/PBR 的变形、阴影及深度路径。动画、动态几何和材质覆盖保持独立 Mesh；编辑共享实例的材质时转为独立 Mesh 并重绑变形和阴影投射列表。Dungeon Loader 使用 `staged: true` 隐藏新场景（包含光源），提交时同步禁用旧根并启用新根，再等待通信与释放；候选场景不提前改变背景色。阴影预设及质量参数保持原样。`codex-tools/instanceDeformationVerification.html` 使用真实 WebGL 对比实例与克隆的画面/阴影/深度/绘制次数，并验证 crossroads GLB 的独立材质编辑。

`core/render-deformation/` 新增 Scene 级显示对象注册表与可释放的独占控制句柄，统一拥有自动俯角补偿/手动倾斜公式、分组/标签/类型/对象规则、材质绑定、显示包围盒、仿射拾取和深度适配。当前俯角继续从 `dungeon-overhead-view` 的有效配置订阅，不另存相机角度；地面格距仍由 `core/dungeon-view` 管理，物体变形不修改 Runtime、节点姿态、原始顶点或粒子模拟。

Standard/PBR 使用 MaterialPlugin，Sprite 的普通/条纹/死亡 Recipe 通过末尾 `visualDeformationModule` 与新增 `afterOutput` 插槽接入；每次绘制绑定对象矩阵，允许共享材质下不同强度。模型、场景几何、Atlas 精灵、多层怪物、组合精灵、消散预览和三类粒子创建入口自动注册。多层/组合精灵共用整体脚点；场景声明使用稳定 ID。`createModelEntity` 保留原 `instantiateModelsToScene` 调用（Babylon 9.11 默认独立 Mesh、共享材质/几何），不改变旧 Lab 的实例策略。

阴影使用 ShadowDepthWrapper；DepthRenderer 通过 render-pass 材质覆盖复用同一变形与 alpha，销毁时恢复原覆盖。自动深度发现和粒子模板注入封装 Babylon 9.11 的版本依赖。当前覆盖 WebGL/GLSL；实例批次、全朝向 Billboard、未知材质和 WebGPU 会明确排除，PrePass/G-buffer 未适配时保持原形。详细边界见 `core/render-deformation/README.md`。

可选 `labs/modules/dungeon/dungeon-visual-deformation/` 依赖俯视模块与 Map Loader，提供“物体变形”面板和 `dungeon:visual-deformation` 服务。正式设置为原地图级俯视 Entity 上的 `visual-deformation` Component v1，沿现有地图 V3 保存通道持久化；测试草稿注册为 LabState `dungeon-visual-deformation/settings` v1 `{draft}`。临时对象规则不保存；无组件/草稿时使用默认变形参数，随有效俯视配置自动生效。地图组件的通用禁用状态和旧草稿的 `enabled: false` 仍生效。默认在第一人称及玩家绑定关闭时沿用已配置的俯视角保持变形；地图组件或草稿的 `restoreOutsideOverhead` 可改为离开俯视时恢复原形。Lab 中变形模块只把离开俯视时恢复原形开关挂到“俯视显示”面板，面板的应用按钮会调用变形模块原有草稿通道；强度与规则仍在“物体变形”面板，未加载变形模块时不显示该控件。无有效俯视配置或模块卸载始终释放变形控制并恢复原形，输入与 Viewport 沿用现有所有权。

共享材质双方柱、骨骼模型和 2D Shader 示例只由 `labs/composable/dungeon-overhead-view-lab/verification.html` 独立渲染验证页创建；俯视 Lab 入口保留变形模块与批量面板，但不创建示例，也不启用针对示例的变形草稿。地图组件配置与手动应用的草稿仍可控制场景对象变形。新增 `test:deformation`、`typecheck:deformation`、`test:deformation-webgl`；WebGL 验证覆盖真实着色、共享材质隔离、恢复、阴影/深度、CPU/GPU 粒子与俯视 Lab 启动。继续使用 `build:camera-labs` 构建入口；没有新开另一套场景或相机系统。

## 2026-09-27：可选 Dungeon 俯视显示协调与测试 Lab

`core/dungeon-view/` 拥有俯视配置校验、地图组件解析、格子比例计算、显示坐标映射和可释放的独占控制句柄。新增地图级 `dungeon-overhead-view` Entity / Component（v1），由现有 Entity Definition Catalog 自动发现、地图编辑器编辑并沿既有地图保存路径持久化。`pitchDeg` 是观察方向与水平地面的夹角；自动补偿只支持正交与 yaw 0° / ±180°，按 tileSize 的 X/Z 比及目标屏幕高宽比计算 Z 倍率。正交大小仍为垂直可见半范围。

可选 `labs/modules/dungeon/dungeon-overhead-view/` 是俯视协调者：读取组件或显式测试草稿，通过消费者各自提供的 `*:view` 服务 acquire/apply/release。`player-movement` 只变换玩家标记父节点，`dungeon-grid-debug` 与 `dungeon-obstacle` 只变换 Debug 根（含边界、实占位、虚占位和预约）；`dungeon-transition` 依赖俯视模块，订阅其有效显示映射，对入口 / 出口 Debug 根应用相同的格子显示变换，包括第一人称保留比例、关闭相机绑定和清除配置时的恢复。相机通过现有玩家相机模块及公共 CameraLabController 应用投影、角度和映射后的跟随目标。Runtime 坐标、格子拓扑、碰撞和移动耗时不变；场景美术不参与本轮映射。

没有协调模块，或没有启用的组件且没有测试草稿时，保持原布局。进入第一人称时默认保留格子、障碍与占位 Debug、玩家标记及相机位置的显示映射，俯视相机投影和角度暂停；配置 `restoreDisplayInFirstPerson` 可改为切换时恢复原比例。关闭玩家绑定、清除配置、切换到无配置地图或卸载时释放显示映射并恢复接管前的玩家模式及独立相机参数。角度由声明驱动，不从相机交互反向推算。Viewport 与键盘所有权沿原输入路径；没有新增相机、resize 或输入监听。

协调设置以 `dungeon-overhead-view/settings` v1 注册到 LabState，保存 `{enabled,draft}`；草稿通过 Snapshot 显式导入/导出，不写入地图。正式配置由地图级组件保存。新增 `/labs/composable/dungeon-overhead-view-lab/index.html`，已接首页、Vite 和 `build:camera-labs`，默认独立 45° 正交草稿并打开两个 Debug 层。它加载既有地图，不改写地图配置。

验证：`test:dungeon-overhead-view` 覆盖实际四模块、组件发现、比例投影、画布比例、活动移动状态、输入暂停、模式/地图切换、快照与释放；配合 `test:camera`、`test:dungeon-player-movement`、`test:lab-keyboard`、`typecheck:camera` 和七个相机/编辑 Lab 构建。完整全仓类型检查仍有既有错误；`test:lab-core-boundary` 原有正则把地图对象的 `document.*` 访问误判为 DOM，未借本轮改动放宽守卫。

## 2026-09-26：Dungeon 玩家俯视相机正交配置

`dungeon-first-person-camera/dungeonFirstPersonCamera.labModule.ts` 仍承载 `dungeon-player-camera` 实现，旧 ID 保持兼容。现有 `first-person / overhead` 两种玩家模式中，仅 overhead 开放透视/正交选择及正交垂直半范围；第一人称持续使用 Runtime 姿态绑定和独立透视 FOV。模块调用公共 `setProjection / setOrthographicSize`，不拥有视锥或 resize 监听；原生滚轮与共享浮动面板的实际投影/范围会读回玩家面板。切图重置跟随目标但保留投影设置。

俯视镜头距离在透视和正交投影下均可调整，默认 240、面板范围 4–300 世界单位，驱动同一个 Orbit Camera 半径；正交可见范围仍由 `orthographicSize` 独立决定。统一俯视配置接管投影时，玩家相机面板仍可调整镜头距离。

`dungeon-player-camera/dungeonPlayerCamera.projection.ts` 校验模块投影设置。设置注册为 LabState 的 `dungeon-player-camera/projection` v1，通过现有 Snapshot 显式保存/恢复；缺省为 perspective，`orthographicSize: null` 表示首次进入正交时由共享控制器匹配构图。旧 Boolean 页面偏好不变，不直接新增 localStorage 或写入地图/游戏配置。第一人称下恢复正交设置只影响下次俯视，不改变当前玩家驾驶视角。

公共 Controller 暴露只读 `inputEnabled`，用于模块自由观察遵循相机输入门；Viewport 暴露 `isBabylonInputPaused`，让 V 键消费者区分覆盖层暂停与用户单独关闭鼠标。卸载注销模块状态、事件/观察者与指针监听，解除玩家绑定并恢复接管前模式与投影。验证纳入 `npm run test:camera` 的玩家模块 DOM + NullEngine 集成测试。

## 2026-09-26：公共相机投影与编辑视角

`core/camera/cameraLabController.ts` 在原四种模式上增加透视/正交、自由透视/正交俯视/正交侧视/等距及自定义预设；正交复用借用的 ArcRotateCamera，第一人称和无人机继续使用各自 UniversalCamera 并独立保留透视 FOV/裁剪面。`orthographicSize` 为世界单位的垂直可见半范围，视锥随 Engine resize 与 viewport 比例更新。`orthographicFrustum.ts` 提供共享计算，battleCamera 仅替换该计算，原尺寸范围、输入和平移保持不变。

`FloatingCameraControlPanel` 按投影显示有效参数，提供预设与角度锁定/限制；Apply 后读回真实 Camera 参数，原生参数恢复保留投影，初始姿态重置恢复调用方初始投影。控制器释放自有相机、观察者及滚轮回调，借用相机销毁时自动清理，兼容旧场景工厂生命周期。

LabKit 新增可选 `createLab({ initialCamera, cameraPresets }) → createLabCameraSystem → createCameraLabController` 配置流，未配置仍沿用旧透视默认。正交滚轮走原生输入入口；键盘按 Router 实际所有权设置，锁定平移接收 Router 转发，Viewport 暂停和浮动面板偏好继续由既有 Host 管理。没有批量改写直接创建相机的 Lab；消费者清单、分阶段接入顺序与 API 约定见 `core/camera/README.md`。

验证入口：`npm run test:camera`、`npm run typecheck:camera`、`npm run build:camera-labs`、`npm run test:lab-keyboard`。

## 2026-09-26：四个 3D Lab 共享场景编辑底层

`core/scene-editor/` 提供借用既有 Babylon Scene 的 `SceneEditor`、稳定身份与通道能力描述、Gizmo/数值输入事务、选择/拾取、相机输入冲突处理、聚焦、撤销回调和销毁解绑。领域数据只由 adapter 提交；共享层不读写配置。React 面板直接复用 `core/ui/editor-kit` 的 ObjectHierarchy、InspectorPanel/InspectorSection，统一样式从 Animation Workbench 提取到 `scene-editor.css`，形成左树、中视口、右 Inspector、底部时间轴/状态区的布局语言。

各 Lab 的适配器位于自身目录：`weaponSceneAdapter.ts` 写双手武器安装、代理体或所选关键帧；`normalizationSceneAdapter.ts` 严格分开资产 normalizationRoot 与临时实例 root；`animationSceneAdapter.ts` 写 AnimationWorkspace 并接原 useWorkspaceHistory（新增 cancel），EDIT 恢复基础姿态后编辑，AUTO/REC 沿用录制语义，播放中禁用变换；`sceneEnvironmentAdapter.ts` 写场景预设草稿，点光/方向光位置通过代理节点编辑。前三者原保存路径不变。

`SceneEnvironmentInstance.nodes` 新增声明 ID 到节点的只读映射，场景创建支持 AbortSignal；模型只注册实例根，辅助节点不自动开放编辑。Scene Environment Lab 保留现有入口、相机控制和 CSM 调试，通过 React 面板挂载共享编辑 UI。重载和 CSM 调试消费当前草稿，使用代次及取消信号释放过期实例。

Vite 新增 `/api/scene-environment-presets` GET/PUT：共享 parser 校验、临时文件原子替换，保存仍为 `config/sceneEnvironmentPresets.json`，并抑制该文件保存导致的 HMR。Python 同名接口保持只读。未修改的继承声明原样保存，修改继承预设时仅将该预设物化为独立声明。构建版导出 JSON。`codex-tools/sceneEnvironmentPresetStore.ts` 提供可测试的保存边界。

验证入口：`npm run test:scene-editor`、`npm run build:scene-editors`。共享 API、各 Lab 生命周期及暂不支持的通道见 `core/scene-editor/README.md` 和四个 Lab 的 README。

## 2026-09-26：出生点统一使用格子空间挂载

出生点 Entity 的 `allowedContainers` 仅允许 tile；`actor-spawn` 只声明出生行为，不再保存 `tileX/tileY`。`resolveDungeonDocumentPlayerSpawn()` 从唯一启用声明所属 Entity 的单一 tile 挂载反查格子位置，再通过场景布局求世界位置。地图加载器、`createDungeonRuntime()` 和 Player Spawn Lab 共用该 binding；编辑器创建、拖动、选中和 Inspector 使用现有格子 Entity 路径。

`dungeonMapDocument.spawnMigration.ts` 在 V1→V2 迁移及旧 V2/V3 文件读取边界，将地图级出生点的旧坐标转换成 tileId 挂载并删除坐标字段。缺失、非法、越界或冲突坐标会产生带地图/Entity ID 的迁移错误；已有 tile 挂载优先并清除冗余旧坐标。旧 V1 出生解析也先迁移再调用同一解析器；V1 投影只在格子容器中输出出生点，反复保存不恢复第二份坐标。正式保存继续使用现有 V3 紧凑存储，运行时仍为 V2。

插入行列通过稳定 tileId 保留出生点归属；删除出生格按通用孤儿挂载规则清理 Entity/Component，不阻止删除，也不会自动选择替代格。零个或多个启用出生声明仍会在玩家初始化时明确失败。

## 2026-09-25：Dungeon Map Canvas Lab 的 Activity / View 分工

`labs/standalone/dungeon-map-canvas-lab/DungeonMapCanvasLab.tsx` 只连接页面 Activity 与 View。`DungeonMapCanvasLabActivity.ts` 拥有编辑状态、初始化、加载保存和地图操作；`DungeonMapCanvasLabView.tsx` 承接面板、表单、Inspector 与 Canvas 布局，通过由 Activity 返回值推导的 `DungeonMapCanvasLabViewModel` 取得数据和操作。Lab 普通概览继续使用共享的 `core/ui/DungeonMapCanvas.tsx` 绘制 2D 地图；实体展开切换到 `DungeonMapCanvas3D.tsx` 的 Three.js 场景。两种视图的地图修改仍由 `DungeonMapDocumentStore` 提交。

`DungeonMapCanvas` 的 `overview` 与 `entities` 模式共用格子、单格边、公用边、公用点的几何和 SVG 着色绘制路径。展开模式按 Entity 稳定 ID 排序，首个实体位于原结构绘制位置，其后每层向左上各偏移 6 个 Canvas 单位；`core/ui/dungeon-map-entity-stack.ts` 只生成显示与命中坐标，不改变 Entity 所属空间或文档数据。SVG 染色预热在展开模式按单个 Entity 进行。

Lab 的 3D 展开沿用 `createDungeonMapCanvasView()` 的 V2/V1 空间视图和 `visibleDungeonMapEntities()` 的过滤、稳定 ID 顺序。`core/ui/dungeon-map-space-geometry.ts` 提供 2D 概览和 3D 底图共同消费的结构颜色、格子/边/点间距与单格边梯形轮廓；3D 底图按 2D 的方格底色、格子中心、四侧梯形、公用边长条和公用点方块绘制，3D 命中按点、共有边、单格边、格子的优先顺序及 5 像素边缘余量选出同一空间目标。`layoutDungeonMapEntityDepthStack()` 将同一容器的 Entity 沿 Z 轴分层；`dungeonMapCanvas3DVisual.ts` 只按格子、单格边、公用边、交汇点和地图级空间生成不同几何，同一空间内不同 Entity Type 保持相同形状，类型只影响颜色和标签。地图级 Entity 使用地图边缘的独立基座。正交相机、光照和 OrbitControls 提供观察，Raycaster 将拾取结果转回原 Entity ID 与空间选择。叠放位置只存在于显示层。共享 Canvas 原有 2D `entities` 接口继续可供其他调用方使用，Lab 不再通过该接口绘制展开模式。

3D 拖动在目标空间显示半透明实体及沿场景 Z 轴的落点引导线，预览层级按目标已有 Entity 的稳定 ID 顺序求解；松手仍交给 Activity/Store 校验和提交。实体与空间的选中态直接改变材质颜色，不再绘制选区圆圈。

3D 场景、相机和 OrbitControls 只在进入视图时创建；文档变化通过稳定 Entity ID 对照现有模型，位置变化只更新对应对象的变换，空间种类、标签或颜色变化才替换该实体模型。拓扑或显示设置变化只重建空间基座，不重建场景和相机；视角只在首次进入或用户按下“重置视角”时初始化。

## 2026-09-23：Dungeon 可选八方向格步移动

Dungeon 地图的 Side、Edge、出口和编译拓扑继续保持 NESW 四方向；`core/dungeon-movement/dungeonMovement.direction.ts` 新增独立的八方向移动步类型和 Movement Profile。旧 `ground` 与 `ground-four-way` 默认维持四方向，`ground-eight-way` 为单个玩家或 Agent 开启斜向能力，因此同一地图可混合两种角色而不迁移地图文档。

格内四角通行规则见本文开头的地牢格子碰撞说明。

`DungeonTraversalWorld.inspectStep()` 是方向能力与斜向通行的权威入口。严格禁止切角会验证斜向的两条正交分解路线，动态占位只检查最终目标格；Movement Resolver 除目标格虚占位外还预约斜向经过的共享 Point，避免目标不同的两条对角移动在中途交叉穿透。寻路器按请求的方向模式枚举四或八邻居，正交代价为 1、斜向代价为 √2，并继续叠加路径预约拥堵代价。

玩家运行时可通过 Movement Profile 单独切换四/八方向；玩家 Lab 使用按键状态向量合成斜向输入，四方向模式保留原来的最近按键行为。Agent 继续以 `grid-agent.movementProfileId` 保存地图初始能力，Agent Lab 提供不写回地图的单 Agent 运行时方向模式覆盖。世界单位速度按实际斜向距离计时，每格计时和 Agent 基础格步耗时对斜向乘以 √2。地图/交互逻辑朝向仍保持四方向，八方向 Agent Debug 表现可使用精确移动朝向。

Agent 路径软预约采用按 Actor 增量同步：只有路线创建、推进、清除或 Controller 配置变化时才更新对应 Agent，不再在每个渲染帧前后全量重建。`DungeonTraversalWorld` 维护 Actor 到已预约格子的反向索引，清理复杂度与该 Actor 的实际剩余路线长度相关，不再扫描整张地图。

Agent 导航受阻后不再立即丢弃整条路线。动态占位会保留计划并按 Agent ID 错峰退避，连续阻挡才触发连接到旧路线后续锚点的受限局部修补；静态阻挡直接进入局部修补，修补失败和完整寻路失败均带冷却。每次 Controller 更新共享寻路次数预算，追踪目标位于旧路线或移动到旧目标相邻格时复用路径，并以计划版本与起始步索引跳过未变化的预约同步，避免多个 Agent 在同一帧集中搜索或重复重建预约。

玩家移动与 Agent 面板折叠时不再生成 Runtime Debug JSON，重新展开后才刷新；系统通信日志折叠时只保留有界 Journal 数据而清空并停止创建条目 DOM，默认展开视图最多渲染最近 50 条，搜索或筛选时仍可查看完整 Journal 范围。

## 2026-09-22：通用 Editor Inspector UI

`core/ui/editor-kit/` 提供不依赖 Babylon 或具体文档模型的紧凑编辑器层级树和 Inspector 外壳。`ObjectHierarchy` 统一搜索、展开、受控选择、多选提示、状态徽标、右键入口和可选拖拽改父级；拖拽使用明确的 before、after、inside 与 root-end Drop Intent，显示插入线、Group 高亮和目标文字，支持多选拖动、非法循环拒绝、悬停展开和边缘自动滚动。具体修改仍由各领域 Store/History 执行。Animation Workbench 使用 Animation Workspace 对象适配该层级树，`babylon-scene-inspector` 保留原公共接口并在内部适配 Babylon Scene Node，UI Preview Canvas 使用 UI Document 的 `nodes + rootIds` 接入同一层级树和 Inspector 外壳。

UI Preview Canvas 左栏最上方固定为可伸缩的 UI 对象与关系树，预设、画布安全区域和 Definition 创建区紧凑排列在其下方；右侧继续按 Definition Schema 编辑所选节点属性。树内拖放按预览位置精确提交同层顺序或 Group 父级，多选对象保持相对顺序，改父级继续通过世界矩形回写避免画布对象跳位，整次放置只产生一个 Store 历史步骤。页面视觉沿用 Animation Workbench 的紧凑、扁平分区，只在主栏、分组边界及输入焦点处保留必要分隔线；考虑 UI 文档编辑需要长时间阅读和精细操作，Dialogue Lab 在该共享紧凑基准上将字体、树行、表单和工具栏统一放大约 25%。

## 2026-09-22：UI Preview Canvas Lab

`labs/standalone/ui-preview-canvas-lab/` 是独立于剧情节点图的游戏 UI 文档编辑器入口。预览中的头像、对话框、姓名牌、文字与图标由共享 Definition Registry 分派到单一 Canvas Renderer；Lab 不再包含按组件类型分支的绘图逻辑。编辑器支持画布滚轮缩放与中键平移、单选/多选/框选、多节点整体拖动、四角尺寸调整、网格与边缘/中心智能参考线吸附、多选对齐以及 Undo/Redo；拖动、缩放和对齐均作为单个 Store 事务记录。左侧使用 `rootIds + childIds` 生成可拖拽层级树：普通节点之间拖放会在同层重排，拖到 Group 会保持世界位置并改为父级相对坐标，根层级接收区可解除父级；成组/取消 Group 同样保持节点世界位置并可撤销。Renderer 沿父链解析世界坐标，并继承父级可见性、锁定和透明度；Group 移动带动整个子树，尺寸调整按比例缩放全部后代。属性 Inspector 根据 Definition 字段 Schema 自动生成。未知 Definition 会以诊断占位框显示并原样保留参数，不阻断整个文档打开和保存。

通用 V2 文档模型、层级校验、V1 迁移、Definition Registry、Canvas Renderer 与带事务历史的 `UiDocumentStore` 位于 `core/ui-document/`；对话界面的内置 Definition 和默认文档位于 `core/dialogue-preview/`。V2 使用标准化 `nodes + rootIds`，节点将通用布局、Definition props 和可选数据 bindings 分离。布局同时支持旧的父级相对 `absolute` 和响应式 `rect-transform`：后者保存 anchorMin/anchorMax、pivot、anchoredPosition、sizeDelta，并可让根节点相对全画布或 safeArea 求解；拖动、缩放、对齐、成组与改父级均通过统一世界矩形转换保持视觉位置。Lab 可编辑画布分辨率和四边安全区，画布上会显示安全区及所选节点锚点。布局按预设拆分保存于 `config/uiPreviewPresets/`，目录由 `index.json` 管理；开发服务的 `/api/dialogue-preview-presets` 同时接受旧 V1 和新 V2，并在 Lab 下一次显式保存时写出 V2。该 UI 文档不写入 `core/dialogue-map/` 的剧情图文档。

## 2026-09-20：Dialogue Map V3 统一节点与运行时入口

`core/dialogue-map/` 使用 V3 统一节点模型：节点不再保存 `kind`，文档不再保存 `startNodeId`，原 `options + ports` 合并为一等 `inputs` / `outputs`。输出端口显式声明 choice、auto 或 event 激活方式，并可保存条件、优先级与效果事件；连线只表达输出端口到输入端口的引用，一个输出端口最多连接一个目标。V1 与 V2 文件会在读取边界直接迁移为 V3，编辑器和 Repository 只写出 V3。

`dialogueRuntime.ts` 提供由调用方传入入口和上下文的 `startDialogue()` / `stepDialogue()`，区分等待选择、等待事件、跳转、正常结束、无可用出口和无效数据结果。校验拆为可阻断保存的结构校验、非阻断质量诊断和指定预览入口的可达性诊断；无输出节点是正常运行终点。Canvas Lab 的预览入口保存在本地工作区状态而非正式数据，支持右键节点预览、输出属性编辑和从输出端口拖拽到输入端口连线。开发服务通过 `/api/dialogue-map-presets` 继续兼容 V1/V2，并校验和保存 V3。

`dialogueNodeLayout.ts` 是节点视觉几何的唯一计算层。Header、内容内缩、对白行、输入轨道、输出行、分隔线和端口锚点都先以离散网格单位求解，再统一转换为 Canvas 世界坐标；节点实际高度取用户设定高度与内容最小高度的较大值。Canvas 绘制、连线端点、端口命中、行命中和适配全部视图共同消费该布局结果，Inspector 显示设定/最小/实际高度并提供“适应内容高度”。缩放使用完整、紧凑和结构三个 LOD 层级，避免字体最小值与持续缩小的布局产生漂移。

## 2026-09-18：Dungeon 实占位、移动虚占位与仲裁

`core/dungeon-movement/` 提供玩家与 Agent 共用的格步移动仲裁器。移动申请成功后立即创建目标格移动虚占位并开始 Forward 表现，但 `DungeonTraversalWorld` 中的实占位继续留在起点；默认到动画 50% 的 Commit Point 才原子释放起点并占据目标格。Commit 前更高优先级请求可以抢占同一虚位置，失败请求会记录被中断时的视觉进度并进入 Rollback，表现层从该位置连续退回起点且不会因回退而反向转身。玩家使用高于普通 Agent 的默认基础优先级；Agent 复用 `grid-agent.priority`，移动进度权重参与动态分数。

通行 Debug 现在区分橙色实占位、青色移动虚占位与黄色寻路软预约，并从 Movement Resolver 的只读快照展示活动请求、状态、进度、Commit Point 和当前优先级。原 `DungeonTraversalWorld.reservationsByTile` 仍只表示寻路软预约，不参与硬移动仲裁。

## 2026-09-15：Dungeon Map Document V2 基础层

`core/map-document/` 开始承接地牢地图从嵌套容器向标准化文档迁移的基础设施。`DungeonMapDocumentV2` 将稳定 Entity 身份、按组件类型分表的 Component 数据与空间拓扑彻底分离；Entity/Component 关系只由组件的 `entityId` 表达，空间归属统一由 `spatial-attachment` 指向 map、tile、side、edge 或 point，避免在格子、边和点内部继续嵌套业务数据。

V2 拓扑以行优先 `tileIds` 为格子主序，`tileSides` 固定使用 north/east/south/west 四方向数组，`tilePoints` 固定使用 north-west/north-east/south-east/south-west 四角数组。Side 保留单格单向面语义，Edge 显式连接一个外轮廓 Side 或两个相邻/循环接缝 Side，因此现有“离开侧、进入侧、公用边”三层移动与传送语义不会在扁平化后丢失。

`migrateDungeonMapToDocumentV2()` 可从现有 `DungeonMapPreset` 无修改地生成 V2 文档：重复挂载的同一 Entity/Component 会去重并合并空间目标，冲突定义产生迁移警告。`DungeonMapDocumentQuery` 和派生索引提供按 Entity、组件、空间目标及方向邻接查询；`validateDungeonMapDocumentV2()` 检查 ID、引用、方向槽和双向 Edge 关系；`compileDungeonMapDocumentTopology()` 再将编辑器稳定字符串 ID 编译成供高频运行时使用的整数 TypedArray。主地图编辑器与保存格式已经切换到 V2；尚未升级的游戏消费者继续通过 Repository 的 V1 投影兼容，后续再逐个迁移到 Query 层。

`DungeonMapDocumentStore` 是 V2 文档的统一编辑入口，提供结构共享的命令历史、事务合并/回滚、Undo/Redo、保存脏状态和变更订阅，并内置 Entity、Component 与空间挂载的增删改操作；删除 Entity 会级联清理组件。`projectDungeonMapDocumentToLegacyMap()` 只为尚未迁移的游戏消费者生成临时嵌套投影；投影上的修改不会写回 V2，正式编辑必须经过 Store。

V2 Store 额外提供 `replaceSpatialContainer()`，可将旧 Inspector 或批量编辑器产生的临时 `IEntityContainer` 原子标准化回 ECS 表，用于主编辑器渐进接线。地图 Repository 现在双格式读取：V1 文件在内存迁移为 V2，V2 文件直接解析和完整引用校验；原有 `loadDungeonMapPreset()` 再投影给尚未升级的游戏消费者，新代码可使用 `loadDungeonMapDocumentV2()` / `loadDungeonMapDocumentLibraryV2()`。Python 开发服务也接受 V1/V2 混合预设库并从对应格式生成目录名称；实际地图文件尚未自动改写，只有后续编辑器显式保存才会升级。

`DungeonMapCanvasLab` 已切换为以 `DungeonMapDocumentStore` 为编辑期权威状态：启动、切换和重载均读取 V2 文档（旧文件只在入口迁移），Canvas 与 Inspector 都直接读取 V2 Query。单项编辑、批量事务、结构增删、Undo/Redo 与 dirty 状态现已统一走 Store；“保存全部地图预设”会写出 V2 Library，因此用户显式保存的旧预设会完成格式升级。

新建地图以及插入行列只创建拓扑，不再为每个 Tile、Side、Edge、Point 自动创建默认 Entity。V2 编码保存时会保守识别旧编辑器生成的纯 `legacy-data + spatial-attachment` 占位壳并清理。读取旧存档时丢弃独立的地形字段和旧格子属性。Side/Edge 的旧 `kind/passable/events` 不属于当前数据模型，读取时不参与渲染或游戏规则，保存时直接丢弃。墙、门、阻碍和交互均由挂载在对应空间目标上的正式 Entity/Component 表达；具有额外组件、未知字段或非标准身份的 Entity 不会被清理。

`dungeonMapDocument.structureEdit.ts` 提供原生 V2 行列插入/删除，不再把文档投影成 V1 后重新迁移。操作会保留未受影响 Tile/Side/Edge/Point 的稳定 ID，仅为新格与新接缝分配无冲突 ID；同步移动 Marker 坐标，并过滤失效空间挂载、孤儿 Entity/Component 与旧兼容属性；出生点随 tileId 保留归属，删除出生格时按孤儿挂载规则清理。Lab 六个结构按钮已直接调用这些命令，并通过 Store 将每次结构变化记录为一个可撤销步骤；旧 V1 结构算法仅作为旧调用方兼容层保留。

地图 Inspector 的数据源也已切换到 V2：`DungeonMapDocumentQuery.getContainerAt()` 直接从标准化 Entity/Component 表物化指定空间目标的只读编辑快照，不再从整张 V1 地图投影中读取嵌套 `data`。单项 Entity/Component 的创建、身份字段编辑、组件字段编辑和删除直接调用 Store 的分表命令；`addEntityAt()` / `removeEntityAt()` 原子维护空间挂载，并在最后一个挂载移除时级联清理 ECS 数据。

`dungeonMapDocument.mutationPlan.ts` 将批量规则生成的容器前后快照编译为 V2 原生命令序列，执行时直接调用 Entity、Component 与空间挂载命令，并把全部操作合并成一个 Store 事务。计划会拒绝已经过期的快照，以及同一个多挂载 Entity 在多个目标中产生的冲突结果；Component 使用整体替换命令，因此清空可选字段不会被旧值重新合并回来。主编辑器已经不再调用 `replaceSpatialContainer()`，该方法仅保留给外部旧调用方的兼容过渡。

`core/ui/dungeon-map-canvas-view.ts` 是 Canvas 的原生 V2 渲染适配层：从 Grid 与 ECS Query 只物化绘制、染色和命中测试所需的 tile、side、edge、point 容器，不再生成整张 V1 地图。`DungeonMapCanvas` 的 `document` 分支已移除 `projectDungeonMapDocumentToLegacyMap()`；旧 `map` 输入仍由轻量适配器兼容，既有绘制与交互算法无需同时重写。

`DungeonMapCanvas` 使用拓扑底图与 Entity 数据覆盖两遍绘制：Grid 中始终存在的 Tile、Side、Edge、Point 分别以中心方块、四侧梯形、公用边长方形和交汇点正方形显示，并使用不同的低饱和结构色；只有实际挂载 Entity 的目标才在对应几何槽位上覆盖纹理与类型颜色。空拓扑目标同样参与点击、框选和 Inspector 命中，因此删除占位 Entity 不会让地图结构从编辑器消失。

地图磁盘持久化升级为紧凑 V3：规则矩形网格只保存 width、height 和 topologyMode，不再写入可推导的 tileIds、tileSides、sides、edges、tilePoints、points 大表。Repository 读取 V3 后保留规则网格，按坐标推导边、顶点和邻格，并校验实体挂载。显式 V2 和结构编辑继续支持稳定 ID，旧接口按需读取完整兼容表。旧 V1/V2 文件继续可读，编辑器下一次显式保存会写成 V3。

地图 ECS 新增 `dungeon-agent` 动态行动实体定义，只允许挂载在 Tile；编辑器创建时自动装配 `grid-agent`、`agent-controller` 与 `faction`。`grid-agent` 保存初始朝向、占位、行动周期、冲突优先级与开放移动规则 ID，`agent-controller` 以开放 controllerId 和 JSON 参数引用后续行动规划器，`faction` 只保存开放阵营 ID。当前阶段这些字段仍是地图静态初始配置，运行时位置、AI 状态和同时行动结算将在 DungeonRuntime 动态层实现，不回写地图文档。

`core/dungeon-agent/` 提供不依赖 Babylon 的地图扫描、运行时 Agent 表、带朝向的格步移动和原地转向。`dungeon-agent` Lab Module 在地图加载事件后从 V2 文档创建独立 Agent Runtime，通过 Service/Event 对其他模块公开，并以可关闭的圆锥身体、球形头部和朝向四棱锥 Debug 模型显示；Agent 会注册到 DungeonRuntime 共享的通行世界，不再在 Agent Runtime 中维护第二套 Tile 占位索引。`labs/composable/dungeon-agent-lab/` 在 Dungeon Transition Lab 的完整模块链路上追加该模块，用于同时验证地图切换、玩家移动和 Agent 生命周期。

Agent Runtime 现通过开放 Controller 注册表按 `agent-controller.controllerId` 分派独立逻辑。首批 `random-after-player-step` 在玩家成功完成格步时按 `actionPeriod` 触发，`continuous-random-walk` 则维护每个 Agent 自己的秒级等待时钟；二者均使用按 Entity 与可选 seed 初始化的可复现随机序列，并复用统一移动、动态阻碍和占位检查。旧 `random-walk` 暂兼容为玩家格步触发版本。Controller 只决定行动时机和候选方向，不拥有 Babylon 表现或地图静态文档。

Controller 定义现同时公开名称、说明和数值参数 Schema，默认注册表显式包含 `stationary`、玩家格步随机移动、连续随机移动及旧 ID 兼容项。`dungeon-agent` Lab 的 Agent 面板直接由注册表生成 Controller 下拉列表与参数表单；切换或调参会写入独立的 Runtime Override、重置该 Agent 的 Controller 状态，并可一键恢复地图初始配置，不会修改或保存地图文档。

`core/dungeon-navigation/` 提供不依赖 Babylon 的运行时拓扑寻路。首版使用最低总代价搜索，并以调用方 seed 生成的稳定随机优先级打破等代价路径平局，因此不同 Agent 可选择不同的等长最短路线而不会无故绕远。Agent 实际格步与路径规划复用 `inspectDungeonAgentStepTraversal()`，统一遵守拓扑、动态阻碍和阻挡型 Agent 占位。`move-to-tile`、`patrol-route` 与 `chase-player` Controller 分别支持固定目标、字符串坐标路线循环和按玩家当前格持续追踪；动态表单现支持 number、text、boolean 与 select 参数。

`patrol-route` 的路线点只描述目标，不要求逐格录入。`routePlayback` 支持 loop、ping-pong、once 与随机目标；`pathPolicy` 支持 adaptive、locked 与 wait-then-repath。locked 会忽略临时 Agent 占位和预约生成一次带 seed 的最短巡逻段并缓存复用，实际下一格受阻时原地等待；adaptive 立即丢弃受阻路径；wait-then-repath 在 `blockedWaitSeconds` 到期后才重算。旧 `loop` 参数在缺少 `routePlayback` 时继续映射到 loop/once。

`patrol-route.route` 现使用 `{ x, y }[]` 巡逻点列表作为正式数据格式；运行时仍兼容读取旧的 `"X,Y; X,Y"` 字符串。Controller 参数 Schema 新增 `tile-list` 类型，`dungeon-agent` Lab 会为它生成逐点 X/Y 编辑列表，支持查看、追加和删除巡逻点，而不是退化为单行文本框。内置地图中的巡逻 Agent 已迁移为多点数组，旧 `routeTileIds` 预设字段不再继续写入。

规划路径作为 `DungeonRuntimeAgent.navigationPlan` 保存，不写入地图文档；Runtime 从所有 Agent 的剩余路线派生逐格预约表。路径搜索会为其他 Agent 已预约的格子增加拥挤代价，优先选择代价相近的分流路线，真正开始格步时仍由权威占位检查防止碰撞。目标变化、当前位置脱离路线或下一步受阻都会丢弃旧路线并使用新的规划序号和可复现随机序列重新规划；Lab Runtime JSON 同时展示路径计划和预约表。

`core/dungeon-traversal/` 是玩家、Agent 与后续动态 Actor 共用的通行权威。`DungeonTraversalWorld` 统一查询规则拓扑、Tile/Side/Edge `movement-obstacle`、动态 Actor 占位和软路径预约，并拥有 Actor 注册、移动、注销与预约更新。DungeonRuntime 在创建时构造该世界并注册玩家，Dungeon Agent 装载时把每个 Agent 注册到同一实例；玩家与 Agent 因而能够双向阻挡。Controller 只提交目标与移动意图，Navigation 只消费 `inspectStep()` 和预约代价，不再由 Agent Lab 拼装静态阻碍回调。追踪玩家允许规划器把被占据的玩家格作为目标，但实际格步仍执行硬占位检查，并在配置停止距离处结束。

共享通行世界同时提供无副作用的方向查询：`inspectDirection(actorId, fromTileIndex, direction, steps)` 顺着编译拓扑检查连续 X 格，返回已通过格数、完整格子序列及首个阻挡原因；`getLegalDirections(...)` 返回能够完整走满 X 格的方向集合。随机移动 Controller 先查询一格合法方向，再从结果中随机抽取，不再打乱四个方向后逐个提交失败移动。冲刺、击退和其他多格动作可复用同一接口预检整段直线。

`dungeon-obstacle` Lab 继续负责调节地图静态阻碍，而不拥有通行规则。其 Debug 视图现在从共享通行世界读取三层状态：原有红色静态 Tile/Side/Edge 阻碍、橙色动态阻挡占位和黄色路径预约；运行时 JSON 同时列出 Actor、逐格占位与预约，便于检查寻路为什么通过、绕行或等待。

`labs/modules/dungeon/dungeon-player-camera/` 统一拥有 Dungeon 玩家相机：第一人称读取 DungeonRuntime 的插值世界姿态，第三人称复用 Lab Orbit Camera，以固定地图朝向、可调仰角/距离和平滑目标跟随玩家；V 键和面板可在两者之间切换，地图传送时直接重置跟随目标。旧 `dungeon-first-person-camera` ID 只保留为兼容适配器，现有 Camera、Transition 与 Agent Lab 均改用新模块，避免多个模块逐帧争夺活动相机。

`core/dungeon-runtime/dungeonRuntimeMap.ts` 将 V2 文档编译为玩家运行时持有的地图对象，包含地图身份、尺寸、原始文档和整数拓扑，不再让 `DungeonRuntime` 持有嵌套 `DungeonMapData`。格步移动通过 `neighborTileIndices` 解析目标格，因此普通外轮廓仍可阻挡，循环地图接缝则能直接到达另一侧。阻碍在装载时由 `scanDungeonDocumentObstacles()` 从 ECS 表与 `spatial-attachment` 扫描一次并缓存，移动检查不再反复遍历整张旧地图。当前 Dungeon Loader 仍为场景生成与 Delta 保留 V1 live map，但会在创建 Runtime 的边界迁移一次 V2；场景、入口/出口和 Delta 将在后续阶段分别迁移。

`core/dungeon-transition/dungeonTransition.document.ts` 是入口/出口的 V2 原生查询层：入口、出口扫描与配置校验直接读取 Entity、Component 和 `spatial-attachment`，移动后触发通过编译拓扑定位目标 Tile、离开 Side、进入 Side 与共享 Edge，交互和受阻移动也按稳定 `sideId` / `edgeId` 查询。Dungeon Loader 使用 V2 校验器并按 V2 入口完成落点，Transition Lab 的运行中扫描、Debug、enter、interact 和 move-attempt 已全部改用 Runtime 文档；旧 `dungeonTransition.ts` 只保留给 V1 Library 预校验和外部兼容调用方。

`core/scene/dungeonDocumentSceneEnvironment.ts` 与 `core/dungeon-player-spawn/dungeonPlayerSpawn.document.ts` 分别从 V2 的 map 空间挂载解析唯一 `scene-environment`、从 tile 空间挂载解析唯一启用的 `actor-spawn`。Dungeon Loader 的场景预设绑定、异步场景实例创建、出生格校验及世界坐标计算已不再读取嵌套 `map.data`；旧场景/出生点解析器继续作为 V1 兼容入口。

Dungeon Libraries 现在直接通过 `loadDungeonMapDocumentLibraryV2()` 提供 V2 文档库，并使用 `validateDungeonTransitionDocumentLibrary()` 完成跨地图出口引用校验。Dungeon Loader 的 base/live 权威状态均为 `DungeonMapDocumentV2`，不再在每次切图时投影、应用 Delta 后重新迁移；对旧格子 Debug 模块只公开由 `createDungeonMapCanvasView()` 生成的只读派生视图。`dungeonMapDocument.delta.ts` 定义 V2 顶层分区 Delta，只保存发生变化的 identity、grid、entities、components、metadata 或 legacy 分区；旧 DefinitionRefs Delta 仍可在恢复时临时投影、应用并迁移，下一次结算会升级为 V2 Delta。

## 2026-09-11：Animation Workbench 可配置对象与编辑器辅助视觉

Animation Object 记录新增开放 `config`，读取旧工作区时自动补为空对象；对象注册项现在声明 category、layer、icon、defaultConfig、Inspector property schema、预览工厂和可选预览签名。创建菜单按结构、Rig、资源、基础几何、武器占位体、语义体积、语义标记与辅助显示分组，右侧 Inspector 根据定义生成颜色、数值、选择项和模型资源控件。对象专属配置与工作区一同保存、导入和导出；配置改变时只重建该对象的临时预览节点，并在重建前脱离持久子对象，避免误删层级。

首批专用对象包括第一人称 Rig 视锥、Socket 挂点、GLB/GLTF 模型实例、剑/刀、枪械、法杖、拳套占位体、代理体、持握体、攻击体、发射端和方向射线。模型对象从统一构建期/开发期资源清单选择路径，使用 `createModelEntity` 继承项目模型规范化并停止模型自带动画；异步代次令牌负责丢弃过期加载结果。新工作区默认只提供 `第一人称 Rig → 右手挂点 → 代理体 / 持握体 / 攻击体 / 发射端` 的语义编辑结构，不擅自创建武器模型或武器占位体；四个语义对象作为挂点下的并列对象，避免代理体缩放错误传递给交互体。真实模型与可选武器占位体只能由用户从创建菜单后加。

代理、持握和攻击对象共享可选 Box、Sphere、Cylinder、Capsule 的语义体积定义，并提供 Solid、X-Ray、Outline、Hidden 与颜色、透明度配置。专用辅助线不调用细分网格边缘渲染：盒体只绘制 12 条轮廓边，球体只绘制三个正交圆环，圆柱/胶囊只绘制端环和四条纵向线。视口右上角增加模型、语义体、辅助三层临时显隐；显隐只作用于该对象拥有的预览 Mesh，不禁用结构 Transform，因此隐藏 Rig/Socket 不会连带隐藏子武器。

## 2026-09-11：Contribution Mixer

`core/animation/contribution/` 提供与 Signal Graph、React 和 Babylon 解耦的纯数值 Contribution Mixer。贡献源通过稳定 ID 指向任意字符串目标，携带 Blend Mode、Weight、Priority、Enabled 与 Solo；混合器先按目标分组，再按优先级和 ID 稳定排序。Add 将加权贡献叠加到当前值，Set 在当前值与贡献值之间加权插值，Multiply 在单位倍率与贡献倍率之间插值后相乘；同目标出现 Solo 时只抑制该目标的非 Solo 源，不影响其他属性。

Animation Workbench 的 Live Output 已升级为 Contribution Mixer 编辑区。每条预览绑定现在都是独立贡献源，可选择公开 Signal 输出、目标对象和 Transform 分量，并编辑静音、Solo、Blend、Weight、Priority、Scale 与可选 Modulation Signal。`previewContributionMixer.ts` 把编辑器绑定适配为核心贡献模型，以另一个 Signal 输出实时调制有效权重；最终每个目标属性每帧只向 Babylon 临时节点写入一个混合结果，解决旧实现中同属性后写覆盖前写的问题。左侧同时显示所有 Signal 原始输出与 Mixed Targets 最终值，贡献行显示实际有效权重、阶段结果或 Solo 抑制状态。工作区继续以通用配置保存这些字段，旧 JSON 缺失字段时使用兼容默认值。

Contribution 现在也是显式录制目标：同一对象属性上的来源可逐条 Arm/Disarm，Arm 新来源时自动解除该目标的旧来源，REC/AUTO 只向已 Arm 且选中的 Source Value、Weight、Scale、Offset 或 Modulation 属性写入曲线，避免多来源间误写。新建录制来源可预选 Add、Override 或 Multiply；动态 Weight/Scale/Offset/Modulation 通过各自公开的 Number Curve 输出保存，编辑器预览与 `AnimationScenePlayer` 运行时使用相同求值规则。录制 Transform 时对象基础值保持不变，Add/Override/Multiply 会反算所需的来源值。

Animation Workbench 的预设开发链路已与其他 Lab 对齐：`python/server.py` 提供 `/api/animation-scene-presets` GET/PUT、Python 侧结构与引用校验以及临时文件原子替换；客户端读取、实时刷新和保存统一通过共享 `requestDevServer` 发现并复用 4550–4600 范围内的开发服务，服务不可用时初始读取才回退到构建内置配置。启动预设请求使用模块级共享 Promise，避免 React Strict Mode 重复访问同一接口。

## 2026-09-11：Animation Workbench 独立入口

`labs/standalone/animation-workbench-lab/` 是面向动态值动画系统的独立创作工作台，不复用 `model-shake-lab` 的左右手武器预设结构。页面使用固定 Babylon 预览舞台，左侧只管理具有持久 UUID 的 Animation Objects，支持空节点和基础几何体的创建、父子层级、选择、复制、显隐与递归删除；中间提供移动、旋转、缩放以及 Local / World Gizmo，右侧编辑对象身份和 Transform。工作区可显式保存到当前浏览器或导入/导出 JSON；Babylon Node 只是按开放 `factoryTypeId` 工厂创建的临时预览实例，不作为持久身份。

`core/animation/signal/` 提供与 Babylon 预览层解耦的开放 Signal Node 注册表、可序列化 `SignalGraphDocument` 和纯求值器；内置 Time、Number、Parameter、Number Curve、Add、Multiply 与 Sine 只是首批可扩展节点，不是固定动作枚举。未连接的数值输入既可使用节点定义默认值，也可保存节点级动态覆盖值。

底部 Signal Workspace 已可实际编辑和播放：Graph 支持添加、拖动、删除节点，输出端口到输入端口连线/断线，并将任意节点端口公开为命名输出；Curves 支持关键点增删、精确时间/数值编辑与播放头定位；Parameters 提供按永久 ID 引用的运行时输入；Live Output 显示逐帧求值，并通过独立 `PreviewSignalBinding` 适配器把数值输出临时绑定到任意 Animation Object 的位置、旋转或缩放分量。绑定支持 Add / Set 与倍率，且不污染对象基准 Transform，也不让 Signal Graph 依赖 Babylon。播放时钟支持暂停、停止、精确拖动、时长和循环，工作区 JSON 与浏览器保存会一并保留图、参数、公开输出和预览绑定。此输出契约为后续 Contribution Mixer 的多源叠加、权重、打断、调制和事件层预留，不引入 Unity Animator 式固定状态机。

`model-shake-lab` 继续负责第一人称武器安装、语义代理体与既有 v3 动作预设，后续只消费 Animation Workbench 导出的动画资产。

## 2026-09-11：共享多级操作菜单

`core/ui/menu/` 提供不依赖 React 的统一操作菜单，可由鼠标坐标打开右键菜单，也可锚定任意按钮打开下拉菜单。菜单模型支持 SVG 图标、分隔线、快捷键提示、禁用/危险/勾选状态和任意层级子菜单；运行时统一处理屏幕边缘夹取与子菜单左右翻转、点击外部关闭、窗口变化关闭、焦点恢复，以及方向键、Home / End、Enter 与 Esc 键盘导航。页面只声明菜单数据和动作，不再各自维护弹层 DOM、全局监听与样式。

共享 `BabylonSceneHierarchy` 已移除私有右键弹层，节点聚焦、子级展开/收起和路径复制改用统一菜单，其中子级操作作为二级菜单验证树状选择。`labs/kit/LabUi` 的面板布局区改为紧凑的按钮锚定菜单，保留全部展开、全部折叠和重置布局的原能力；因此所有组合式 Lab 都会获得相同菜单入口。

## 2026-09-10：LabKit 紧凑折叠面板

`labs/kit/LabUi.addPanel()` 的共享折叠标题栏改为 Inspector 风格的整行点击区域与 SVG 箭头，展开时旋转箭头，移除原有独立加减按钮和卡片内部的大块留白。内容仍使用原 DOM 容器，面板 ID、默认折叠、全部展开/折叠、重置布局以及按页面保存的本地折叠偏好均保持不变。该样式会统一应用到 `dungeon-player-spawn-lab` 等所有使用 LabKit 的组合式 Lab；系统面板仍保留轻微的颜色区分。

## 2026-09-11：共享 Babylon Scene Hierarchy / Inspector

`core/ui/babylon-scene-inspector/` 提供可跨 React 页面复用的 `BabylonSceneHierarchy` 与 `BabylonSceneInspector`，并由目录入口自动加载其自包含样式。共享层只依赖 Babylon Node / Scene 与调用方回调，不包含武器业务；节点显示名称可注入，聚焦、清空选择与关闭能力均可选。ModelShakeLab 仅保留三栏 Grid 定位、武器节点中文名称映射，以及选中节点与现有面板/Gizmo 的业务联动。

Hierarchy 直接读取当前 Babylon `Scene.rootNodes` 和真实父子节点，不维护第二套场景结构。它支持搜索、展开/收起、选中、可选双击聚焦，以及只读右键操作（聚焦、展开/收起子级、复制节点路径）；监听相机、灯光、TransformNode 和 Mesh 的新增/移除以跟随模型装载与 Debug 对象重建。

稳定的左右手动画姿态、模型安装、代理体、持握体、攻击体和发射端节点会同步到现有检查面板；导入模型内部节点、环境对象和其他 Babylon 节点只允许浏览与聚焦，不会挂载 Gizmo。此次不提供拖拽改父级、创建、删除、重命名或组件编辑，也不改变第一人称武器预设 v3、节点挂载关系和后端保存内容。

`BabylonSceneInspector` 是与场景层级配套的通用只读 Inspector。ModelShakeLab 的 Hierarchy 有选中对象时，右侧从领域编辑面板切换到对象属性视图；关闭对象属性或点击层级空白处后恢复原武器编辑器。Inspector 总是显示 Babylon Node 身份、父子关系和路径；可变换节点显示局部位置、欧拉角、缩放及世界位置，Mesh 追加材质、几何统计、可见/拾取/阴影和世界包围盒，Camera 与 Light 追加各自运行时属性。属性定时从真实 Scene 刷新，但所有控件只读，不写预设也不改变节点。

## 2026-09-09：双武器代理体与攻击 / 射击示例

第一人称预设升级为 v3：共享名称、时长、速度和循环参数，固定包含 weapons.right / weapons.left；每手单独持有 enabled、proxy、asset 安装变换和 keyframes。proxy 本体具有独立中心与旋转，并使用 gripVolume、attackVolume 与 muzzle 分别表达持握体、近战攻击体和带方向的发射端；持握体和攻击体可独立选择盒体、圆柱体、胶囊体或球体，并分别保存中心、尺寸与旋转。模型安装、代理体、持握体、攻击体和发射端统一使用 W 移动 / E 旋转 Gizmo、本地或世界坐标及吸附，面板数值与 Gizmo 双向同步；具有尺寸属性的模型安装、代理体、持握体和攻击体额外支持 R 尺寸 Gizmo，模型保持等比缩放，三个体积对象支持 XYZ 分轴或等比缩放，发射端与动画姿态不提供无意义的尺寸模式。圆柱体、胶囊体和球体使用无网格边线的半透明实体显示，缺少代理体 rotation 的早期 v3 读取为零旋转。至少启用一手，停用保留所有参数；读取旧 v1/v2 时自动迁移旧 grip/tip 点位。保存使用 v3，前端与 Python 校验器同时接受三版。

ModelShakeLab 为两手创建独立动画节点与安装节点；useWeaponSlot 分别管理规范化模型的异步装载、过期请求释放与 Debug 生命周期。右手青色、左手紫色；编辑器切换当前手，时间轴显示两手关键帧概览，共用播放 / 暂停 / 擦洗时钟。镜像操作仅复制另一手的相机空间动作，不镜像几何体或修改模型安装参数。

core/model/preset/firstPersonWeaponAnimation.ts 提供双轨采样；firstPersonWeaponExamples.ts 提供右手横斩、双持交替斩、双持交叉斩、单发后坐、三连发与双枪交替射击六种可编辑示例。新增五种示例已收录 config/firstPersonWeaponPresets.json。应用示例替换整套武器和动画配置；读取 config 则恢复用户保存版本。枪械示例只定义武器运动，不生成弹丸、命中判定或音效。

验证：node --experimental-strip-types --test core/model/preset/firstPersonWeaponPreset.test.ts；Python test_weapon_preset_schema.py 验证 v1/v2 及双轨非法数据，test_weapon_presets.py 验证开发接口往返与拒绝写入。

## 2026-09-09：第一人称武器安装预设（v1 历史）

`core/model/preset/firstPersonWeaponPreset.ts` 定义 v1/v2/v3 武器预设、旧点位到语义体的迁移与严格校验，`firstPersonWeaponPresetApi.ts` 通过统一 configLoader 读取 `config/firstPersonWeaponPresets.json`。开发态优先使用当前 Vite 服务的同源 `/api/first-person-weapon-presets` GET/PUT，独立 Python 服务作为兼容后备；两端均校验完整预设后原子替换文件。保存内容包含每手代理体、持握体、攻击体、发射端、模型路径、安装缩放、相对位置、相对旋转和关键帧。Vite 对该文件写回禁用热重载，保存后保留草稿与时间轴状态。正式构建只读并支持 JSON 导出。通用 `modelShakePresets.json` 与其 API 保持独立。

`labs/standalone/model-shake-lab/` 节点链为相机/工作台根 → 动画姿态（挂载坐标系）→ 模型安装变换 → createModelEntity() 标准化实体，同时为代理体、持握体、攻击体和发射端保留稳定的 Gizmo 变换节点。代理体 Debug 是动画节点下的独立子树，不缩放模型。+Z 为前、+Y 为上；原点是动画枢轴，各语义体保留独立局部位置与旋转，不自动改变枢轴。盒体、枪械组合盒、圆柱、胶囊和椭球尺寸、中心及旋转可编辑。预设保存一个模型资源路径、安装变换、代理体及动画；不同模型可另存为不同 Key。项目规范化参数不进入该文件，不再自动包围盒居中或二次缩放。旧浏览器草稿/无持久资源路径的本地 GLB 不自动迁移。

## 2026-09-08：Dungeon Map Canvas 静态底图与选择层分离

`core/ui/DungeonMapCanvas.tsx` 现在使用两张尺寸一致的高 DPI Canvas：底层只绘制地图背景、格子、坐标、单格边、公用边、公用点、SVG 素材和 Entity 染色；上层保持透明，只绘制当前选择高亮。选区变化只清理并重绘选择层，不再重新扫描地图或重绘/重新混合素材；地图、尺寸、图案或显示参数变化时才更新底图。两层继续共享同一套几何参数、视觉边解析和 DOM 指针交互层，因此命中、框选、右键取消和循环拓扑语义不变。Canvas 像素尺寸没有变化时不会重新分配位图，只清理选择层。

这一分层以增加一张同尺寸透明位图的显存占用，换取大选区编辑时稳定得多的更新成本。拖拽框仍使用轻量 DOM 覆盖层并由 `requestAnimationFrame` 合并；选区紧凑存储、空间索引和 Worker 仍属于后续阶段。

## 2026-09-08：Dungeon Map Canvas 大选区第一阶段止卡优化

`labs/standalone/dungeon-map-canvas-lab/` 的选区派生数据现在按地图与选区缓存：公用边、公用点通过 ID 索引常数时间定位，选区计数、容器去重和批量 Entity / Component 分析不再在同一次渲染中重复扫描。Entity / Component 面板折叠时暂停其批量兼容性分析；选中对象列表只渲染前 100 项，但全部项目仍参与批量操作与导出。选中对象 JSON 在对应面板展开时或用户实际复制、下载时才序列化；超过 500 个真实数据容器时，无论面板此前是否展开，当前大选区首帧都会直接阻止序列化并强制折叠，只有用户确认后才生成完整 JSON。生成结果会为当前选区保留，折叠后再次展开直接复用、不再警告；选区目标变化后才需要重新确认。

`DungeonMapCanvas` 使用 `React.memo` 隔离左侧面板的无关更新，并为公用边、公用点选择绘制复用索引。`core/entity/batch-edit.ts` 的 Component 编辑定义查询只计算一次兼容分组，不再对每个 Component 定义重复全量分组；5000 个 Entity 的回归用例保护批量分析结果。此阶段不改变选区数据格式、选择语义、保存协议和画布视觉结果；选区紧凑存储与 Worker 仍留给后续阶段。

## 2026-09-08：Entity Lab 颜色与地图 SVG 染色规范

所有 `EntityTypeDefinition` 现在必须声明 `labAppearance.color`，由 Entity Type Registry 校验为六位十六进制颜色；该颜色只为 Lab、Debug 和编辑器提供稳定的 Entity 类型身份，不改变正式游戏渲染语义。现有地图、格子、单格边、公用边、公用点、阻碍、入口、出口和出生点类型均已配置不同颜色。

地牢地图可染色 SVG 使用 `data-tint-schema="dungeon-map-v1"` 声明规范版本，并以 `data-tint-role="base|primary|highlight|outline"` 标注由 Entity 颜色派生的图元；未标注图元保留素材原色，原有 `fill/stroke` 继续作为不支持染色时的默认表现。当前地图 Canvas 默认选择的“极简套装”五类素材已完成标注，完整约定记录在 `public/resources/dungeon-map/SVG_TINTING.md`。

`core/ui/dungeon-map-svg-tint/` 负责从 Entity 容器解析唯一类型颜色、在线性 RGB 中生成稳定混色，并按“SVG URL + 混合色”在页面内存维护有上限的染色图片缓存；规范 SVG 根据角色将混合色柔和叠入原始暗底、主色、高光和轮廓，非规范素材安全回退原图。只有 `legacy-data` 的 tile / tile-edge / shared-edge / shared-point 基础结构 Entity 不算需要高亮的业务数据；结构 Entity 挂载正式 Component 或容器含入口、出口、阻碍等业务 Entity 时才着色。`DungeonMapCanvas` 对格子、单格边、公用边和公用点预热并复用染色结果，不再额外绘制色条；`dungeon-map-canvas-lab` 从 Entity Registry 传入颜色表并自动生成图例。缓存是可重建的渲染派生物，不进入 LabState、存档或磁盘。

`DungeonMapCanvas` 的素材渲染模式为 `canvas | svg`，默认 `canvas`：Canvas 模式完全跳过 SVG 加载与染色缓存，直接使用程序化格子、边和点，并只对真正的业务 Entity 应用颜色；SVG 模式保留当前素材选择并启用上述规范染色。单格边的实际绘制、SVG 素材裁剪和选择高亮统一复用同一条梯形路径，四个方向共享外角与内角，三段式只负责素材拉伸、不再决定边的几何；`public/resources/dungeon-map/edges/` 中的默认单格边 SVG 已统一为覆盖完整 viewBox 的矩形材质条，不再内置透明梯形。地图 Canvas Lab 在“地图图案”面板提供两种模式切换，切换不会清空已选素材。

## 2026-09-06：Dungeon Exit 三层边与受阻移动触发

`core/map/dungeonMap.ts` 现在可以分别解析一次跨格移动接触的离开侧单向边、进入侧单向边和对应公用边，同时保留原有“公用边接管通行判定”的有效边 API。`core/dungeon-transition/` 不再从权威有效边反推容器类型：`enter` 会独立检查目标格子及三层边数据，`interact` 会独立检查当前位置格子、面前单向边和面前公用边，`move-attempt` 则只在移动被地图边界或阻碍拒绝时检查玩家撞向的离开侧单向边与公用边；同一 Entity/Component 被多层重复引用时去重，不同出口同时命中时仍报告配置冲突。循环地图接缝使用同一套解析。

出口触发配置已从单值 `activation` 升级为可组合的 `triggers` 数组，支持 `enter / interact / move-attempt` 任意组合。`enter` 只处理成功移动，`interact` 处理当前位置或面前出口的 E 键交互，`move-attempt` 只处理被地图边界或正式阻碍拒绝的移动意图；命中后在撞墙动画创建前由传送模块接管，不伪造“移动完成”。旧版 `activation: enter / interact / both` 仍可读取和迁移。

传送 Debug 继续使用绿色、粉色、橙色和紫色区分入口、格子出口、单向边出口和公用边出口，并用 `AUTO / E / PUSH / ALL` 或组合标签区分触发方式；包含 `PUSH` 的出口使用更粗边框。出口上方只显示紧凑触发标签，目标地图和入口保留在面板 Debug JSON，避免远处多个长标签互相遮挡。

## 2026-09-06：Dungeon Map Canvas 整行 / 整列结构编辑

`core/map/dungeonMap.structureEdit.ts` 提供不修改输入地图的整行、整列插入与删除函数。操作会重建合法矩形拓扑，迁移仍然存在的格子、单向边、公用边、公用点、Marker 与格子挂载的 Spawn；新出现或因接缝变化而无法保持原语义的空间容器使用编辑器默认的地板 / 开放边数据。删除含玩家 Spawn 的行或列会按孤儿规则清理出生点，入口、出口、阻碍、Marker 等被移除或接缝 Entity 被重建时会返回影响摘要。

`core/ui/DungeonMapCanvas.tsx` 将拖拽框交互独立于 Canvas 绘制：指针移动只修改拖拽引用，并经 `requestAnimationFrame` 合并更新轻量 DOM 覆盖框，不再触发 React 更新或 Canvas 重绘；松开后仍按原规则计算并提交选择结果。随后加入的 Canvas 分层为已提交选择单独分配透明高亮层，详见最新渲染记录。

`labs/standalone/dungeon-map-canvas-lab/` 新增“地图结构”面板，可按 Canvas 当前选中坐标在上 / 下插入或删除整行，在左 / 右插入或删除整列；没有格子选择时可手动输入目标行列。修改只进入当前页面内存，继续由既有“保存全部地图预设”统一写入 config。地图预设面板新增“重新加载当前预设”，只从 config 重新获取当前 Key；检测到未保存修改时先确认，并清理当前编辑历史。此次没有为结构操作增加撤销 / 重做，也没有扩展运行时地图 Delta，因为尺寸与拓扑编辑属于预设创作而不是游戏运行态修改。

## 2026-09-06：Lab `createLabSwitch()` 页面偏好

`labs/kit/labUi.ts` 的 `createLabSwitch()` 支持可选 `preference`，统一复用按 Lab 页面路径隔离的 `LabUi` 本地偏好，而不是由各模块直接访问 `localStorage`。非 Switch 二态 UI 通过同源的 `createBooleanPreference()` 接入；稳定 Key 在同一页面内不能重复。当前持久化入口/出口、阻碍、格子和玩家 Spawn Debug 显示，Camera 浮动参数面板的显示与内部折叠，以及全局、玩家、摄像机三个键盘输入总开关。键盘优先级、处理后拦截、preventDefault、传送规则和移动规则没有纳入这一自动偏好。

恢复值在 Keyboard Router 消费者注册前生效，因此玩家与摄像机消费者第一次注册就使用正确的启用状态；全局键盘偏好则在 Host Keyboard Debug 面板创建时立即同步到 Router。“重置布局”只重置左侧面板折叠，不清除 Switch/Boolean 偏好。这些偏好不进入游戏存档，也不写入正式配置文件。

## 2026-09-06：DRPG 跨地图传送 Core 与组合 Lab

`core/dungeon-transition/` 定义地图无关的跨地图传送规则。`DungeonEntranceComponent` 只能位于格子的 `dungeon-entrance` Entity，`entranceId` 在单张地图内唯一并声明抵达朝向；`DungeonExitComponent` 只能位于格子、单向边或公用边的 `dungeon-exit` Entity，直接保存目标地图预设 Key、目标入口 ID 和可组合的 `triggers: ['enter' | 'interact' | 'move-attempt']`。v1 的 `activation: enter / interact / both` 仍可读取并可迁移。出口 Entity 自身 ID 即来源标识，不额外维护 `exitId`；多个出口允许引用同一个入口，入口不反向引用出口。

地图 Canvas 编辑器自动发现以上 Entity/Component 定义，并把传送结构校验并入保存前检查；组件字段支持多选勾选控件来编辑出口触发组合。Dungeon Libraries 在加载完整目录后校验跨地图引用；Dungeon Map Loader 在应用地图 Delta 后再次校验实际 live map，并在公开新地图引用前原子应用入口格子、世界位置、正式朝向和世界旋转，目标入口失效时保留原地图。`player-movement` 提供同步的受阻移动拦截服务，先无副作用预检边界与阻碍；`dungeon-transition` 依赖它并在阻挡动画前接管命中的 `move-attempt` 出口，未命中才保留原撞墙反馈。移动完成后仍匹配 `enter` 出口，E 键/按钮仍匹配 `interact` 出口；切换期间通过 Host Keyboard Router 输入锁暂停其他消费者。

`labs/composable/dungeon-transition-lab/` 独立组合地图选择、DRPG 第一人称相机和传送模块。传送面板可显示入口和出口 Debug 盒：入口使用缩小的格子盒，格子出口、单向边出口和公用边出口复用阻碍 Debug 的三类空间布局，并以不同颜色区分；标签使用 `AUTO / E / PUSH / ALL` 或组合文本标明触发方式，`PUSH` 的边框更粗。切图时盒子随新地图重建，关闭开关或销毁模块时释放。当前模块只发布 started/completed/failed 低频事件并执行逻辑切换，不创建淡入淡出、加载遮罩、镜头动画或音效；这些表现留给后续专门的传送表现 Lab。

`config/dungeonMapPresets/dungeon_map.json` 与 `dungeon_map_2.json` 保留一组命名为“验证出口”的近距离回归点。长廊出生点 `(1,0)` 北侧公用边提供 `interact + move-attempt`，长廊 `(1,2)` 南侧单向边与默认启用的阻碍组合验证 `move-attempt`；广场出生点 `(0,0)` 北侧公用边验证边界 `move-attempt`，广场 `(1,1)` 格子验证当前位置 `interact`。两张地图原有的格子、单向边和公用边出口继续用于验证 `enter` 与其他组合。修改这些预设后应同时运行单图结构校验和完整 Library 跨地图入口引用校验。

## 2026-09-05：DRPG 第一人称相机组合 Lab

`labs/composable/dungeon-first-person-camera-lab/` 是独立的组合式入口，不修改原 `dungeon-player-movement-lab`。页面只声明 `dungeon-config` 与 `dungeon-first-person-camera`，Host 通过后者对 `player-movement` 的依赖自动补齐地图、Runtime、Spawn、阻碍和格步移动链。

`labs/modules/dungeon/dungeon-first-person-camera/` 只读取 `DungeonMapLoaderReferences` 中的玩家连续世界位置和 `playerWorldRotationY`，通过 `CameraLabController.bindFirstPersonPose()` 驱动现有 Babylon `UniversalCamera`；它不注册键盘移动、不写玩家位置或朝向。相机姿态由“玩家正式朝向 + 水平观察偏移”和“基础俯仰角 + 垂直观察偏移”组成。Canvas 左键拖拽可在配置范围内自由观察，松开可选自动平滑回正，并提供手动平滑回正和立即回正；所有回正只清理相机观察偏移，不触发玩家转向。

## 2026-09-05：组合式 Lab Host 统一键盘与默认相机

`labs/kit/keyboard/` 已成为每个 `createLab()` 无条件加载的 Host 基础设施，与 Communication、Lab Execution、LabState 和 Viewport 同级，不作为 Catalog 中的可选 Lab Module。模块通过 `context.keyboard` 注册消费者，声明按键集合、启用状态、优先级、处理后拦截和浏览器默认行为；Router 按“优先级 → 稳定注册顺序”分发，编辑控件默认隔离业务按键。左侧内置 `Keyboard Input` Debug 面板显示当前焦点、按键、消费者所有权和最近路由路径；用户设置登记为可持久化的 `lab:host/keyboard-settings`。

逐键输入留在 Router 内同步分发，不占用 Communication 日志；全局启用、消费者设置和冲突变化才通过类型化 Communication 事件广播。`player-movement` 以默认优先级 75 接入仲裁器；面板可单独设置键盘启用、优先级、拦截和 preventDefault。

`createLab()` 同时创建 `LabActionDispatcher`，通过 `context.actions` 提供类型化的同步玩家动作。每个动作由一个模块注册处理函数，按键绑定、运行时 UI 和面板按钮提交同一个动作。主动交互、玩家移动与转向、玩家视角切换及对话继续、选择、取消已接入。对话、传送和存读档复用 Host 输入锁，动作必须被所有活动锁放行。移动模块继续维护长按与缓冲，键盘失去所有权时清空。「系统诊断 → 玩家动作」默认折叠，显示当前 Lab 注册、输入锁和最近动作结果。自动踏格、碰撞与变量触发仍走运行时事件。

`labs/modules/shared/input-hints/` 是地牢交互和对话测试 Lab 可选的「操作提示」模块。它读取键盘消费者声明的动作关联、当前键位所有权和已注册的动作，按输入锁过滤后绑定到 `input_hints_default` UI 预设。键位调整、对白选项变化及按下状态会更新提示，覆盖层透传输入。UI Layout Lab 可编辑位置、颜色和图标尺寸。预制件从 `public/resources/` 下 Ansdor 的 16×16 键盘和手柄图集取图，手柄图标目前用于编辑预览。

「操作提示」面板和预制件属性提供「仅显示文字和图标」与「文字垂直对齐」。移动键位声明 `keyLayout: 'directional'`，WASD 与方向键各显示成两行，失去所有权的键保留空位。说明文字可对齐顶部键帽、中间或底部键帽。默认预设贴底显示，按当前提示内容使用一行或两行键帽高度。

`labs/kit/camera/` 现在为所有组合式 Lab 创建默认 Camera System。它从 Host 初始 ArcRotateCamera 的真实参数和姿态建立 `cameraLabController`，左侧 `Camera` 系统面板可打开已有浮动相机参数面板，并控制鼠标/滚轮与相机键盘消费者。环绕、第一人称、无人机使用 Babylon 原生相机输入，锁定平面保留项目控制；相机键盘默认关闭、优先级 50。Router 在内部决定低优先级分发和 DOM 拦截，同时允许获准的原生相机输入继续到 Babylon。可交互 Viewport Layer 会临时暂停相机输入，关闭后恢复用户选择。

`LabUi` 统一持久化左侧面板的折叠状态和显式声明的 Boolean 偏好，存储作用域按 Lab 页面路径隔离，不进入 LabState 游戏/实验 Snapshot。`addPanel()` 支持声明 `defaultCollapsed`，本地已保存状态拥有更高优先级；`createLabSwitch()` 可通过稳定 Key 选择绑定同一偏好存储，非 Switch 二态 UI 使用 `createBooleanPreference()`。当前持久化入口/出口 Debug 盒、阻碍 Debug 盒、地牢格子 Debug、玩家 Spawn Debug、Camera 浮动参数面板的显示与内部折叠，以及全局、玩家和摄像机键盘输入总开关；传送、移动规则和键盘高级参数不自动保存。左侧顶部提供全部展开、全部折叠和重置布局，其中重置布局只影响左侧面板折叠。Keyboard Input 的默认收起状态已从私有 DOM 操作迁移到这一公共接口。

## 2026-09-04：组合式 Lab 两阶段启动契约

`labs/kit/execution-plan/` 将组合式 Lab 的依赖解析提取为纯 `LabExecutionPlan`。页面仍只声明顶层 Module ID；Host 自动补齐间接依赖、菱形去重、检查 Catalog Key、缺失依赖、重复依赖和精确循环路径，并计算 `depth`。执行顺序先按 depth、再按首次发现顺序稳定排列；`setupOrder / startOrder` 使用该顺序，`disposeOrder` 自动反转，不接受手写 order。

组合式 Lab 固定执行“生成并校验计划 → 全部 `setup()` → 恢复 LabState/afterRestore → 全部 `start()` → ready → 反向 `dispose()`”。内置 `Lab Execution` 面板显示直接声明/自动依赖、depth、依赖列表、实时生命周期状态及 setup/start 耗时。初始化错误会附带失败阶段和从页面模块到失败模块的依赖链；已经 setup 的模块仍按计划倒序回滚，单个清理错误不会阻止后续清理。

`LabServiceRegistry` 现在为每个模块创建所有权作用域并感知生命周期阶段。Service 只能在 owner 的 setup 阶段首次注册稳定引用；模块只能读取自己或依赖链所有者的 Service，也不能删除其他模块的 Service。这样延迟注册、重复 Key 和漏写 dependencies 会在靠近根因的位置直接失败。

`dungeon-libraries` 已改为在 setup 注册 `DungeonLabLibrariesReference`，并同时把该引用登记到 LabState 供 Debug；异步配置加载仍留在 start。`dungeon-map-loader` 在 setup 获取并长期持有 Reference，只在切换地图时调用 `require()` 读取已提交的库。该契约覆盖目前全部五个组合式 Dungeon Lab，修复 Loader setup 早于 Libraries start 时出现的 `dungeon:libraries 尚未注册`。

## 2026-09-04：Runtime 更名并重构为 LabState

旧 `core/runtime/` 与 `RuntimeDataStore` 已删除。组合式 Lab 现在由 `createLab()` 创建唯一的 `context.labState`；它不是业务状态的中转 Store，而是模块活数据引用的登记中心。每个 Lab Module 自己创建、持有并直接高频访问数据，同时把同一个引用注册给 LabState。原地更新可按需 `markChanged()` 刷新 Debug，整体替换引用必须通过 Registration 的 `replace()` 同步登记。

`labs/kit/lab-state/` 提供引用注册、统一只读 Debug 视图、带模块/数据版本的 JSON Snapshot、全量预校验和原地恢复。`createLab({ initialState })` 在所有模块完成 setup 后、执行 start 前恢复存档；异步 `afterRestore` 在全部引用恢复后重建派生资源。LabState 面板是每个组合式 Lab 的内置系统面板，支持查看、复制、导出和导入存档；运行中导入后 Loader 会重新装载当前地图，使 Delta 与动态状态立即反映到活场景。不可持久化的场景引用只能进入 Debug，不会写入 Snapshot。

`dungeon-map-loader` 当前登记三项数据：组合后的地牢引用仅供 Debug；地图结构 Delta Store 与按地图 Key 保存的 `DungeonRuntimeSaveState` 可持久化。生成 Snapshot 前会先结算当前地图 Delta 和动态 Runtime，从而保证切换地图或保存整个 Lab 时不会漏掉当前活场景的变化。

`core/game-time/` 已退回纯 Core 状态控制器：模块直接持有 `GameTimeState`，Core 不再知道 LabState、UI 或生命周期。未来组合式时间模块应由自己的 Lab Module 适配器注册这一个状态引用。

## 2026-09-04：Dungeon Map Loader 管理地图 Delta

`labs/modules/dungeon/dungeon-map-loader/dungeonMapLoader.deltaStore.ts` 按地图预设 Key 在 Loader 内存中保存 `DungeonMapDefinitionRefsDelta`。地图基础预设始终只读；首次进入时克隆为独立 `liveMap`，再次进入时执行“基础地图 + 已保存 Delta → liveMap”。Scene、Spawn、DungeonRuntime、Obstacle 和 `LoadedDungeonReferences.map` 全部使用该 liveMap。

切出地图时 Loader 先计算并保存地图结构 Delta，再单独保存 `DungeonRuntimeSaveState`；切回时先恢复地图 Delta，再恢复玩家位置、朝向和阻碍启停状态。两类数据不会混合。无结构变化时对应 Delta 会被删除；基础指纹不匹配或尺寸/拓扑发生不可表示的变化时继续拒绝应用或切换，不静默丢弃。

Loader 面板显示当前地图即时 Delta、已经保存 Delta 的地图 Key 和完整稀疏数据，并提供“结算并刷新当前地图 Delta”按钮。其他地图修改模块可以请求 `dungeon.map-delta.commit` 主动结算，调试模块可以通过 `dungeon.map-deltas.get` 获取只读快照；即使没有主动请求，地图切换和 Loader 销毁也会自动结算。

## 2026-09-04：Lab Module 独立目录

`labs/modules/dungeon/` 下每个可独立引用的模块均拥有与 Module ID 对应的独立目录和公开 `index.ts`；目录内部暂时保留原 `.labModule.ts` 文件名。Dungeon catalog 只从各模块目录入口导入，页面继续只引用总 catalog。共享的 `viewport-layers` 同样完成目录化。

原集中式 `dungeonLab.types.ts` 已删除。地图目录协议及 Libraries 服务 Key 归 `dungeon-libraries/dungeonLibraries.protocol.ts`；地图切换、地图与 Runtime 变化、Runtime commit 和存档查询归 `dungeon-map-loader/dungeonMapLoader.protocol.ts`；Loader 的活引用与对应服务 Key 归 `dungeon-map-loader/dungeonMapLoader.references.ts`。消费者直接导入所有者文件，各模块目录的 `index.ts` 统一公开本模块 API。

`dungeon-map-loader` 通过 `dungeonMapLoader.references.ts` 注册唯一、稳定、只读的 `DungeonMapLoaderReferences`。Loader 在地图完全装载成功后原子替换 `current`，一次提交 map、scene binding、spawn、runtime 和 obstacles；各消费模块只在 `setup()` 时从 Service Registry 获取一次 Reader，后续直接读取该引用。Babylon 场景实例仍是 Loader 私有生命周期资源。阻碍 Debug 盒布局已从 `core/dungeon-obstacle` 移至 `labs/modules/dungeon/dungeon-obstacle/`，Core 只保留正式阻碍规则。

`labs/modules/coreLabBoundary.test.ts` 保护当前参与组合式 Dungeon Lab 的 Core 依赖，禁止其反向导入 Lab、访问 Lab 通信/服务/UI、直接操作 DOM，或自行注册 LabState；`core/dungeon-runtime` 自身的运行态数据与更新逻辑继续保留。

## 2026-09-03：移除 World 抽象与兼容运行时

`WorldPreset`、`WorldRuntime`、旧 `GameRuntime` 兼容层、World Loader Lab 与 World Preset Editor Lab 已删除。组合式 Lab 本身负责选择模块和初始地图；`dungeon-map-loader` 直接持有当前地图、`DungeonRuntime`、Spawn 与按地图 Key 保存的 `DungeonRuntimeSaveState`，并通过 `dungeon.runtime-save-states.get` 提供只读存档查询。

`dungeon-runtime-save-switching-lab` 现在直接使用 Dungeon 模块目录，不再经过 world/game 模块。正式应用若需要选择初始地图，应由应用入口或独立启动配置负责，不再引入 WorldPreset。

## 2026-09-03：删除 DungeonSession

`core/dungeon-session/`、`DungeonSession`、`DungeonSessionController` 与旧 session 事件已全部删除。

组合式 Lab 使用无 Session 返回值的 `dungeon-map-loader`：切换成功后原子提交包含 map、scene binding、spawn、runtime、obstacles 的只读引用快照，并发送轻量 `dungeon.map.changed`。Babylon 地图实例仅由 loader 内部持有和释放；地图切换仍使用 generation 丢弃过期异步结果。

## 2026-09-03：地图 Definition 引用数组稀疏 Delta 核心

`core/map/dungeonMap.delta.types.ts` 定义真正作用于地图数据的 `definition-refs-delta` v1。Delta 固定引用 `basePresetKey`、基础 Definition 数量和基础地图指纹，只保存新增 `dataDefinitions` 以及地图、格子、east/south/west/north 单格边引用数组的稀疏覆盖；缺失项继承基础地图，`null` 清除数据引用。公用边、公用点以稳定 ID 执行 remove/upsert，联通层和迁移期属性同样采用稀疏下标覆盖，markers/metadata 采用整段可选替换。

`applyDungeonMapDefinitionRefsDelta()` 在解码前合并紧凑引用数据，并拒绝基础 Key、Definition 数量或指纹不匹配的过期 Delta；`applyDungeonMapDelta()` 提供“完整地图 + 稀疏 Delta → 标准 DungeonMapData”的直接入口，且不修改任一输入。v1 有意禁止 Delta 改变地图 ID、尺寸和拓扑。`npm run test:dungeon-map-delta` 覆盖新增 Definition、格子覆盖、方向边清除、输入不可变与过期基础拒绝。Delta 已接入组合式 Dungeon Map Loader 的页面内存生命周期；尚未接入预设 Repository 的磁盘持久化或 Canvas Lab 的生成/保存界面。

## 2026-09-03：运行时存档退出 DungeonDelta 命名空间

原 `core/dungeon-delta/` 保存的是玩家位置、朝向和阻碍开关等动态运行态，不是“完整地图 + 稀疏差分”中的地图数据差分，现已整体改名为 `core/dungeon-runtime-save/`。公开类型为 `DungeonRuntimeSaveState`，由 `dungeon-map-loader` 按地图 Key 保存。`DungeonDelta`、`dungeonDeltas` 以及相关 create/apply API 均已移除，Delta 命名空间只用于真正能够生成修改后 `DungeonMapData` 的结构差分。

## 2026-09-03：地牢地图数据定义引用表

地图单文件现以 `definition-refs` v1 保存：地图、格子、四方向单格边、公用边和公用点的 `IEntityContainer` 内容统一进入 `dataDefinitions`，空间层只保存数字引用。方向数组固定为 `east / south / west / north`；Shared Edge 仍独立保存一侧或两侧端点，Shared Point 仍独立保存 positions 与格子角 sides，没有合并任何 DRPG 语义层。相同 Definition 的多次引用表示内容克隆，实例 Entity/Component ID 由空间容器 ID 与 localId 稳定生成。

`mapDataDefinitionRef` 是地图自身数据容器的显式引用，模块无需扫描空间层即可锁定地图数据。`core/map/dungeonMap.definition.ts` 负责旧完整对象与新定义格式的无损双向转换；Repository 读取后向现有 Core 提供完整语义视图，Dungeon Map Canvas 保存前编码回引用格式。`npm run migrate:dungeon-map-definitions` 可规范化目录内全部地图文件，`npm run test:dungeon-map-definition` 验证五个语义层、地图引用以及旧格式兼容。

## 2026-09-03：地牢地图预设按文件存储

`config/dungeonMapPresets/` 取代旧的单一 `dungeonMapPresets.json`。`index.json` 只保存地图 Key、名称和文件名，每张 `DungeonMapStoredPreset` 保存为独立 JSON；文件内地图当前使用上节所述 `definition-refs` 编码。`core/map/dungeonMapPresetRepository.ts` 统一执行“先目录、后地图文件”的读取，并保留一次组装完整运行时 Library 的兼容入口；开发 API 的集合 GET 返回目录、单 Key GET 返回一张地图、集合 PUT 将编辑器提交的 Library 拆写到独立文件。Chunk 仍是未来可选能力。

Vite 对地图目录内所有 JSON 写回禁用 HMR，并通过动态 `import.meta.glob` 将单地图文件作为按需模块收录进构建；`config/` 的构建复制仍保留。Vite 8 的旧 `handleHotUpdate` 不覆盖文件 create/delete，插件因此使用顺序为 `post` 的 `hotUpdate`，在内置 import-glob hook 之后清空地图目录的 HMR 模块，保存、新建或删除预设均不得刷新 Dungeon Map Canvas Lab。

## 2026-09-01：旧 Runtime Store（已于 2026-09-04 移除）

这一版中央值容器曾要求业务通过 Store 读写，并提供 game/world/dungeon/session Scope。它与当前“模块持有高频引用、LabState 旁路登记”的目标冲突，因此实现、Scope、数据定义和 `context.runtime` 接口已经完整删除，不保留兼容层。历史上的 `game-time` 注册式实现也已改成纯 Core 控制器。

## 2026-09-01：通用 Lab Viewport

`labs/kit/` 的右侧区域已由单一 Babylon.js Canvas 升级为 `LabViewportManager` 管理的通用 Viewport。Babylon Canvas 保持为底层；Lab Module 可通过 `context.viewport.openCanvasLayer()` 或 `openHtmlLayer()` 临时创建覆盖层，并选择覆盖 Babylon 的 `exclusive` 模式或透明叠加的 `overlay` 模式。

Viewport 统一负责 Layer 显隐、独占层切换、高清 Canvas 尺寸同步、Babylon 相机输入锁定以及可选的 Babylon 渲染暂停。Layer 生命周期仍归创建它的模块所有，必须随模块清理。`labs/composable/dungeon-runtime-save-switching-lab/` 已加入 `viewport-layers` 演示模块，可从左侧面板切换 Canvas 数据关系图、HTML 数据详情和 Babylon 场景。
## 2026-09-01：地图预设保存不重载编辑器

`labs/standalone/dungeon-map-canvas-lab/` 保存 `config/dungeonMapPresets/` 后继续使用当前 React 编辑状态，不重新读取预设。`vite.config.ts` 的 `shared-config-public-bridge.hotUpdate` post hook 对该目录内的变更返回空更新列表，避免配置写回触发 Vite HMR、重建整个地图编辑器界面。其他配置文件的热更新行为保持不变。
## 2026-09-01：地图加载器

`labs/modules/dungeon/dungeon-map-loader/dungeonMapLoader.labModule.ts` 组合已有 Core 能力，先从只读基础预设和 Loader Delta Store 创建独立 liveMap，再创建目标地图的场景实例、Binding、玩家出生点、`DungeonRuntime` 和阻碍 Binding，并恢复自己维护的 `DungeonRuntimeSaveState`。只有完整加载成功且仍是最新 generation 时才原子提交当前引用。

旧的 `map-requested → scene-ready → spawn-ready → runtime-ready → obstacles-ready` 级联事件已经移除。所有地图 Debug、出生点、Runtime、阻碍和玩家移动 Lab 统一消费 `dungeon:map-changed`，再读取稳定 `DungeonMapLoaderReferences.current`。旧 Babylon 地图实例在新地图消费者完成重建后释放；过期的异步装载结果会立即释放且不会提交。
## 2026-09-01：地牢运行时存档

`core/dungeon-runtime-save/` 只保存玩家格子位置、朝向与阻碍状态等动态存档。`createDungeonRuntime()` 直接从预设的 `activeByDefault` 建立完整阻碍状态，Lab 不再负责初始化。切换地牢时先保存旧地牢的动态运行态，再从目标预设创建全新 Runtime 并恢复已有存档；该过程不修改地图数据。

旧 `tools/world-runtime-lab/` 已移除；`labs/composable/dungeon-runtime-save-switching-lab/` 用于人工验证地牢 A → B → A 的运行态恢复。

## 2026-08-31：地牢 Core 与可组合 Lab

地牢功能已按“正式规则在 `core/`、测试装配在 `labs/modules/`、页面只声明顶层模块”拆分。`core/dungeon-player-spawn/`、`core/dungeon-obstacle/`、`core/dungeon-player-movement/` 均为可脱离 Lab 使用的正式能力；对应 Lab Module 只负责面板、事件衔接和 Babylon.js Debug 可视化。

`labs/kit/` 提供统一 Lab Host。Host 根据模块的 `dependencies` 做拓扑排序、自动补齐和去重，共享一个 Engine、Scene、Camera、事件总线、服务注册表和面板容器，并按逆初始化顺序释放模块。具体 Lab 不得从另一个 Lab 目录复制或导入实现。

当前 Dungeon Lab 与 Dungeon Runtime Save Switching Lab 使用组合式入口：页面声明顶层模块，Host 自动展开 Dungeon 依赖；普通 Dungeon Lab 通过 `dungeon-config` 决定初始地图。

截至本次更新，源码中有以下六个页面使用 `labs/kit` 和组合模块；其他 Monster、Sprite、Model、Scene、UI Lab 尚未接入组合式框架：

| Lab 页面 | 入口声明的顶层模块 | Host 自动补齐的间接模块 |
| --- | --- | --- |
| `labs/composable/dungeon-scene-loader-lab/` | `dungeon-config`、`dungeon-grid-debug` | `dungeon-libraries`、`dungeon-map-loader` |
| `labs/composable/dungeon-player-spawn-lab/` | `dungeon-config`、`dungeon-grid-debug`、`player-spawn`、`dungeon-runtime` | `dungeon-libraries`、`dungeon-map-loader` |
| `labs/composable/dungeon-obstacle-lab/` | `dungeon-config`、`dungeon-grid-debug`、`dungeon-runtime`、`dungeon-obstacle` | `dungeon-libraries`、`dungeon-map-loader`、`player-spawn` |
| `labs/composable/dungeon-player-movement-lab/` | `dungeon-config`、`dungeon-runtime`、`player-movement` | `dungeon-libraries`、`dungeon-map-loader`、`dungeon-grid-debug`、`player-spawn`、`dungeon-obstacle` |
| `labs/composable/dungeon-first-person-camera-lab/` | `dungeon-config`、`dungeon-first-person-camera` | `player-movement` 及其地牢装载、Runtime、Spawn、阻碍依赖 |
| `labs/composable/dungeon-runtime-save-switching-lab/` | `dungeon-runtime-save-switch` | `dungeon-runtime`、`dungeon-obstacle`、`player-movement` 及其地牢装载依赖 |

这里的“使用”分为两层：页面负责调用 `createLab()` 并选择顶层模块；`labs/modules/dungeon/` 使用 `lab-kit` 提供的模块契约、UI 控件、类型化通信和服务注册表。

## 2026-08-28：离线资源路径与只读构建

`core/resources/appAssetUrl.ts` 是 `public/` 静态资源地址的统一入口。`resolveAppAssetUrl()` 接受 `/resources/a.png`、`resources/a.png`、`public/resources/a.png` 等写法，开发期解析到站点根，正式构建解析到相对打包根的地址；`resolvePublicResourceUrl()` 会额外补齐 `resources/` 前缀。完整 URL（http、data、blob）原样透传，函数是幂等的，可以安全套在旧的 `encodeURI('/' + path)` 结果上。

打包根目录由 `import.meta.url` 字符串截取得到，不能写成 `new URL('../', import.meta.url)`——打包器会把这种写法当成静态资源引用并在构建期解析成错误地址。

`core/resources/resourceManifest.ts` 提供 `loadModelAssetManifest()` 和 `readBundledResourceAssetPaths()`。资源清单由 `vite.config.ts` 的虚拟模块在构建期扫描 `public/resources` 生成；Lab 不应再通过 `import.meta.glob('/public/**')` 导入 public 文件。模型在开发环境仍优先读取开发 API 以获取最新目录。

所有 HTML 入口不得包含 `<base href="/">`，导航链接必须使用相对路径，否则 `file://` 下 Vite 生成的相对资源地址会落到磁盘根目录。

`core/config/configWriteAccess.ts` 提供 `isConfigWritable()`、`CONFIG_READ_ONLY_MESSAGE` 和 `downloadConfigJson()`。正式构建里保存按钮应降级为导出 JSON 或直接禁用，不允许发起写回请求。

`npm run verify:file` 会用 Electron 以 `file://` 逐个打开 `dist/` 中的 HTML，收集控制台报错与失败请求；改动资源路径后应当运行它。当前 46 个页面全部通过。

`monster-2d-lab`、`pop-number-lab`、`burst-capsule-lab`、`battle-lab`、`db-game-selfstatus-lab`、`battle-skill-slots-lab`、`target-link-lab` 已补进构建入口，此前它们在根 `index.html` 里是死链。根导航列出的每个 Lab 都必须同时存在于 `build.rollupOptions.input`。

`monster-2d-lab`、`burst-capsule-lab`、`pop-number-lab`、`battle-lab`、`db-game-selfstatus-lab`、`battle-skill-slots-lab`、`target-link-lab` 原先被根 `index.html` 链接但不在构建入口里，打包版是死链，现已全部加入 `build.rollupOptions.input`。根导航新增链接时必须同步添加构建入口。

`config/spriteAnchorPresets.json` 里指向 `优势.png`、`img_4761.png` 的历史条目已清理——这两个文件在 `public/resources/` 中并不存在。battle-lab 的默认技能图标同样指向了未入库的 `Identity Skill Icons/`、`Skill Border Assets/` 目录，已改为现存资源。新增默认资源路径前先确认文件真实存在。

## 2026-08-28：配置读取与开发写回解耦

`core/config/configLoader.ts` 是 JSON 配置的统一只读入口。它通过 `import.meta.glob('../../config/*.json', { eager: true })` 在构建时将 `config/*.json` 收录进应用，因此 Electron 正式构建从 `file://` 启动时不需要 Python/Vite 服务，也不再对 `/config/*.json` 发起网络请求。`loadConfig()` 接受可选的开发 API：开发环境优先读取 API 的最新数据，接口不可用时回退到构建时配置；`loadConfigFromUrl()` 用于迁移旧的 `/config/name.json` 调用。

Vite 开发中间件只直接响应普通 `/config/*.json` 资源请求；带 `?import` 的 JSON 模块请求必须交回 Vite JSON 插件转换，禁止直接返回 `application/json`，否则浏览器会因模块 MIME 不匹配拒绝加载。

`core/network/devServerPortResolver.ts` 在非开发构建中会立即拒绝连接，禁止正式应用扫描 `127.0.0.1:4550-4600`。Python API 只负责 Lab 开发期保存和热读取；正式构建中的配置是只读快照，修改 JSON 后必须重新打包才能进入应用。

## 2026-08-23：统一平面精灵渲染表面

`core/sprite/render/spriteVisualSurface.ts` 现在定义稳定的 `SpriteVisualSurface`、`SpriteVisualEffectState` 和 `SpriteVisualSurfaceFactory` 边界。怪物、感叹号、特殊状态、数字及普通 atlas 平面只声明 `role` 并更新条纹、进度遮罩、分层遮罩、消散和颜色覆盖等视觉状态，不直接依赖 uniform、Shader Module 或 Recipe。

`createAtlasSpritePlane()` 默认只加载轻量标准材质表面，避免普通数字、状态和工具页被迫引入完整 Shader 依赖。`createProfiledSpriteVisualSurface.ts` 是组合 Shader 适配器：`monster-layer`、`exclamation-mark`、`effect-preview` 使用组合效果后端，其余角色保持标准材质。`MonsterVisualManager` 支持注入 `spriteSurfaceFactory`，同一工厂会向怪物图层、感叹号、特殊状态和数字向下传递；未注入时各创建器使用与原行为一致的默认后端。

消散公共状态已移到 `core/sprite/dissolve/spriteDissolve.types.ts`。Shader 的 `noiseErode.module.ts` 只消费该契约并保留旧类型别名，不再成为怪物/效果运行时的类型所有者。

## 2026-08-23：消散能力开关与 Shader 子模块

`SpriteAshPreset` 现在包含方向场、径向场、冰晶、旋涡、虚空拉扯、Domain Warp、3D 飘散、3D 顶点变形、燃烧边缘、焦化、残留和 Shader 灰烬尾迹十二个运行时开关。旧 JSON 缺少这些字段时由 `normalizeSpriteAshPreset()` 按开启处理，保持原有效果。

`noiseErodeModule` 保留公共场上下文；方向、径向、冰晶、旋涡、Domain Warp、虚空、顶点飘散、顶点变形、边缘、焦化、残留、灰烬尾迹与最终输出均作为能力模块拼接。每个能力模块通过 `runtimeToggles` 自行注册 enabled uniform，材质控制器遍历 Recipe 自动绑定开关。Monster 仍在创建材质时固定完整 Recipe，播放死亡效果时只更新 uniform，不重建或切换材质。

## 2026-08-21：精灵消散系统统一

本轮重构已经取消“精灵 Lab 使用独立 Shader、怪物使用 Recipe Shader”的双实现。当前统一关系如下：

```text
spriteAshPresets.json / monsterDissolvePresets.json
  -> normalizeSpriteAshPreset()
  -> createSpriteNoiseErodeOptions()
  -> createSpriteEffectMaterial()
  -> stripedSpriteRecipe
  -> noiseErodeModule
  -> mySprite* Shader Chunks
```

- `core/sprite/shader/chunks/`：存放可复用 GLSL Chunk；注册到 `Effect.IncludesShadersStore` 的名称必须使用 `mySprite` 项目前缀，禁止占用 Babylon.js 内置 include 名称。
- `core/sprite/shader/modules/noiseErode.module.ts`：唯一的通用连续消散场实现，负责方向场、径向/虚空场、冰晶结构、噪声结构、边缘、焦化、残留和 3D 顶点变形。
- `core/sprite/shader/recipes/stripedSprite.recipe.ts`：怪物基础材质常驻包含 `noiseErodeModule`；死亡瞬间只更新 uniform，不创建或切换 Shader Recipe。
- `core/sprite/render/createSpriteEffectMaterial.ts`：精灵和怪物共用的材质控制器，负责 Recipe 编译、缓存和 uniform 更新。
- `core/sprite/dissolve/createSpriteNoiseErodeOptions.ts`：`SpriteAshPreset` 到 `noiseErodeModule` 参数的公共转换入口。新增消散参数时应优先更新此处，避免两个 Lab 再次产生参数映射差异。
- `core/sprite/ash/createSpriteAshEffect.ts`：精灵消散 Lab 的预览控制器；现已改用 `createSpriteEffectMaterial + noiseErodeModule`，不再创建独立的 `spriteNoiseErodeShader` 材质。
- `core/sprite/ash/createSpriteDissolveParticles.ts`：消散边缘粒子运行时。碎片、余烬、像素块等离散动态由粒子负责，不再由网格碎裂 Shader 模拟。
- `labs/standalone/sprite-dissolve-effect-lab/`：编辑并保存通用精灵消散预设，使用单层精灵验证效果。
- `labs/standalone/monster-dissolve-effect-lab/`：编辑并保存怪物专属消散预设，使用怪物多图层材质验证效果。
- `labs/standalone/monster-knockback-lab/`：只负责旋转击飞、落地和淡出等怪物死亡运动。

消散网格细分的项目默认值已从 `72×72` 调整为 `12×12`，并同步迁移 `spriteAshPresets.json`、`monsterDissolvePresets.json`、精灵预览网格和怪物分层网格。`vertexSubdivisions` 仍可由预设单独覆盖；只有确实需要更细腻的 3D 顶点变形时才建议提高。

兼容目录 `core/sprite/ash/shaders/` 目前仍保留旧独立 Shader 源码，但精灵消散 Lab 和怪物主流程均不应再从该目录创建材质。后续确认无外部调用后可单独清理。

> 用途：供维护者和后续 Codex 对话快速定位代码。进行全局搜索或架构修改前，先阅读本文件。
>
> 实际 Git 根目录：`D:/WebProjects/babylonjsBetter/babylonjsBetter`。外层还有一个同名工作区目录，不是仓库根目录。

## 1. 项目定位

这是一个以 Babylon.js 为主要 3D 渲染层、React/TypeScript 为主要 UI 技术的多入口实验与游戏项目。

- `apps/`：可运行应用。
- `core/`：应用和实验室共享的无页面核心能力。
- `labs/`：普通与组合式实验室、Lab 基础设施和可复用模块。
- `tools/`：独立资源编辑器、编辑定义和公共工具组件。
- `config/`：构建时收录进应用、开发期可由 Node.js 或 Python 服务写回的 JSON 配置源文件。
- `public/resources/`：图片、模型、图集等原始资源。
- `python/server.py`：开发期配置读写 API。
- `nodejs/server.mjs`：本地开发 API。Vite 将处理器挂载到网页同一个端口，独立入口仍使用 4550–4600。单文件配置、分文件预设、Lab 配置、图片资源分别由相邻的路由模块管理，配置规则在 `nodejs/validation/`。
- `electron/`、`runtime/`：桌面壳与 Web/Electron 桥接。

主要依赖：Babylon.js 9、React 19、Vite 8、TypeScript 6、Zustand。

## 2. 启动与验证

在仓库根目录运行：

```text
npm run dev
npm run build
npm run lint
npm run electron:dev
```

- Vite 的固定开发端口由 `vite.config.ts` 配置，Electron 默认等待 `http://localhost:1184/apps/mainGame/index.html`。
- `npm run dev` 和 `npm run electron:dev` 自动提供 Node.js 配置及存档 API。页面通过同源请求读写 JSON。独立联调可运行 `npm run backend:node`，旧 Python 配置接口仍可通过 `python python/server.py` 单独启动。
- Node.js 开发后端验证用 `npm run test:backend:node`，启动参数和文件权限范围见 `nodejs/README.md`。Electron 的运行时存档仍使用桌面桥接。
- 只读预览统一使用 `core/config`，禁止新增直接 `fetch('/config/*.json')`；写回仍使用开发 API。
- 静态资源统一使用 `core/resources`，禁止新增以 `/resources/`、`/` 开头的运行时 URL 字面量。
- 构建产物需通过 `npm run verify:file` 在 `file://` 下自检。
- 当前全项目 TypeScript 检查存在历史错误；修改时至少执行目标文件的语法/Lint 检查和 `git diff --check`。

## 3. 顶层目录

| 目录 | 职责 |
| --- | --- |
| `apps/mainGame/` | 主游戏 React 入口 |
| `apps/desktopPet/` | 桌面宠物 React 入口 |
| `core/` | 渲染、实体、配置规范化、运动、UI 等共享能力 |
| `labs/standalone/` | 独立实现的普通 Lab 页面 |
| `labs/composable/` | 使用 createLab 和模块目录装配的组合式 Lab 页面 |
| `labs/kit/` | Lab Host、通信、共享内存和调试基础设施 |
| `labs/modules/` | 按领域组织的可复用 Lab 模块 |
| `tools/` | 独立资源编辑器、编辑定义和公共工具组件 |
| `config/` | 静态配置库，开发模式下可经 API 写回 |
| `public/resources/` | 怪物图片、模型、贴图和其他资源 |
| `python/` | 开发服务器和辅助脚本 |
| `electron/` | Electron 主进程与 preload |
| `runtime/` | Web/Electron 运行时桥接 |
| `scene/` | 较早期的场景入口；新共享场景优先放 `core/scene/` |
| `test/` | 独立历史视觉测试页面 |
| `dist/` | 构建产物，不作为源码修改入口 |

`cameraController/`、`chain/`、`event/`、`hooks/`、`input/`、`rhythm/`、`trackers/`、`vfx/` 主要是较早期或业务侧模块。新增通用能力优先判断是否应进入 `core/`。原 `clash/` 已迁至 `labs/standalone/clash-lab/`，用作战斗逻辑实验页面。

## 4. Core 模块地图

### 怪物视觉

| 路径 | 职责 |
| --- | --- |
| `core/monster/types/monster.types.ts` | 怪物显示、图层、条纹配置类型 |
| `core/monster/config/monsterConfig.ts` | 默认值、规范化、兼容旧配置 |
| `core/monster/resource/monsterResources.ts` | 资源路径规范化与扫描结果整理 |
| `core/monster/api/monsterApi.ts` | 怪物显示与条纹配置 API |
| `core/monster/render/createLayeredMonster.ts` | 创建四层 Babylon 怪物，应用显示配置与条纹材质 |
| `core/monster/visual/MonsterVisualManager.ts` | 怪物视觉生命周期、编队同步、移动、攻击、受击、死亡、特殊状态和感叹号的统一管理器 |
| `core/monster/data/` | 正式怪物/战场实例数据类型 |

怪物显示标准路径：

```text
config/monsterDisplayConfigs.json
  -> normalizeMonsterConfigLibrary()
  -> MonsterVisualManager.sync()
  -> createLayeredMonster().load()
  -> Babylon TransformNode + 四层 sprite mesh
```

大小的标准计算位于 `createLayeredMonster.ts`：

```text
最终缩放 = max(0.01, scaleSize / 560) * max(0.01, scene3dScale)
```

规则：

- 正式场景和普通预览 lab 应把配置库直接交给 `MonsterVisualManager.sync()`。
- 编辑器只有在用户实际提交输入后，才允许 UI 回写配置。
- 不要在页面初始化阶段用 HTML 输入框默认值覆盖刚加载的配置。
- `setMonsterTransform()` 用于编辑器实时/提交式预览，不替代首次 `sync()`。

### 怪物运动与攻击

- `core/monster-motion/`：移动模式注册、参数定义和轨迹计算。
- `core/monster-attack-motion/`：攻击模式注册与动画定义。
- `core/monster-death-motion/`：死亡模式注册、参数定义和纯姿态采样；`visual` 只声明常驻 Sprite Recipe 能力与粒子预设，不创建渲染对象。
- `core/monster-status-particle/`：怪物状态粒子。
- `core/battlefield/`：战场和编队数据类型。
- `core/combat/`：通用战斗属性定义与静态数值加成计算；不包含战场布局、UI 或具体 Lab 的行动规则。

### Sprite、特效与状态

- `core/sprite/`：图集、精灵实体、动画、锚点、数字精灵、感叹号、Shader 进度遮罩。
- `core/sprite/shader/`：`.glsl` Chunk、Shader Module、受控 Composer、Recipe 校验、Program Cache 与材质 Recipe；所有 Babylon include 使用 `mySprite` 前缀，Monster 的 `stripedSpriteRecipe` 常驻包含 `noiseErodeModule`。
- `core/sprite/dissolve/`：连续消散 uniform 控制器，以及死亡参数到消散/粒子预设的转换；不负责死亡生命周期。
- `core/sprite/ash/`：精灵消散效果 Lab 的预设、独立预览控制器与兼容入口；正式怪物死亡粒子归 `core/effects/sprite-death/` 所有。
- `core/effects/sprite-death/`：统一同步消散 Shader 与专属粒子，并封装创建、逐帧更新、复位和释放；`MonsterVisualManager` 只管理此 runtime 生命周期。
- `core/effects/`：弹出数字、爆炸胶囊和精灵死亡视觉运行时等效果。
- `core/special-status/`：3D 特殊状态视觉和预设。
- `core/particle/`：粒子实体、视觉预设、配置仓库和编辑器帮助函数。
- `core/particle-motion/`：粒子运动模式。

### Model、Scene、Camera 与 UI

- `core/model/`：GLB/GLTF 模型实体、AssetContainer 预制体缓存、动画控制、共享材质透明策略，以及展示/场景/摇晃/挥动预设；`config/modelAssetProfiles.json` 保存模型资产级统一缩放、旋转、原点偏移与透明策略，`createModelEntity()` 默认应用到内层 `normalizationRoot`，外层 `root` 保留给场景实例变换。
- `core/animation/preset/`：通用动画场景预设契约、严格校验、服务器预设库接口、无 Babylon 场景所有权的播放器，以及旧第一人称武器轨道迁移器。预设由开放对象树、Signal Graph、Contribution Binding、时间设置、事件和带 `role/tags` 的挂载点组成；不内置动作枚举或固定 Rig，第一人称只是当前模板。
- `core/scene/`：Battle、Camera Lab、Particle Editor、Sprite Anchor Editor 场景工厂；`sceneEnvironment.*` 负责校验通用几何体、光源和本地 GLB/GLTF 模型声明，异步环境接口通过 `core/model.createModelEntity()` 复用模型缓存、材质、动画和释放能力；`createDungeonMapSceneEnvironment` 负责从地图 map Entity 的 `scene-environment` 组件解析预设并创建大场景，`dungeonMapSceneLayout` 根据组件中的地图偏移、格子间隔、格子尺寸和固定锚定枚举将 2D 格子映射到 3D 世界位置；锚定模式支持偏移对应 `(0,0)` 格子底面中心或对应整张格子布局的 3D 中心。`shadowQualityPreset.*` 负责独立阴影性能预设、档位和场景覆盖项；方向光可按 `qualityPresetKey` 创建标准 ShadowGenerator 或 CascadedShadowGenerator，点光使用标准生成器，几何体与加载模型分别声明投射/接收阴影。
- `core/camera/`：战斗相机和多模式相机控制器。`cameraLabController.ts` 支持第一人称、无人机、环绕和锁定平面四种模式；环绕模式使用 Babylon `ArcRotateCamera`，第一人称与无人机模式分别使用原生 `UniversalCamera`，由控制器切换 `scene.activeCamera` 并保存各模式姿态；锁定平面模式保留自定义的帧率无关移动加减速与平面拖拽。控制器统一管理 FOV 与近远裁剪面，并提供“从真实相机读取、显式应用、恢复创建时原生参数、恢复项目初始姿态”四个独立动作。虽然文件名仍保留 `Lab`，该控制器已被多个正式 Core 场景与 Lab 共享。
- `core/ui/`：共享 React UI 和浮动相机面板；`FloatingCameraControlPanel.ts` 使用 Babylon 属性名展示各原生相机参数，输入先保存在面板草稿中，点击“应用到相机”才统一写入；“从当前相机刷新”可读取鼠标/键盘操作后的真实值，外部高频同步不会覆盖未应用草稿。面板另提供恢复原生参数和恢复初始姿态，并明确标出锁定平面是项目自定义模式；`CommitNumberInput.tsx` 是提交式数字输入参考实现。
- `core/ui/DungeonMapCanvas.tsx`：纯数据驱动的 2D Canvas 地牢地图；绘制格子四边的墙/门、地图、玩家朝向与标记，并将 DRPG 格步操作作为事件向外派发。
- `core/map/`：地牢地图的稳定数据契约、坐标/格子访问、四边通行规则与结构校验；每个格子独立保存 `north/east/south/west` 四条边，不存在相邻格子的公用边，也不要求两侧边配置一致。每条边可独立携带 `enter/leave/cross/interact` 事件。
- `core/dungeon-player-spawn/`：从 V2 格子空间挂载读取唯一启用的 `spawn-point / actor-spawn`，结合 map Entity 的 `scene-environment` 布局把出生格坐标转换为大场景世界坐标；缺失、重复或越界均直接报错。
- `core/dungeon-runtime/`：已加载地牢地图的轻量运行时容器；持有地图引用、玩家权威格子位置、离散朝向、支持小数的连续 3D 世界位置/Y 轴旋转、当前移动过渡与 `obstacleStates` 启停表。运行中的高频状态只更新小型 Runtime，不修改或复制 `DungeonMapData`。
- `core/dungeon-player-movement/`：玩家格步移动系统；`startDungeonPlayerMovement()` 执行东南西北绝对移动，`startDungeonPlayerRelativeMovement()` 根据当前朝向执行前进、后退和左右横移且保持朝向，`startDungeonPlayerTurn()` 创建左转、右转或后转的原地旋转；统一先检查地图边界与三类阻碍，再由 `updateDungeonPlayerMovement()` 按帧推进连续世界坐标与旋转并在结束后提交格子位置和朝向。更新结果会返回当前格步未消费的帧时间，玩家输入模块可在同一帧无缝续接下一格；键盘持续记录按住方向和移动期间最后按下的单个缓存方向，格子结束时最新缓存优先，否则沿仍按住的方向继续。随格步发生的朝向变化会被限制在该格位移时长内，避免位置先到终点后等待旋转；独立原地转向仍遵循自身时长。移动支持“世界单位/秒”或“秒/格”，转向支持“弧度/秒”或“秒/次转向”，同时保留瞬移参数。
- `core/dungeon-obstacle/`：扫描格子、独立边和公用边上的 `obstacle / movement-obstacle`，初始化 `DungeonRuntime.obstacleStates`，提供运行时启停并判断跨格移动阻碍。仅供开发观察的近似 3D Debug 盒布局归 `labs/modules/dungeon/dungeon-obstacle/dungeonObstacleDebugLayout.ts`：独立边盒位于所属格子内侧，公用边盒位于格子间隔边界。
- `core/entity/entity-types/spawn-point.entity-type.ts`：只能创建在格子容器中的出生点 Entity；默认附带 `actor-spawn`。`actor-spawn` 只能挂载到 `spawn-point` Entity，不保存坐标；出生格由 `spatial-attachment` 的 tileId 反查。
- `core/entity/entity-types/obstacle.entity-type.ts`：只能创建在格子、独立边或公用边数据容器中的阻碍 Entity；默认且必须附带 `movement-obstacle`，其 `activeByDefault` 决定 Runtime 初始启停状态。
- `core/tracking/`：UI 与 3D 世界位置跟踪。
- `core/network/devServerPortResolver.ts`：开发服务器端口探测和请求转发；正式构建直接抛出只读错误，不扫描端口。
- `core/resources/`：`public/` 资源地址解析与构建期模型清单。

### 可组合 Lab 基础设施

- `labs/kit/`：页面级 Lab Host、模块依赖拓扑排序、共享 Babylon.js 场景上下文、事件总线、服务注册表、公共面板控件与统一 CSS。具体 Lab 页面只声明顶层模块，不再复制场景和 UI 生命周期；新增模块遵循 `labs/kit/README.md`。Communication 日志的默认视图按新增/淘汰记录增量更新，不在高频 Runtime 事件到达时反复重建全部日志 DOM，避免调试界面干扰逐帧移动。
- `labs/modules/<domain>/`：可组合模块目录。游戏规则不能放在这里；模块只装配 `core/`、创建输入和状态面板、维护 Debug 对象，并在清理函数中释放订阅和 Babylon.js 资源。

当前 `labs/modules/dungeon/` 模块：

| 模块 ID | 直接依赖 | 装配职责 |
| --- | --- | --- |
| `dungeon-libraries` | 无 | 只读加载地图、场景环境和阴影配置库 |
| `dungeon-map-loader` | `dungeon-libraries` | 组合地图场景、Spawn、Runtime 与阻碍 Core，原子提交只读活引用快照 |
| `dungeon-config` | `dungeon-map-loader` | 普通 Dungeon Lab 的地图选择器，调用 loader 切换地图 |
| `dungeon-grid` | `dungeon-map-loader` | 格坐标与世界布局查询、格子 3D Debug；旧 `dungeon-grid-debug` ID 是兼容入口 |
| `dungeon-traversal` | `dungeon-map-loader`、`dungeon-obstacle` | 安装通行世界、实占位、路径软预约与变化通知 |
| `dungeon-movement` | `dungeon-map-loader`、`dungeon-traversal` | 安装移动仲裁器、预留及变化通知 |
| `player-spawn` | `dungeon-map-loader` | 读取 Spawn 服务并展示出生格 Debug |
| `dungeon-runtime` | `dungeon-map-loader` | 读取当前 `DungeonRuntime` 服务 |
| `dungeon-obstacle` | `dungeon-map-loader` | 安装静态阻碍扫描工厂、状态启停与 Debug |
| `player-movement` | `dungeon-map-loader`、`dungeon-movement` | 安装玩家 Core 系统，输入适配、格步事实与 Debug |
| `dungeon-player-camera` | `player-movement`、`dungeon-map-loader` | 玩家相机系统，在 presentation 阶段更新 |
| `dungeon-first-person-camera` | `dungeon-player-camera` | 旧 ID 兼容入口，不重复安装相机 |
| `dungeon-agent` | `player-movement`、`dungeon-map-loader`、`dungeon-overhead-view` | 安装 Agent Core 系统，候选 Session 准备、决策与活动动作推进；Agent Debug 根节点跟随俯视显示映射 |
| `dungeon-transition` | `player-movement`、`dungeon-map-loader`、`dungeon-libraries`、`dungeon-overhead-view` | 解析 enter/interact/move-attempt 出口、在阻挡反馈前接管移动意图、锁定输入、切换地图并应用目标入口落点与朝向；入口/出口 Debug 跟随俯视显示映射，不负责传送表现 |
| `dungeon-runtime-save-switch` | `dungeon-obstacle`、`player-movement` | 人工切换地牢并查询 Loader 保存的运行态 |

依赖自动展开的主链：

```text
dungeon-libraries → dungeon-map-loader
                         ├→ dungeon-config
                         ├→ dungeon-grid
                         ├→ dungeon-traversal
                         ├→ dungeon-movement
                         ├→ player-spawn
                         ├→ dungeon-runtime
                         ├→ dungeon-obstacle
                         └→ player-movement → dungeon-player-camera / dungeon-transition / dungeon-agent
```

装载只允许一个提交事件：

```text
lab:ready / 用户选择地牢
  → DungeonLabMapLoader.switchDungeon(key)
  → 分别创建地图场景、Spawn、Runtime 与阻碍
  → DungeonMapLoader 原子替换当前 LoadedDungeonReferences
  → dungeon:map-changed
  → dungeon:runtime-changed（移动、转向或阻碍状态变化时重复）
```

跨模块长期对象使用所有者定义的稳定 Key 存入服务注册表：Libraries 使用 `DUNGEON_LIBRARIES_SERVICE_KEY`；Loader 使用 `DUNGEON_MAP_LOADER_REFERENCES_SERVICE_KEY` 注册一个稳定 Reader，并通过类型化 `DUNGEON_RUNTIME_ASSEMBLY_SERVICE_KEY` 提供系统安装接口。所有消费者在 `setup()` 时取得一次 Reader，并使用 Loader 原子提交的同一份 `current`，不能自行创建另一套地图、场景 Binding、出生点、Runtime 或阻碍 Binding。

## 5. Monster Lab 职责

| Lab | 入口 | 职责 |
| --- | --- | --- |
| Monster 2D Lab | `labs/standalone/monster-2d-lab/index.html` | 纯 2D 网页预览；不再拥有 3D 模式 |
| Monster 3D Visual Lab | `labs/standalone/monster-3d-visual-lab/index.html` | 编辑怪物显示配置和怪物条纹配置；通过 `MonsterVisualManager` 进行 3D 预览 |
| Monster Hit Lab | `labs/standalone/monster-hit-feedback-lab/index.html` | 受击反馈、弹出数字和爆炸胶囊测试 |
| 怪物击飞效果 Lab | `labs/standalone/monster-knockback-lab/index.html` | 只编辑和预览 `knockback` 旋转击飞、落地与淡出参数；保存时保留配置库中的其他死亡模式 |
| 怪物消散效果 Lab | `labs/standalone/monster-dissolve-effect-lab/index.html` | 编辑、保存并预览 `monsterDissolvePresets.json` 中的怪物专属消散预设；空配置首次以精灵预设为模板 |
| Monster Movement Lab | `labs/standalone/monster-movement-lab/index.html` | 编队中的移动模式和距离条纹规则测试 |
| Monster Attack Lab | `labs/standalone/monster-attack-lab/index.html` | 怪物攻击动作配置与测试 |
| Monster Formation Lab | `labs/standalone/monster-formation-lab/index.html` | 战场编队编辑与预览 |
| Battlefield Stripe Rules Lab | `labs/standalone/monster-battlefield-stripe-rules-lab/index.html` | 按战场距离切换怪物条纹 |
| Monster Status Particle Lab | `labs/standalone/monster-status-particle-lab/index.html` | 怪物状态粒子配置 |
| Monster Exclamation Position Lab | `labs/standalone/monster-exclamation-position-lab/index.html` | 感叹号布局 |
| Monster Special Status Position Lab | `labs/standalone/monster-special-status-position-lab/index.html` | 特殊状态布局 |

Monster 3D Visual Lab 当前输入规则：怪物大小、3D 倍率、高度和水平偏移只在 Enter 或失焦时提交。

## 6. 其他工具分组

### Sprite/UI

- `sprite-dissolve-effect-lab/`：精灵消散预设的编辑、独立预览和保存，并作为怪物消散预设首次初始化的模板来源。
- `monster-knockback-lab/`：怪物旋转击飞动作的编辑与预览。
- `monster-dissolve-effect-lab/`：怪物专属消散预设的编辑、保存和四层材质预览。
- `sprite-anchor-editor/`
- `sprite-animation-editor/`
- `atlas-json-editor/`
- `number-sprite-lab/`
- `exclamation-mark-lab/`
- `oscilloscope-ui-lab/`
- `battle-skill-slots-lab/`
- `dungeon-map-canvas-lab/`：测试共享 2D 地牢地图、数据结构校验、探索迷雾、点击瞬移、穿墙、地图边缘循环、格步移动、转向与横移输入。
- `dialogue-map-canvas-lab/`：创建和编辑对话图预设，以可拖动 Canvas 节点和连接快速理解分支、条件、事件及不可达节点。
- `dungeon-scene-loader-lab/`：由 `dungeon-grid` 顶层模块自动组合地图配置、场景环境与全部格子 Debug。
- `dungeon-obstacle-lab/`：组合 Grid、Traversal、Movement、Runtime 和 Obstacle，分别检查静态阻碍、实占位与移动预留。
- `dungeon-player-spawn-lab/`：组合 `player-spawn + dungeon-runtime + dungeon-grid`，验证出生点只提供初始化信息，由 Loader 调用显式系统装配器创建地牢动态数据；Runtime 面板只观察。
- `dungeon-player-movement-lab/`：入口声明 `dungeon-config + dungeon-runtime + player-movement`，独立 Runtime 卡片集中显示权威格子位置、连续世界位置、朝向、移动过程和阻碍状态。移动面板分别提供东南西北绝对移动、相对朝向的前进/后退/左右横移、原地左转/后转/右转；移动与转向均可切换速度或单次耗时模式，并保留各模式的手动值和瞬移开关。
- `dungeon-first-person-camera-lab/`：在不修改玩家格步与正式朝向规则的前提下，把默认 Camera System 绑定为 DRPG 第一人称视角，并测试自由观察、松开回正与手动回正。
- `dungeon-transition-lab/`：组合第一人称相机、格步移动和地图传送，验证格子/单向边/公用边出口到目标地图唯一入口的无表现切换流程。
- `dungeon-runtime-save-switching-lab/`：直接通过 DungeonMapLoader 切换地牢；离开地牢时保存玩家位置、朝向和阻碍运行态，返回时从只读预设重建并恢复运行态。
- `scene-environment-lab/`：通过 Map Entity 的 `SceneEnvironmentComponent.presetKey` 从开发 API 或静态配置读取并渲染场景环境预设；复用 Camera Lab Controller 与浮动摄像机控制面板测试多种视角，并默认选择 `local-model-loading-test` 验证本地 GLB 模型加载。
- `special-status-visual-lab/`
- `avatar-visual-lab/`

### Model

- `model-lab/`
- `model-asset-normalization-lab/`：同时加载多个 GLB/GLTF 模型进行尺寸对比；手动编辑并保存资产级统一缩放、旋转、原点偏移和透明策略，自动最长边适配与底部居中仅作为显式触发的辅助工具。实例对比位置不会写入配置。
- `model-display-lab/`
- `model-scene-lab/`
- `animation-workbench-lab/`：专注动态值动画创作的独立预览工作台；Animation Objects 使用持久 UUID 和开放对象工厂，支持基础对象层级、Transform Gizmo、Signal Graph、Contribution Mixer、事件与挂载点。编辑历史覆盖工作区变更并把 Gizmo、Inspector 数值和节点拖动合并为单次事务，提供 `Ctrl+Z / Ctrl+Y / Ctrl+Shift+Z`；时间栏的 EDIT / AUTO / REC 分别用于编辑基础值、仅给已有轨道成键、向显式 Arm 的 Contribution 属性录制或按预选 Blend 创建新来源。Curves 可叠加显示多条属性曲线，关键帧支持 Shift 多选、跨曲线框选、成组拖动和跨曲线复制粘贴，并提供时间/数值吸附、视图适配、鼠标中心缩放与画布平移；批量区支持统一设值、时间/数值偏移与缩放、时间镜像和数值镜像；可按关键帧段编辑 Constant / Linear / Smooth / Bezier 插值以及 Auto / Free / Broken 切线，Signal 运行时使用相同曲线采样规则。Dope Sheet 汇总当前对象的多属性关键帧，支持 Shift 多选、框选、成组拖动、FPS 吸附、复制粘贴、删除与前后关键帧跳转，拖动仍作为单次历史事务。Events 页面提供可拖动、吸附、复制粘贴和删除的事件标记，并开放编辑 `typeId + config`；播放头跨越标记时会给出触发反馈，事件编辑同样进入 Undo/Redo。工作区可作为浏览器草稿或保存到通用 `animationScenePresets.json` 预设库；预设选择器也可把 `model-shake-lab` 的双手动作迁移为可继续编辑的普通曲线信号、贡献绑定与事件，而不是保留固定武器时间轴。
- `model-shake-lab/`：第一人称武器代理体与动画编辑器；使用项目规范化模型，只编辑安装位置、旋转、缩放。支持代理体模板、自定义形状、原点/方向/握持点/攻击端标记、关键帧预览与独立 config 预设保存。
- `model-swing-lab/`
- `model-shoot-lab/`

### Particle/effect

- `particle-editor/`
- `particle-motion-lab/`
- `pop-number-lab/`
- `burst-capsule-lab/`
- `bullet-config-lab/`
- `render-lab/`

### Battle/camera/legacy

- `battle-lab/`、`camera-scene-lab/`
- `limbus-lab/`、`galgame-lab/`、`skill-lab/`
- `target-link-lab/`、`game-runtime/`

完整构建入口以 `vite.config.ts -> build.rollupOptions.input` 为准；工具首页入口位于根 `index.html`。

## 7. 配置文件映射

| 配置 | 主要消费者/编辑器 |
| --- | --- |
| `monsterDisplayConfigs.json` | MonsterVisualManager、Monster 3D Visual/Hit/Death/Movement/Attack labs |
| `monsterStripePresets.json`、`stripePresets.json` | 怪物分层条纹和通用条纹 Shader |
| `monsterMovementConfigs.json` | Monster Movement Lab / monster-motion |
| `monsterAttackConfigs.json` | Monster Attack Lab / monster-attack-motion |
| `monsterDeathConfigs.json` | 怪物击飞效果 Lab / monster-death-motion；当前 Lab 只编辑 `knockback`，通过 `/api/monster-death-configs` 合并保存 |
| `monsterBattlefieldFormations.json` | Formation、Movement 等战场 lab |
| `monsterBattlefieldStripeRules.json` | 距离条纹规则 |
| `monsterExclamationPositions.json` | 怪物感叹号布局 |
| `monsterSpecialStatusPositions.json` | 怪物特殊状态布局 |
| `monsterStatusParticleConfigs.json` | 怪物状态粒子 |
| `spriteAnchorPresets.json` | Sprite Anchor Editor |
| `spriteAnimationLibrary.json` | Sprite Animation Editor/runtime |
| `spriteAshPresets.json` | 精灵消散效果 Lab 编辑并通过 `/api/sprite-ash-presets` 保存；仅在怪物专属配置为空时作为初始化模板 |
| `monsterDissolvePresets.json` | 怪物消散效果 Lab 编辑并通过 `/api/monster-dissolve-presets` 独立保存 |
| `numberSpriteConfigs.json` | Number Sprite Lab |
| `exclamationMarkPresets.json`、`exclamationBasePresets.json` | 感叹号视觉 |
| `particlePresets.json`、`particleVisualPresets.json` | Particle Editor/runtime |
| `model*Configs.json`、`model*Presets.json` | 对应 Model labs |
| `popNumberPresets.json`、`burstCapsulePresets.json` | Hit/effect labs |
| `dungeonMapPresets/index.json` 与同目录单地图 JSON | Dungeon Map Canvas、组合式 Dungeon Lab，以及 World Loader 引用的地图目录和实际地图预设 |
| `dialogueMapPresets/index.json` 与同目录单预设 JSON | Dialogue Map Canvas Lab 与后续对话运行时共享的节点图预设 |
| `sceneEnvironmentPresets/index.json` 与同目录单场景 JSON | Scene Environment Lab / Dungeon 统一 loader；Vite GET 组装库、PUT 只原子保存当前预设，Python 接口只读 |
| `shadowQualityPresets.json` | 场景阴影性能档位；由光源 `qualityPresetKey` 引用，并由 `/api/shadow-quality-presets` 只读获取 |
| `animationScenePresets.json` | Animation Workbench 与游戏运行时共享的通用动画场景预设；开发期由 `/api/animation-scene-presets` 校验并原子保存。现有 `model-shake-lab` 动作已逐项迁入，可用 `npm run migrate:animation-scene-presets` 重复同步并保留其他通用预设 |

配置的稳定原则：

- `config/` 是静态事实来源，不是浏览器通用可写存储。
- 页面加载时先读静态 JSON；需要保存时使用开发 API。
- 所有外部 JSON 进入核心前应经过对应 normalize/validation/repository。
- 删除预设前检查是否被其他配置引用。

## 8. 入口和别名

- `vite.config.ts` 管理多页面构建入口、开发 API 和资源复制。
- `@` 指向仓库根目录；核心代码通常使用 `@/core/...`。
- TypeScript 允许 `.ts` 扩展名导入。
- `core/index.ts` 不统一 star-export 所有 feature；优先直接从 `@/core/monster`、`@/core/sprite`、`@/core/particle` 等 feature 入口导入。

## 9. 修改时的定位顺序

1. 确认问题属于 `apps`、`tools` 还是共享 `core`。
2. 找到对应 `config/*.json` 和 normalize/validation 层。
3. 检查是否已有 Manager/Controller/Repository，避免在 lab 重复实现。
4. 对比一个已正常工作的同类 lab，重点比较配置来源、相机和初始化顺序。
5. 页面编辑器保持“配置加载到 UI”和“用户提交回配置”两个方向分离。
6. 更新 Vite 入口、根工具导航和本地图（若职责或路径变化）。

## 10. 地图维护

以下变化发生时必须更新本文件：

- 新增、删除或重命名 app/lab；
- 配置文件更名或归属改变；
- 新增统一 Manager、Repository 或场景工厂；
- 页面功能迁移到 `core/`，或核心功能退回页面实现；
- 开发 API、构建入口或持久化方式改变。

每张卡片固定一个输入端口，面板不提供添加或删除输入操作；多个出口仍可汇入同一输入。客户端与保存接口拒绝零输入或多输入卡片。

判断卡片支持全部满足／任一满足与平铺比较条件，不再支持嵌套条件组和取反。画布逐条显示比较式（共享内存 Key、路径、操作符与常量），复杂组合通过成立／不成立出口连接其他判断卡片。示例使用全部满足的两条条件。

画布从已占用出口圆点开始拖线时，立即通过文档历史删除原连线，再显示新连线预览。松开在空白处、无效目标或取消拖动不恢复旧线；可撤销删除。每个出口仍最多连接一条线。

属性面板始终展示所属卡片的完整编辑区。选中对白、选项、输入、判断方式或某条条件时，对应编辑区自动展开、高亮并置顶，面板返回顶部；其他编辑区保留折叠状态，展示排序不改写数据顺序。判断方式和比较行支持画布独立选中。

对白与选项各自使用集合大面板，条目编辑区作为内部小面板。添加、选中条目和删除操作集中在所属集合，删除选项同步删除关联连线。选中条目时展开并置顶父面板与对应小面板，输入端口独立保留。

事件节点使用 events 列表与事件集合面板，等待模式固定一个事件，触发模式允许多个事件并按列表顺序编译，至少保留一个。画布逐条展示事件，选中事件展开并置顶父子面板。多事件切换等待前需手动删到一个。唯一示例同步更新为列表，保存接口校验数量。

流程预览由“预览选中节点”启动，以当前草稿快照运行，选择对白／选项／条件／事件内容时从所属节点开始。DialogueFlowPreview 提供弹窗对白、逐句继续、选项、手动判断通过／不通过、结束与重启、叉号与 Esc 退出。事件仅记录模拟触发，等待自动放行，不读取共享内存或分派真实事件。连续事件最多自动执行 100 步，循环与悬空目标停止并提示。

## 2026-10-14：70 年代终端 JRPG 对话界面

labs/standalone/jrpg-terminal-dialogue-lab/index.html 是独立交互界面示例，由根 index 与 Vite 多页构建收录。原生 HTML/CSS/TypeScript 实现橄榄色终端机壳、磷光绿／琥珀色 CRT、字符画场景、逐字对白、分支选项、自动阅读、对话记录、浏览器存读档与键盘操作。内置雾港序章展示两种结局；存档仅使用 jrpg-terminal-dialogue:save:v1，不连接地图编辑器或真实游戏事件。


## 2026-10-15：对话卡片分区域留白

DialogueNodeDisplay.whitespace 为每个节点保存 header/content/outputs/top/sections/bottom/height 七个独立布尔开关；缺省为 true，新建节点写出默认值。TypeScript 与 Python 保存接口校验区域名和布尔类型，编码、读取及撤销重做保留设置，不进入编译后的运行数据。关闭 height 时按内容最小高度渲染，保留 heightUnits 设定。布局计算由节点配置驱动，测量缓存仍以不可变节点为键；渲染、连线、命中、适配及 Inspector 共用布局。全局留白开关移除；spacing 选择可由画布留白区域、属性面板标题或节点属性按钮触发，留白区域高亮，专属面板展开并置顶。


## 2026-10-15：对话图编辑操作升级

dialogueGraphEditing.ts 提供节点深拷贝快照、选区内部连线复制及全 ID 重建粘贴、批量删除、矩形相交与对齐／分布。dialoguePropertyEditing.ts 按面板范围捕获和应用属性，保证节点身份、位置与已有端口连接不变；选项集合替换数量必须匹配，追加创建新端口。DialoguePropertyClipboard.tsx 通过 InspectorGroup 的显式 property 描述为所有可编辑面板接入复制／粘贴，固定判断出口和诊断保持只读。DialogueMultiSelectionInspector.tsx 提供多选摘要、混合值批量字段及整理布局。

DialogueMapCanvasLab 的节点多选独立于属性选择；画布空白拖动框选，Ctrl／⌘ 追加、Alt 减选、Shift 反选，中键／空格平移。节点移动以临时位置渲染，松手一次写入 history，Esc／失焦／丢失捕获取消。复用 core/ui/menu 通用菜单，右键不再改变检查入口，节点和空白菜单分别处理选区操作和世界坐标新建／粘贴。节点剪贴板和属性剪贴板互相独立，支持页面内跨预设复用，不保存到文档；纯数据操作测试与界面回归覆盖剪切撤销、粘贴、框选、拖动事务、属性连接不变和快捷键边界，页面操作说明已更新。
## 2026-10-29：Dungeon Agent 寻路策略和 Debug 颜色

Agent 的 `agent-controller` 组件可选 `debugColor`；追踪 Controller 的 `parameters.navigationStrategy` 支持 `path`、`direct`、`wall-follow`，旧地图默认 `path`。地图编辑器通过组件字段保存，组合式 Lab 可在本次运行覆盖策略和颜色；颜色优先级为运行时覆盖、地图颜色、追踪策略颜色、阵营颜色。广场地图使用沿墙追踪与完整路径作为对照，长廊地图使用直接靠近。轻量追踪只选择方向，实际移动仍由空间动作系统仲裁；沿墙状态保留历史、识别循环后使用预算内的局部搜索，可选 `wallFallbackToPath` 回退完整寻路。完整路径在规则网格启用支持环绕的 A* 启发式，非局部拓扑回退现有搜索。Lab 的 Controller 内存提供逐 Agent 决策和寻路搜索统计，可在面板清空对比；搜索时间包含于决策时间。
## 场景模型阵列

场景预设的 models[].array 可声明 count、step、gap 和 anchor。core/scene/createModelArray.ts 在应用场景层级之前测量资产归一化后的包围盒，在模型局部空间铺设，首件原点或整体中心作为锚点。每组最多 1024 件，复用模型缓存及可用的硬件实例。Scene Environment Lab 的 Inspector 单选模型后编辑阵列，整组共享层级节点、材质操作和变换。场景实验中的 floor-model-array 用六种地板示范相同面积的铺设。

场景实验另有四个独立预设。model-grid-snap 演示按模型保存的 grid.step / origin，在父坐标系吸附移动，0 表示该轴自由。阵列锚点支持首件、包围盒中心、底面中心和最小角。model-uv-tiling 的 uvTile.u/v 通过模型材质控制器对实例贴图应用重复采样和 UV 缩放，适合整张平铺纹理。model-wall-three 和 model-nine-slice 使用 array.mode 的 wall / nine 以及 array.parts 指定端头、边和角的模型路径，主模型填充中心和省略的槽位。总数量包含边角，分别沿局部 X 或 XZ 排列，自动间距采用各列最大宽度及各行最大深度，底面齐平。不同模型需自行匹配方向及对应边长。

Scene Environment Lab 工具栏的「尺寸」由 modelResizeHandles.ts 在 Babylon Gizmo 的 utilityLayerScene 中创建三维轴杆和手柄，modelResize.ts 根据局部步长计算固定对边时的整格数量与父空间位置。拖动预览外轮廓，松开写一次历史，Esc 取消。UV 地板沿局部 X/Z 调整宽深并固定对边，保留纹理重复次数。UV 重复由 Inspector 的 U/V 滑杆和数值框独立调整，previewModelTiling 仅预览已启用平铺的实例贴图并在退出时恢复，不修改几何变换。

单选模型时 Inspector 顶部的「尺寸 · Size」通过 ModelSizeSection.tsx 和 modelResize.ts 显示模型自身局部包围盒乘以声明缩放后的宽、高、深，不计父节点缩放。输入目标值后，普通模型换算为缩放，阵列按步长换算为整件数量，保留声明锚点和 UV 重复次数。保存沿用 scaling 与 array.count，不重复存储推导尺寸。

Scene Environment Lab 的 InspectorActions.tsx 复用 InspectorPanel 的固定页脚，集中提交单选属性、尺寸、父级、材质和批量字段。自动应用默认关闭，偏好写入本机 localStorage。停止输入 650 毫秒且结束拖动或输入法组合后提交到场景草稿，沿用校验、撤销和显式保存流程，切换选区时取消未触发的提交。

场景实验 model-carpet-slice 展示单个静态地毯 GLB 的原件、重复填充、拉伸填充。Inspector → 模型阵列 → 单模型九宫格切片对应 array.mode = slice。array.borders 的 left/right/near/far 按源模型局部 XZ 尺寸百分比计算，默认各 20%，两侧和须小于 100%。array.count 从 [3,1,3] 开始，中心区沿 X/Z 各扩展至数量减二倍，array.fill 选择 repeat 或 stretch。core/scene/sliceModel.ts 按归一化模型的统一边界切割三角面并插值顶点属性，在独立实例网格内重建材质分区。原始 GLB、缓存和其他实例保持不变。仅支持静态三角网格，生成顶点上限 100 万。步长由中心区尺寸计算，复用尺寸输入、三维手柄与锚点规则。

尺寸输入和三维手柄共用 modelResize.ts 的 changeSpan。普通阵列及指定 step 或 gap 的模块保持整格。自动间距的 wall、nine、slice 使用整数 count 和可选 array.tail（末个中段的 X、Y、Z 占比，默认 [1,1,1]）。多模型仅缩放末个中段，单模型重复填充裁切末格，拉伸填充连续映射中心。UV 地板尺寸独立于位置吸附和 UV 重复次数。
Scene Environment Lab 的单组尺寸修改与撤销通过 singleArrayResize 识别 count、tail 和拖动引起的位置变化。replaceArrayModel 在隐藏节点下准备目标组，成功后转移声明子节点、更新阴影与编辑器统计，保留场景其余实例并跳过整场预热。普通模型及 UV 地板仍走变换同步。

Scene Environment Lab 顶栏按最近打开、收藏展示一级快速切换，Ctrl+O 打开完整分类浏览器。core/presetCatalog/presetCatalogMenu.ts 沿用原有收藏和最近记录，仅在加载成功后更新最近列表。新建场景先进入草稿，开发环境首次保存通过 create 标识独占创建文件并更新 index.json，正式构建导出 JSON。

场景浏览器的「打开文件夹」设置快速菜单范围并打开目录顺序中的首个预设。首项已打开时不重载，空目录或解除范围时保留当前场景。分类 ID 路径独立保存于 .scope，包含子分类，顶部固定最近打开与最近收藏各 3 条，下方按原顺序独立滚动全部文件夹场景，展开时尽量居中当前项。最近记录按已成功打开的 Key 去重后保留，先按范围过滤再取前三。Ctrl+O 仍可浏览全目录。

### 模型用途库与展示场景

codex-tools/scanModelAssets.py 从 model-assets/model-catalog.csv 读取原始路径，解析 GLB 与共享贴图，缓存四视角预览和检查记录。codex-tools/buildAssetLibrary.py 合并 model-assets/visual-reviews.json 与 asset-rules.txt，按作者写入 config/modelAssetMetadata/*.json，按作者和种类写入 config/sceneEnvironmentPresets/asset-gallery-*.json 并更新预设索引和 sceneEnvironmentCatalog.json 的 by-use 分组。buildModelCatalog.mjs 排除派生展示页，保留原始作者索引。场景实验室的 modelLibrary.ts 以模型路径连接档案、按作者和种类添加菜单和搜索，sceneEnvironmentEditorView.tsx 展示说明、原始尺寸、面数和来源。展示页按最多 48 个模型和约 18 万三角面分页，统一调整展示大小。legacyGalleryPages.json 保存旧混合展示页到作者分类页的对应关系，收藏迁移到所有关联页，最近记录取重合模型最多的页。复核和再生成步骤见 codex-tools/model-assets/README.md。
