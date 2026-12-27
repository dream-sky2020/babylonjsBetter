# Dungeon Map Canvas Lab 调用与维护指南

本文面向需要维护 `labs/standalone/dungeon-map-canvas-lab` 的开发者。这个 Lab 按 Activity / View 分工：Activity 管编辑状态和操作，View 管界面；普通概览使用共享 2D Canvas，实体展开使用 Three.js 场景。

## 自由画布

- 2D 概览下，滚轮围绕指针缩放，中键或空格加左键平移。底栏输入百分比，回车确认，Esc 放弃。1 回到 100%，F 把选区中心移到窗口中心，Shift + F 适应全图并跟随窗口大小。手动倍率 5% 到 1600%，超大地图可继续缩到全图适配倍率。
- 左键点击或框选，Shift 追加，右键单击取消命中项，右键拖动批量取消。Tab 切换画布全屏，Esc 退出。表单输入期间保留原生键盘操作。
- 视角按当前标签页、预设和 2D / 3D 模式分别记忆，保存在 sessionStorage 中，不写入地图或编辑历史。3D 保留 OrbitControls 的 35% 到 600% 范围。
- core/ui/useDungeonViewport.ts 管理相机、窗口测量和帧调度。core/ui/dungeonViewport.ts 提供范围查询、共享空间索引和按最近使用顺序淘汰的缓存。2D 底图与选区画布仅分配视口像素。缓存按缩放档位和区块划分，像素预算约 64 MiB，不含索引、图片及浏览器额外开销。文档变化后按可见块比较外观，近距离直接绘制可见几何。规则网格按视口生成格子和共享空间，观察层只索引已挂载实体。
- 启动本地 1184 服务后执行 npm run test:dungeon-map-viewport-webgl。测试会阻止写请求，并用 200 × 200 的临时数据检查画布、缓存复用及局部更新。

## 规则网格拓扑

V3 预设和新建地图使用 `core/map-document/dungeonMapDocument.regular.ts`。格子按行编号，单格边顺序为北、东、南、西。公用边先排内部边，再排左右、上下接缝。循环边界两端共享同一 ID，显示时保留两端位置。

日常查询使用 DungeonMapDocumentQuery。显式读取 grid.sides 等兼容表、序列化完整版 V2、插入或删除行列仍会展开对应数据。保存使用 V3 编码，复制文档使用 cloneDocument。编辑器视口数组仅用于按下标读取，不能直接 structuredClone。3D 展开仍按场景内容构建几何体。

运行 `npm run test:dungeon-map-document` 可验证四种拓扑、百万格局部读写和插列后的挂载位置。

## 实体挂载索引

同一 Store 快照中的画布投影和查询共享空间目标到实体、实体到挂载行的双向索引。规则网格仅记录已挂载的格子、边和顶点，侧面归入所属格子。修改名称等属性可复用挂载索引。编辑时请通过 Store 替换发生变化的表和记录，原地修改会使缓存和撤销历史失效。一个实体可以挂载到多个位置，擦除最后一个位置才删除实体。

## 地图制作

在 2D 总览退出隔离后，点击「制作」。工具固定在画布上方，平移和缩放保持可用。

- V 选择或框选，B 画笔，R 实心矩形，G 四向连通填充，E 擦除，I 吸管。画笔只绘制格子。填充比较实体类型组合，遇阻挡边停止，支持循环地图。
- 先选实体预制体，再取样。也可选中单个实体后点击「取选中实体」。命名保存的预制体仅保存在本机当前站点。
- 实体画笔跳过已有同类型的格子，擦除每格只解除最后一个同类型实体的挂载。
- Ctrl+C 复制选区，Ctrl+V 后点击目标左上角。实体以独立副本追加，保留选区内的共享挂载。越界或入口 ID 冲突时取消整次粘贴。
- Ctrl+Shift+C 复制单个实体属性，选好目标后 Ctrl+Shift+V 预览。仅写入兼容组件中允许批量编辑的字段。共享实体的其他挂载也会同步更新。
- 单格画笔直接生效，其余操作预览后按 Enter 提交或 Esc 取消。每次提交可用 Ctrl+Z 一次撤销，Ctrl+Y 重做。复制内容只在当前编辑器会话内有效。

