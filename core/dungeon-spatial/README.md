# Dungeon 空间世界

本目录提供定义编译、唯一 Body 世界与连续几何查询，不依赖 Lab。组合式 Lab 的领域 `.memory.ts` 分配 `dungeon.spatial-world`（Body、Collider 与可重建索引）和 `dungeon.spatial-actions`（请求、组动作、轨道、采样、时钟），注入 Core 后发布同一引用。旧 traversal/resolver 入口只重导出新实现。

- `spatial-body`：初始启用、可移动/固定、可推动、朝向和移动规则引用；唯一 attachment 保存位置。
- `spatial-collider`：可多实例，包含 block/trigger、导航 footprint、局部形状与偏移。组件 ID 即 Collider ID。
- `spatial-interaction`：可选且唯一。onPlayerPush 支持 block、swap、push、guide，玩家移动接触时自动处理。缺省或禁用时为 block。push 要求 movable + pushable，swap 要求 movable，guide 要求启用的阻挡型 Collider。guideDirections 以地图方向为键，留空表示该方向继续阻挡。既有受阻接管优先，导向仅检查一次备用格步，沿用切角、边界、占位与预约判定。多个阻挡实体给出不同备用方向时受阻。新建 Agent 默认 swap，通用组件默认 block。
- `agent-timing`：行动周期和仲裁优先级；优先级不是推动力量。
- `compileSpatialDefinitions`：校验关系、身份、挂载与形状，返回全部定义或空结果加定位诊断；不分配运行态，不访问 Lab。

地图验证、编辑 Store、Undo/Redo、Delta 与 v3 存储保留这些字段。obstacle/dungeon-agent 的默认和必需组件已切换。旧 movement-obstacle/grid-agent 在 Runtime/编辑器读取边界一次规范化，原预设不自动覆盖。运行存档 v2 仅保存整组提交锚点，兼容读取 v1，恢复时清理旧动作并统一校验玩家和物体。

- `dungeonSpatialState.ts`：Body 的已提交逻辑锚点与连续 pose；Actor/Entity 索引引用同一个 Body。
- `dungeonSpatialWorld.ts`：统一占用、拓扑查询、路径软预约与整组原子提交。
- `dungeonSpatialGeometry.ts`：增量局部索引、扫掠检测及环绕邻域；圆精确检测，混合矩形采用保守轴对齐包围检测。
- `dungeonSpatialViews.ts`：旧障碍启用字段的 Body 门面，无第二份布尔状态。
- `../dungeon-actions/`：唯一动作时钟；普通移动保留提交/回退仲裁，推动先接触再位移。换位直接沿双方连线推进，完成时原子提交；仅在双方之间忽略碰撞，墙与第三方继续检查。presentationOffset 是可清除的表现偏移，不参与碰撞或存档；默认最多0.12格，贴墙缩小至0，设为0可呈现2D直接交换。换位默认按发起者的普通移动速度在完整视觉路径上匀速播放；秒/格模式或显式选择时忽略错身附加距离。单格窄道可换位。

普通格步在提交点仅释放旧格并占据目标格，Body.pose 继续按原动画进度播放，不在提交瞬间跳到目标格。此后其他玩家或 Agent 可立即申请进入释放的旧格；动作执行器对这对交接对象的普通移动扫掠互相豁免，直至离开者动画结束。后来者动画先结束也不会阻停离开者；无关第三方、静态障碍及其他预约照常检查。显式传送继续同步逻辑格与姿态。

动作准入由 `DungeonActionEngine.actionStateOf` 统一判断。共享动作存储中 Agent 的 `move` 表现轨道若与活动移动请求 ID 匹配，视为同一个动作，高优先级换位可接管；独立转向、失配轨道、回退和协同动作仍忙碌。玩家遇到忙碌或优先级不足的换位目标时直接显示拒绝原因，不播放受阻回弹；真实碰撞仍沿原行为处理。

八方向玩家也可与四个斜邻格的对象换位；主动方必须允许八方向，被动方只需可移动，不要求其自主移动配置支持斜向。双方仍检查墙角、第三方碰撞与预约，仅忽略换位双方；不修改被动方的移动配置。斜向自动换位按普通斜走距离计时，错身幅度沿垂直方向归一化。推动仍只支持四个正方向。验证位于 `dungeonSpatialInteraction.test.ts`。

装配层通过 `context.memory.acquire(DUNGEON_TRAVERSAL_STATE_MEMORY)` 和 `context.memory.acquire(DUNGEON_MOVEMENT_STATE_MEMORY)` 申请同一导出定义；候选由对应 `allocate...StateData` 分配，通过 Runtime 的 storage 参数注入，准备成功后 `handle.replace(candidate)`。Core 不申请 Lab 内存。

运行 `npm run test:dungeon-spatial`、`npm run typecheck:dungeon-spatial`。完整范围与缺项见 `docs/dungeon-spatial-world-upgrade-validation-2026-10-17.md`。

执行预算：`engine.tick(newDelta, project, ready, { maxBoundaries: 128 })` 返回处理结果，超预算仅在完整规则边界后让出，余量自动保存在共享 `storage.timing.pendingSeconds`；后续调用只传新帧时间，`tick(0)` 可排积压。`timing.stall` 仅记录真实无进展；正常等待不报故障，移动镜像轨道不作为独立时钟。Loader 提供可检查现场的暂停和当前地图重载恢复。安全恢复清除积压/诊断。详见 `docs/dungeon-action-budget-validation-2026-10-18.md`。

推动速度：`requestPush(actorId, direction, secondsPerTile)` 的第三参数是普通移动一格的耗时，接触间隙增加额外时间。阶段按双方各段最大距离计时，玩家不越过终点再回收，取消恢复也遵守同一速度上限。返回的 `durationSeconds` 才是整段动作实际时长；自动推动兼容世界单位/秒与秒/格模式，Lab 用实际时长安排续步。验证见 `docs/dungeon-push-speed-validation-2026-10-18.md`。

换位速度：`requestSwap(actorId, otherId, minimumDuration, secondsPerTile, includePresentationDistance)` 的第四参数是发起者普通移动一格的耗时，第五参数决定错身额外距离是否参与计时。世界速度模式默认依据视觉曲线弧长等速播放；秒/格模式传入 false，正好用一格耗时，默认保留错身。玩家移动面板的“换位时轻微错身”控制双方的侧移，关闭后两种计时模式都沿直线换位。dungeon-interaction-lab 默认关闭。Lab 另有“换位计时忽略错身距离”开关，供世界速度模式使用；最短耗时默认0，可显式放慢。打断回退按剩余距离与模式计时。验证见 `docs/dungeon-swap-speed-validation-2026-10-18.md`。

迁移工具：

```text
npm run migrate:dungeon-spatial -- config/dungeonMapPresets/dungeon_map_2.json --dry-run
npm run migrate:dungeon-spatial -- config/dungeonMapPresets/dungeon_map_2.json --output=.asset-migration/candidate.json --report=.asset-migration/candidate-report.json
```

输入支持已规范化的编辑文档 v2 与紧凑存储 v3；输出为编辑文档 v2 + 新组件 v1。默认只报告，只有显式 output 且无 dry-run 才生成新文件。输入/输出/报告不能同路径，任何已有输出或报告都拒绝覆盖。未知旧组件字段、冲突定义或非法关系会拒绝整个候选。physics 不改写、不激活，出生点保留声明，源文件始终保留。

可运行示例为 `/labs/composable/dungeon-spatial-actions-lab/`。构建、WebGL 验证与基准命令见 `codex-tools/README.md`。

初版范围是格子玩法的连续运动：单箱推动、相邻非环绕换位、轴对齐形状和组打断恢复。换位未完成时取消会连续退回原锚点；途中存档只保留原锚点。未实现质量/摩擦、连锁推动、移动边界、触发器进出事件和通用动作编辑器；trigger 可保存但不阻挡。大型混合形状仍使用保守几何检查。

## 稀疏占位与预约

格子占位、路径预约、移动预约和顶点交叉预约仅为非空位置保留集合。逻辑长度和下标访问保持可用。频繁读取用 `peekBucket`，写入用 `occupy`、`reserve` 和 `release`，遍历用 `bucketEntries`。直接对整个逻辑数组使用 map 或 for...of 仍会访问所有位置。位置是否合法由网格范围决定，空记录表示当前位置没有占用或预约。

移动调试快照中的 movementReservationsByTile 和 movementReservationsByPoint 采用以位置编号为键的稀疏对象，只输出有预约的位置。存档保存业务数据，加载后重建索引。百万格回归用例见 sparseBuckets.test.ts。