数据测试运行 `npm run test:dungeon-map-workbench`。启动开发服务后运行 `npm run test:dungeon-map-painting-webgl` 验证画布交互。

## 观察与编辑

- 概览工具栏可切换综合、空间结构、实体分布、碰撞、交互、传送和诊断视图。碰撞轮廓按照配置绘制，交互显示接触响应或触发方式，传送显示入口与出口目标。诊断标示停用的实体和组件、缺少目标的出口。完整校验结果仍在底部问题列表。
- 图层面板允许独显、隐藏、调整空间透明度和锁定。锁定影响 2D 拾取和选中对象编辑，切换 3D 后仍沿用 3D 的操作。隐藏和实体类型筛选只改变画布显示。观察选项不会写入地牢预设。
- 全图适配时小地图默认收起，放大后自动出现，可点击工具栏固定显示或隐藏。点击或拖动小地图调整观察中心，亮框表示视口，黄色圆点表示当前选择。
- 左侧搜索后点击结果会将目标移到画布中央。2D 定位时保持已有放大倍率，必要时提高到每格 128 屏幕像素。多处挂载在属性面板可切换位置。组件筛选支持名称、字段名、ID、类型和 Slot。
- 单击空间后在右侧属性面板中编辑实体和组件。
- 双击隔离单个空间。选择隔离列表的实体可跳到属性字段。点击退出隔离或按 Esc 恢复原视角。图层面板打开时 Esc 先关闭图层面板。
- dungeonObservation.ts 处理标注索引、预设筛选和覆盖层。useMapObservation.tsx 连接导航、图层和编辑入口。切换预设和 2D / 3D 时清理临时操作。

## 编辑工作台（2026-10-18）

界面沿用 Scene Environment Lab 的深灰工作台规范：左侧三个独立浏览面板，中央保留地图和选择工具，右侧常驻属性面板。地图内容按挂载空间浏览；实体列表按真实 ID 去重并显示位置和组件数量；组件列表按类型分组，显示实际组件实例及所属实体，空间挂载项用于定位实体。三个面板独立搜索，实体/组件的中文名称、类型、ID、Slot 均可检索；点击组件会选中所属实体，在 Inspector 展开并定位对应字段。多处挂载显示数量，悬停实体可查看全部位置；优先沿用当前有效挂载位置。无有效挂载条目保留警示，不伪造位置。

多个组件以可折叠分组同时显示，组件索引可跳到对应字段。地图内容树 Ctrl/⌘ 点击或 Shift 连选空间可进入原批量编辑流程；实体和组件浏览器用于单项定位。地图框选、预览确认、撤销重做、保存与 2D/3D 切换保持原数据链路。

拖动面板标题栏左侧把手到另一面板上下左右边缘，看到投放预览后松手即可重新排列。标题按钮折叠面板，× 隐藏面板；顶部“地图内容 / 实体 / 组件”恢复显示或隐藏，提供“上下排列 / 左右排列 / 重置布局”。隐藏、折叠和移动保留各面板搜索及树的展开状态；分隔线可拖动、使用方向键调节或双击均分。

右侧 Inspector 有对象属性、地图设置和视图设置三个独立的可折叠区块。对象属性默认展开，选中实体时会打开。地图设置提供预设、新建和行列结构操作，视图设置提供图案和外观参数。底部校验按钮展开问题列表。两侧分隔条可拖动或用左右方向键调宽，右侧箭头可收起或打开整个 Inspector。窄屏使用覆盖式面板，可全部收起以查看完整地图。布局保存到 dungeon-map-canvas-lab:workspace:v2，兼容旧 v1 宽度和显隐设置，不进入地图编辑历史。

DungeonMapWorkbench.tsx 管工作台外壳和 Inspector 布局；dungeonMapOutline.ts 管三个只读浏览索引；dungeonMapWorkspace.ts 管布局校验与迁移；dungeon-map-workbench.css 在现有领域表单样式上复用公共 scene-editor 主题。停靠机制与场景环境 Lab 共同使用 core/ui/editor-kit/DockWorkspace.tsx 和 dockLayout.ts。地图视口通过 ResizeObserver 测量尺寸。

加载及重新加载预设时，先由 dungeonMapEditorDocument.ts 完成旧空间组件的内存规范化，再创建文档、投影和“已保存”比较基准。因此旧 Agent 广场的兼容转换不显示为用户未保存编辑，也不回写原文件。基准不在普通预设切换时重置，实际编辑、撤销/重做及放弃修改提醒仍有效。

验证：`npm run test:dungeon-map-workbench`、`npm run build:dungeon-map-lab`。Vite 在 127.0.0.1:1184 启动后执行 `npm run test:dungeon-map-workbench-webgl` 和 `npm run test:dungeon-map-browsers-webgl`；界面测试阻止对正式预设的写请求。

空间物体可在检查器的“新增 Component”选择“空间交互”，在“玩家接触响应”中选择阻挡、换位、推动或导向。换位和推动要求“空间物体”的运动能力为“可移动”，推动还须开启“允许推动”。导向需要启用的阻挡型碰撞形状，固定物体也支持。选中导向后可分别设置八种输入方向。方向以地图为参照，留空时该方向保持阻挡。新建 Agent 默认带空间交互并设为换位，通用组件自身默认阻挡；没有组件或禁用时也阻挡。只有运行时空间检查通过才执行动作；窄道、墙和被占据落点仍会阻挡，失败不切换另一种动作。配置随地图保存并支持撤销/重做，不改变 Agent AI。

## 1. 文件入口

```text
labs/standalone/dungeon-map-canvas-lab/
├─ index.html                         Vite 页面入口
├─ dungeonMapCanvasLabMain.tsx        React 挂载入口
├─ DungeonMapCanvasLab.tsx            连接 Activity 和 View
├─ DungeonMapCanvasLabActivity.ts     状态、初始化、地图编辑、保存、事件操作
├─ DungeonMapCanvasLabView.tsx        面板、表单、按钮、Inspector 和 Canvas 布局
├─ DungeonMapCanvas3D.tsx             Three.js 场景、实体增量同步、相机、拾取和交互
├─ dungeonMapCanvas3DVisual.ts        只按所属空间槽位生成 3D 几何
└─ dungeon-map-canvas-lab.css          Lab 面板和工具栏样式

core/ui/
├─ DungeonMapCanvas.tsx                共享 2D 地图 Canvas
├─ dungeon-map-canvas-view.ts          V2 文档转换为最小绘制视图
├─ dungeon-map-space-geometry.ts       2D/3D 共用结构颜色、间距和单格边梯形轮廓
└─ dungeon-map-entity-stack.ts         2D/3D 共用实体排序和叠放层级

core/map-document/                     V2 地图文档、查询和 Store
core/entity/                            Entity/Component 类型、注册表、批量编辑
tools/entity-container-editor/         Entity 和 Component 的编辑定义及 Lab 色彩
```

`DungeonMapCanvasLabActivity.ts` 中的 `useDungeonMapCanvasLabActivity()` 相当于此页面的 Activity。它返回的类型 `DungeonMapCanvasLabViewModel` 是 Activity 与 View 之间的契约。View 解构了不存在的字段，或用错了操作参数，TypeScript 会报错；组件名、属性名同样由 TSX 检查。需要直接访问 DOM 的地图视口和面板滚动区使用有类型的 ref；必需 ref 或面板缺失时会在浏览器控制台给出警告。不要新增字符串 ID 加 `getElementById` 来连接普通按钮。

Lab 的 `entityViewMode="overview"` 渲染 `DungeonMapCanvas`；`entityViewMode="entities"` 渲染 `DungeonMapCanvas3D`。共享 2D Canvas 原有的 `entities` 接口仍保留给其他调用方，Lab 不再使用它。

## 2. 实际调用链

```text
V2 DungeonMapDocument
  │
  ├─ DungeonMapDocumentQuery.getContainerAt(target)
  │    取出 map / tile / side / edge / point 上挂载的 Entity
  │
  └─ createDungeonMapCanvasView(document)
       生成 DungeonMapCanvasView
              │
              ▼
       DungeonMapCanvasLabView
              │
              ├─ overview：<DungeonMapCanvas /> 绘制 2D 聚合外观
              └─ entities：<DungeonMapCanvas3D /> 按 ID 沿 Z 轴叠放 3D Entity
                               │
                               ├─ onEntitySelect(entityId, location)
                               └─ onEntityMove({ entityId, from, to, copy })
                                        │
                                        ▼
                              DungeonMapDocumentStore
                              moveEntity / attachEntity
                                        │
                                        ▼
                              mapDocument 更新、校验、保存
```

View 的模式切换位于 `DungeonMapCanvasLabView.tsx`。普通概览保留原来的 `<DungeonMapCanvas>` 调用；3D 展开传入同一份 `mapDocument` 或兼容 `map`、选区、Entity ID 和编辑回调。

```tsx
<DungeonMapCanvas
  document={mapDocument}
  cellSize={cellSize}
  viewportKey={activePresetKey}
  controls={controls}
  showGrid={showGrid}
  showCoordinates={showCoordinates}
  patterns={patterns}
  patternRendering={patternRendering}
  entityViewMode="overview"
  entityTypeColors={ENTITY_TYPE_COLORS}
  selectionMode={selectionMode}
  selections={canvasSelections}
  selectedEntityId={selectedEntityId}
  onSelectionsChange={handleCanvasSelectionsChange}
  onEntitySelect={selectEntityAt}
  onEntityMove={handleEntityMove}
  keyboardEnabled={false}
/>
```

V1 兼容调用可以传 `map={legacyMap}`，新代码优先传 `document={mapDocument}`；3D 视图也遵循这个数据来源顺序。

## 3. 2D Canvas 与 3D 展开的接口

### 数据输入

- `document: DungeonMapDocumentV2`：推荐。Canvas 会通过 `createDungeonMapCanvasView` 查询空间容器。
- `map: DungeonMapData`：旧格式兼容入口。
- `patterns`：墙、地面、单格边、公用边、公用点等 SVG 素材。
- `patternRendering`：`canvas` 使用程序化几何，`svg` 使用素材并按 Entity 类型染色。

### Entity 显示

```ts
type DungeonMapEntityViewMode = 'overview' | 'entities';
```

- `overview`：每个空间容器只画一个聚合色块或素材，适合看地图结构。
- `entities`：共享 2D Canvas 保留的旧展开接口；此 Lab 的展开按钮使用 Three.js。
- `entityTypeColors`：`Record<entityType, color>`，来自 `ENTITY_TYPE_DEFINITIONS[].labAppearance.color`。
- `selectedEntityId`：控制当前实体的高亮。

### 交互回调

```ts
onEntitySelect?: (entityId: string, location: DungeonMapSelection) => void;
onEntityMove?: (move: {
  entityId: string;
  from: DungeonMapSelection;
  to: DungeonMapSelection;
  copy: boolean;
}) => void;
```

3D 视图中，点击实体同步 Inspector，并通过实体本身变色标出选中态；点击空间结构时基座变色。拖动实体时，目标位置出现与目标空间形状匹配的半透明实体及沿场景 Z 轴的落点引导线，预览层级按目标容器现有 Entity ID 顺序计算。松开后请求移动，按住 `Alt` 松开则请求复制；最终仍由 Activity 和 Store 判断目标是否合法。左键拖动空白处旋转，右键平移，滚轮缩放，“重置视角”恢复初始相机。

## 4. 3D 实体展开模式怎样绘制

核心位置：`labs/standalone/dungeon-map-canvas-lab/DungeonMapCanvas3D.tsx`。

1. `visibleDungeonMapEntities(data)` 过滤只有 `legacy-data` 的纯拓扑占位 Entity，并按稳定 ID 排序。
2. `layoutDungeonMapEntityDepthStack()` 复用相同排序，把同一空间结构内的实体按固定间距放在逐层升高的 Z 坐标。层级只是场景位置，不写入地图文档。
3. V2 地图仍经过 `createDungeonMapCanvasView()`。2D 概览和 3D 底图共用 `dungeon-map-space-geometry.ts` 的格子间距、单格边厚度、公用边厚度、交汇点尺寸、结构颜色和单格边梯形轮廓；3D 底图逐格绘制背景方块、格子中心方块与四侧梯形，并在格子之间放置公用边长条和公用点方块。3D 实体模型也只按所属空间使用方形立块、梯形棱柱、长条或小方块；Entity Type 只提供颜色和标签。地图级 Entity 的基座单独放在地图上边缘。
4. Three.js Raycaster 把实体模型和空间底图分别映射回原 Entity ID 与 `DungeonMapSelection`。公用点、公用边、单格边和格子沿用 2D 自动选择的优先顺序，边与点的命中区也沿用 2D 的 5 像素余量；拖动预览复用这份目标位置和稳定排序，再调用 Activity 的选中、移动和复制操作。

普通模式的 2D Canvas 使用共享几何公式与颜色，按视口绘制。3D 展开使用正交相机、环境光和方向光；OrbitControls 提供旋转、平移、缩放。Three 场景、相机和控制器只在进入该视图时创建；后续文档更新按 Entity ID 复用模型并更新位置。空间种类、名称或颜色变化时仅替换受影响的实体模型，拓扑或显示设置变化时仅重建结构底图。当前视角在这些更新中保留；切换回来会恢复上次视角，按“重置视角”回到初始视角。静止时暂停渲染。

## 5. 维护时应该改哪里

### 调整展开叠放的视觉

- 叠放顺序和 Z 间距：`core/ui/dungeon-map-entity-stack.ts`。
- 3D 实体形状、材质、标签：`dungeonMapCanvas3DVisual.ts`；场景同步、相机和拾取：`DungeonMapCanvas3D.tsx`。
- 2D 概览的几何和 SVG 染色：`core/ui/DungeonMapCanvas.tsx` 与 `core/ui/dungeon-map-svg-tint/`。

CSS 只控制 3D 视口和浮层，不决定 Three 场景中的几何形状。3D 材质使用 Entity Registry 的类型色；SVG 主题素材仍属于 2D 概览。

### 调整 Entity 的业务外观

修改 `tools/entity-container-editor/entityDefinitionCatalog.ts` 或对应 Entity 定义中的：

```ts
labAppearance: { color: '#...' }
```

这里适合放“类型主色”，不适合放选中态、禁用态、警告态等临时状态。临时状态应由 Canvas 统一绘制，避免每种 Entity 各自发明一套样式。

### 调整编辑行为

- 单个添加、删除、Component 编辑：`DungeonMapCanvasLabView.tsx` 的 Entity Inspector 展示表单，`DungeonMapCanvasLabActivity.ts` 中的操作提交修改。
- 移动/复制实体：Activity 中的 `handleEntityMove()`。
- 实际文档变更与撤销/重做：`DungeonMapDocumentStore`。
- 容器合法性：Entity 定义的 `allowedContainers` 和注册表。

要改按钮外观和表单排布，先到 View；要改按钮执行的地图操作，先到 Activity；要改普通 2D 地图像素的绘制和命中，到共享 Canvas；要改 3D 展开场景，到 `DungeonMapCanvas3D.tsx`。不要在视图的指针事件中直接修改 `mapDocument`。视图只报告意图，Store 才是写入地图文档的地方。

## 6. Entity 和 Component 数据规则

```ts
type IEntity = {
  id: string;
  entityType: string;
  name?: string;
  archetypeId?: string;
  enabled?: boolean;
  components: IComponent[];
};

type IComponent = {
  id: string;
  type: string;
  version: number;
  slot?: string;
  enabled?: boolean;
  [key: string]: unknown;
};
```

V2 文档中 Entity 身份、Component 记录和空间挂载是分开的。Canvas 通过查询把它们组合成 `IEntityContainer`，所以不要为了画图而把 Component 再复制回 Entity，也不要在 Canvas 层保存第二份实体位置。

新增一种 Entity 时，至少检查：

1. Entity 类型是否加入定义和注册表。
2. `allowedContainers` 是否允许它出现在地图、格子、边或点上。
3. 默认/必需 Component 是否正确。
4. `labAppearance.color` 是否和其他类型有足够区分度。
5. `visibleDungeonMapEntities()` 是否会把它误判为拓扑占位 Entity。
6. 添加、移动、复制、删除和保存后重新加载是否仍能得到同样的挂载。

### 出生点

`spawn-point` 只允许放在格子，沿用 Activity 的创建、移动/复制、选中和 Store 挂载命令。`actor-spawn` 不包含坐标表单；Inspector 的所属空间来自当前格子挂载。出生点允许有多个 Entity，但玩家运行时仍要求只有一个启用的出生声明。

旧地图级出生坐标由地图文档迁移边界转换为 tileId；非法或缺失坐标会明确报错。保存不再写出组件坐标。结构插入保留稳定 tileId，删除出生格按通用孤儿规则删除出生实体；需要保留出生点时应先移动到其他格子。

## 7. 绘图和数据的边界

叠放规则只计算场景中的 Z 坐标；保存、撤销、移动和复制仍使用 Entity 的原始 ID 与空间挂载。不要把叠放后的坐标写进地图文档，也不要为展开模式另外保存一份 Entity 容器。3D 场景与普通 2D Canvas 共用地图视图适配器、实体过滤顺序和编辑回调；新增空间结构时，需要分别提供两种视图中的可见几何与拾取映射。

## 8. 后续人工检查清单

每次改展开模式后，至少手动验证：

- `overview` 和 `entities` 来回切换，2D 数据与 3D 实体均正确刷新。
- 一个格子有 1、2、4、超过 4 个 Entity 时，各层沿 Z 轴可辨，前层在重叠处优先命中。
- 地图、格子、单格边、公用边、公用点五种容器都能展开。
- Entity 名称为空、很长、未注册类型时仍有可辨的立体板和标签。
- 点击实体图形能同步右侧 Inspector；点击空白不会残留旧 Entity 选中态。
- 拖动时半透明实体和落点引导线跟随目标变化，同一空间松开不产生虚假的移动；选中实体和基座通过变色显示。
- 普通拖动移动，`Alt` 拖动复制；非法容器目标会被拒绝。
- 撤销、重做、保存、刷新后 Entity 位置和 Component 不丢失。
- 相机旋转、平移、缩放和重置可用；关闭 Entity 展开后不再命中旧的 3D 对象。
- 移动实体和撤销/重做后，当前相机角度、平移与缩放保持不变；同一空间种类的实体始终使用同一种形状。

相关入口文件：

- `labs/standalone/dungeon-map-canvas-lab/DungeonMapCanvasLabActivity.ts`
- `labs/standalone/dungeon-map-canvas-lab/DungeonMapCanvasLabView.tsx`
- `labs/standalone/dungeon-map-canvas-lab/DungeonMapCanvas3D.tsx`
- `labs/standalone/dungeon-map-canvas-lab/dungeonMapCanvas3DVisual.ts`
- `core/ui/DungeonMapCanvas.tsx`
- `core/ui/dungeon-map-entity-stack.ts`
- `core/ui/dungeon-map-space-geometry.ts`
- `core/ui/dungeon-map-canvas-view.ts`
- `core/map-document/dungeonMapDocument.query.ts`
- `core/map-document/dungeonMapDocument.store.ts`
- `core/entity/entity.types.ts`
- `tools/entity-container-editor/entityDefinitionCatalog.ts`
