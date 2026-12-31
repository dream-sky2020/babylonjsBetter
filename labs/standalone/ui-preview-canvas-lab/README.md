# React UI Layout Lab

## 用脚本控制界面

在项目根目录执行 `npm run dev`，打开 [队伍属性](http://127.0.0.1:1184/labs/standalone/ui-preview-canvas-lab/index.html?preset=party_attributes)。点击画布顶部「预览」。选中对象树的预设根对象，在右侧「节点属性」查看实时参数、动作与事件。点击角色名与战斗属性，观察 `selectedId`、`page` 和计算字段变化。也可以直接调用预览脚本的清空、恢复、下一角色或切换页签。暂停后可以调用方法或单步推进 1/60 秒，重启会丢弃实例状态。计时使用 `this.schedule`、`repeat`、`wait`，原生计时器及外部服务不会随预览暂停。

### 给按钮添加行为

1. 在对象树选中按钮。在右侧「节点属性」点击「脚本与组件逻辑 ↓」，再点击「＋ 添加脚本」。选择 `shared/TogglePanel.ts`，填写实例名 `toggle` 并挂载。
2. 将要显示或隐藏的容器从对象树拖入「目标节点」，或通过下拉框选择。调整「初始显示」。重新选中按钮，在「切换显示」旁点「关联点击」。按钮动作会保存为 `toggle.toggle`。
3. 运行后点击按钮。若目标的可见性已有数据绑定，调试记录会提示冲突。脚本写入立即生效，原绑定的值发生变化时恢复。需要长期控制时请修改数据源，或显式调用 `node.unbind('visible')`。
4. 停止预览，点「保存当前」保存挂载与参数。源码通过「保存源码」或代码区 Ctrl+S 单独写入本地 TS 文件。源码保存时检查类型和磁盘原文，成功后重启运行实例。遇到外部修改时，先复制未保存的改动，再选择「重读磁盘」合并。源码编辑需要本机 Vite 开发服务，发布包不支持修改工程文件。

### 编写脚本

「新建脚本」会根据当前挂载目标生成普通控制器或预览脚本。路径相对于 `config/uiPreviewPresets/scripts/`，例如 `shared/Panel.ts`。脚本默认导出一个继承 `UIScript` 的类。构造和字段初始化保持无副作用，编辑器读取成员时也会构造实例。初始化工作放在 `onMount`，跨脚本初始化放在 `onReady`。只有显式标注 `@ExecuteInEditMode()` 的类会在独立编辑快照中初始化。预览脚本继承 `UIPreviewScript`，在 `onPrepare` 中提供测试数据。

| 声明 | 用法 |
| --- | --- |
| `@Input()` | 通过外部传入数据、游戏服务或函数。不要把真实服务写入 JSON |
| `@Property()` | 数字、字符串、布尔值等可保存参数 |
| `@State()` / `@Computed()` | 运行时状态和只读 getter。用「实例名.字段名」绑定，修改数组或对象时重新赋值 |
| `@Watch('字段名')` | 监听输入、参数或状态的赋值，接收新值与旧值 |
| `@NodeRef()` / `@ScriptRef()` | 引用当前 UI 的稳定节点 ID 或脚本实例名 |
| `@Action()` | 在控件上关联动作。列表传入条目键和作用域，普通控件传入值 |
| `@Expose()` / `@UIEvent()` | 外部可调用的方法，以及通过 `UIEmitter` 发出的事件 |

脚本可以访问 `this.node`、`this.ui.findNode(id)`，动态创建 `this.node.createChild('label', { content: '提示' })` 并调用 `destroy()`。编辑器的运行时树可以调整布局与透明度，选择应用后会写入预设编辑历史。通用运行时请勿写入特定游戏规则。只加载项目内可信代码，脚本与应用处于同一 JS 环境。

### 外部接入

```ts
const layer = await ui.open({
  id: 'party-attributes', presetKey: 'party_attributes',
  inputs: { roster, definitions, getAttributes }
})
const off = layer.on<string>('attributes.characterChanged', id => console.log(id))
layer.call('attributes.selectCharacter', roster[0].id)
layer.call('attributes.switchPage', 'combat')
layer.setInputs({ roster: nextRoster })
off()
layer.dispose()
```

第一个普通脚本的公开方法也可以从运行时覆盖层直接调用。TypeScript 的通用覆盖层类型请使用 `call`，或自行声明公开接口。选择预设根对象后可在「预设脚本」复制接入示例。「文档设置」也能管理预设和预览脚本。点击文件名会打开底部源码区，可多文件切换、拖动上缘调节高度、最大化或收起。收起会保留草稿。底栏「控制台」和「问题」里的脚本记录可双击打开对应源码，「运行时」列出各实例的输入、参数与状态。选中节点后在「节点脚本」查看绑定和动作来源。复杂的旧数据映射可在 `bindings()` 中提供。

运行 `npm run test:ui-scripts` 检查脚本、引用和保存。启动本地开发服务后可运行 `node codex-tools/runElectronVerification.mjs codex-tools/verifyUiScripts.cjs` 检查编辑器与游戏覆盖层。

## 调整玩家可视区域

在编辑模式按 V 或点「调整可视区域」。拖边改宽或高，拖角同时改两项。Shift 保持当前比例，Alt 从中心调整。下拉菜单按当前宽度切换比例。双击手柄恢复上次保存的尺寸。滚轮缩放和中键平移仍可用。

拖动时 Esc 取消，空闲时 Esc 退出。松手更新文档宽高，锚点和安全区随之重新计算。一次拖动可用 Ctrl+Z 整体撤销。保存预设会保存新尺寸。

沿用 ui-preview-canvas-lab 历史 URL；页面已经是纯 React 组件布局编辑器。

## [UI 制作手册](UI%20制作手册.md)

从创建预设到运行时接入的十章教程和全部组件属性表都在同一份手册里。可直接跳到[组件索引](UI%20制作手册.md#chapter-02)、[动态列表教程](UI%20制作手册.md#chapter-06)或[五个实战案例](UI%20制作手册.md#chapter-09)。

## 节点 CSS 样式

选中单个节点，右侧「CSS 样式」提供只读 HTML 和复制功能。输入声明或用 `& .cb-round > b { color: gold; }` 一类局部规则调整内部元素，支持放大、拖动边框、点击提示定位、清空和撤销。预设保留原文，编辑、预览与游戏内的 UiDocumentView 使用相同规则。见 [制作手册](UI%20制作手册.md#node-css)。

## 画布背景

在画布工具栏点击「选择背景图」加载本机 PNG、JPEG 或 WebP。图片保持比例居中铺满，超出画布的部分会裁切。编辑、预览及多分辨率对比共用当前背景。切换渐变、纯色或棋盘格后，仍可选「自定义图片」切回。点击 × 清除图片。背景只在当前页面生效，刷新后恢复预设渐变，不会写入预设或导出内容。

## 运行时节点与动态列表

按 Ctrl+P，筛选“运行时示例”，打开后切换到“预览”。左侧沿用同一棵对象树，预览和暂停时显示实际运行节点。搜索、定位、折叠、多选、显隐和锁定仍可使用。通过右键菜单添加 UI、复制子树、重命名、切换交互和删除节点，也可拖动普通节点调整层级。动态实例用青色菱形标识，条目默认折叠，唯一键仅标在条目根节点。列表条目的增删和顺序由数据源控制。

### 预览时调整组件

进入预览后默认使用「交互」，可以操作按钮、列表和输入框。点击画布上方的「选择」可单选、框选、移动和拖动角点调整尺寸。按住 Alt 可临时选择，松开恢复原来的工具。暂停时自动进入选择，继续时恢复交互。左侧对象树在两种工具下均可操作。自动布局子节点的位置仍由容器管理。

右侧「节点属性」使用原有组件编辑器，可修改内容、CSS、布局、变换、组件设置、条件与绑定，也能同时调整多个节点的共同属性。选中动态列表条目的子节点可单独调试该实例。组件字段下方显示绑定路径、最近写入的脚本及临时修改标记。手动修改已绑定的值会暂时覆盖显示，来源值变化时重新跟随绑定。点击「已修改 ↶」还原对应属性，顶部「还原」恢复此节点的属性修改。底部「模拟数据」可编辑数组与 JSON。

预览操作不会自动写入设计稿和编辑历史。停止、切换预设或重启均会释放运行实例。若要保留原始节点在属性面板或画布上调整的布局和透明度，可显式点击「应用布局和透明度到预设并重启」。

| 示例 | 可尝试的操作 |
| --- | --- |
| `runtime_demo_nodes` | 添加、复制首条通知，点击通知移除，清空队列 |
| `runtime_demo_inventory` | 消耗物品直到自动移除，清空后再添加，检查禁用的钥匙 |
| `runtime_demo_roster` | 选择队员后反转顺序，观察选中标记跟随 ID，再锁定整队 |

### 从脚本复制子树

任意普通节点和已实例化的副本都可以作为来源。无需标记模板。预览对象树的「复制子树」在脚本运行时使用同一套机制。直接调用底层 `tree.cloneSubtree` 只处理节点。

```ts
// 从 @/core/ui-script 导入 UIRefMap 和 UINodeInstance，在控制器中管理副本
private cards = new UIRefMap<string, UINodeInstance>();

addCard(key: string, entry: unknown) {
  const card = this.ui.instantiate(this.ui.requireNode('card'), {
    parent: this.ui.requireNode('cards'), inputs: { entry }, visible: true,
  });
  this.cards.set(key, card);
  return card;
}
```

节点和挂载脚本各自生成新 ID。用 `card.findNode('title')`、`card.getScript('slot')` 按原 ID 查找，或用脚本类查找。多份同类脚本可用 `getScripts`。内部节点、脚本引用和绑定路径随副本改写，外部引用仍指向原对象。属性按当前值复制，状态重新初始化，输入在 onMount 前传入。脚本可用 `localBindings()` 返回局部字段，例如挂载名 slot 返回字段 title 时绑定 `slot.title`。普通 `bindings()` 仍写入共享上下文。

用 `card.setInputs({ entry })` 更新输入，`card.call('slot.refresh')` 调用已公开的方法，`card.on('slot.selected', fn)` 监听事件。调用 `card.destroy()` 或删除父节点会释放脚本、定时器和引用。UIRefMap 和 UIRefList 也可保存单个节点或脚本，目标释放时自动移除。替换映射本身不会销毁旧实例。

### 手工制作一个列表

1. 在面板或容器下设计一份普通子树作为条目。父级选横排、竖排或网格。自由布局不会自动错开副本。
2. 在父级的“动态列表”填写数组来源，如 `player.inventory`。选择一个直接子节点，唯一字段默认 `id`。其他子节点保持单份。清空数组来源关闭列表。
3. 在子树里给文字绑定 `$item.name`，给图片绑定 `$item.icon`。支持 `$key`、从 0 开始的 `$index` 和嵌套字段。条目中的按钮动作可写 `use:{$key}`。用“条件与属性绑定”设置显示、交互条件（如 `$item.enabled`）及颜色等属性。父级禁用会传给子级基础控件。
4. 切到预览，在底部“模拟数据”填入下方 JSON 并应用。也可以追加、移除或清空列表。没有数据来源值时才使用预览模拟数量，显式空数组会保持为空。多分辨率窗口也会展开列表。
5. 预览的临时修改不会保存。要让示例下次打开就有数据，在预设 JSON 的 `previewContext` 中提供同样的对象。正式游戏由模块传入 context。示例中的 `demo:*` 动作由`scripts/demos/Dynamic.ts` 和 `runtimeExamples.logic.ts` 处理，游戏业务逻辑由宿主接收事件。

```json
{
  "player.inventory": [
    {"id": "sword", "name": "铁剑", "enabled": true},
    {"id": "key", "name": "钥匙", "enabled": false}
  ]
}
```

### 给列表条目挂脚本

在条目子树上正常挂载脚本。运行时按键创建独立实例，排序和同键数据更新保留脚本状态。删除数据会销毁对应实例，重新加入同键会创建新实例。用 `this.ui.requireNode('bag').list.getByKey('potion')` 查找条目，用 `list.instances` 读取当前顺序。订阅 `list.onCreated` 时会先收到现有条目，`list.onRemoved` 可监听释放，两个订阅都返回取消函数。

在父容器的「动态列表」中给脚本输入选择数据路径。输入名 item、index、key 默认对应 `$item`、`$index`、`$key`。其他输入可填写条目路径或上下文路径。例如背包的 `listInputs` 为 `{"slot.entry":"$item"}`，按钮动作 `slot.use` 只调用所在格子的脚本。运行时在节点属性中查看副本来源、条目键、索引和脚本状态。

### 游戏模块接入

```ts
const overlay = await ui.open({
  id: 'backpack', presetKey: 'runtime_demo_inventory',
  context: { items, empty: !items.length },
  // 背包示例在本地模拟消耗。正式接入时可由条目脚本调用 this.ui.send 通知宿主。
});
overlay.update({ items: nextItems, empty: !nextItems.length });
const tree = overlay.nodes;
tree.batch(t => {
  t.createNode({ id: 'status', type: 'label', props: { content: '已同步' } });
  t.setLayout('status', { mode: 'absolute', x: 40, y: 12, width: 180, height: 32, zIndex: 10 });
});
tree.onRemove('status', releaseStatusResources);
tree.removeNode('status');
overlay.dispose();
```

- `update(context)` 替换整个绑定上下文。优先读取完整键，再按点号逐层查找。条目动作的第三个参数有 `item/key/index/listId/sourceId`。每行需要稳定且唯一的字符串或数字键，重复、缺键的行会跳过并警告。
- `getNode/hasNode/getChildren/findNodes` 查询节点。动态生成的行由源数组管理，使用数据键操作，避免保存内部生成 ID。编辑原稿可使用其原始 ID。
- `createNode/removeNode/clearChildren/cloneNode/cloneSubtree` 修改普通节点树。复制返回 `{id, ids}`，其中 ids 为源 ID 到新 ID 的 Map。内部导航、滚动目标和列表条目引用跟随复制。
- `setProps/setLayout/setVisible/setEnabled/setParent/setSiblingIndex` 修改节点。绑定值优先于静态值。同步 `batch` 合并刷新，异常退出整批回滚。用 `onRemove` 注册清理逻辑，关闭覆盖层时统一释放。快照仅供读取。
- 列表更新会遍历数据，依靠稳定键保持已有条目的 React 状态。当前没有虚拟滚动或节点池。

## 精准操作与布局

- 在视图设置中分别开关边缘、中心、间距和同尺寸吸附。移动与缩放时显示辅助线，阈值为 6 个屏幕像素。Shift 暂停吸附。旋转、翻转、缩放变换下保留手动拖动，避免布局框与视觉边缘不一致时误吸附。
- 单选后按 Alt 显示父级边距，移到同级节点测量间距，Ctrl+Alt 可量到画布。点击数字输入间距，负值表示重叠。受自动排列控制的节点只能测量。
- 画布上方“对齐与分布”可指定选区、父级、画布、安全区或关键节点。等距按实际空隙分配，中心等距按中心点分配。可输入横纵间距、紧排、统一尺寸或设置网格列数。
- 在布局检查器启用锚点，点“画布编辑锚点”拖四角、整体手柄或轴心。支持按当前位置或矩形边缘反推锚点，拉伸轴直接显示边距。
- 同级自由节点多选后右键“转换为布局容器”。已有容器的“布局转换”可按现有矩形估算顺序、内距及平均间隔，或解除自动布局并保留当前矩形。转换会规整不规则摆放，可撤销检查。
- 子节点布局支持反向、主轴空间分配、换行、网格自动列数、填满、跨格及末行对齐。跨行时为避免重叠不偏移末行。基线依据字号、行高与内边距估算。自适应主轴按内容确定尺寸，没有固定的换行边界。
- 选中自动排列子项展开“尺寸约束与外边距”。弹性与收缩权重默认 0，按主轴分配，达到上下限后重新分配。在画布拖到同级节点前后可改变顺序。
- 右键“隔离编辑”聚焦子树，Esc 逐层返回。右键“临时隐藏（仅编辑）”保留布局占位，画布工具栏可全部恢复。切换预设后清除临时视图，运行时可见性不变。

## 预览与历史

“多分辨率”可并排比较、添加自定义尺寸、拖动宽高滑条和同步选择。越界提示按当前渲染矩形判断，包括有意放在视口外的滚动内容。“模拟数据”使用绑定路径作为 JSON 键，可以填入空列表、大列表等测试值或应用到主预览。极端文本、缺图等快捷场景只替换对比窗口内的基础组件。模拟覆盖保存在本次页面会话，不修改预设。

“历史”显示当前操作、保存位置和受影响节点 ID，支持点击回退、恢复保存版本、创建与恢复临时快照。跨预设移动要求两端的历史位置一致，回退后新建分支会丢弃原重做链。临时快照不会写入磁盘。

## 批量编辑与迁移

- Ctrl+F 按名称、ID 或类型查找节点。双击名称或按 F2 重命名，右键可展开全部子节点。检查器中的备注随节点保存。
- 多选后编辑共同属性。右键属性或属性组可复制、粘贴。数值支持 `1920/2` 和 `+=10`，相对运算按每个节点原值计算。拖动数值标签时按 Shift 加速、Ctrl 微调。
- Ctrl+P 打开预设管理，按分组、收藏、最近打开或未保存筛选。归档可恢复，运行时仍能读取原文件。
- 在层级树右键选择“跨预设复制 / 移动…”。子树内部的引用会随新 ID 更新，跨边界引用需要复查。移动后撤销或重做会同步更新两个预设。若另一侧有更新，先撤销那边的后续编辑，或按 Ctrl+Shift+S 保存全部改动。Ctrl+S 只保存当前预设。遇到磁盘版本冲突，先导出本地修改再重新加载比对。
- 打开“资源”查找图片和字体。图片可拖放或应用到选中节点。图集支持手动选区、网格切片和裁去透明边缘，预设保存原图路径和像素选区，原图保持不变。

## 手工搭建与布局

在“添加 UI → 基础”中直接选择九宫格图片、平铺图片或填充图片。选中图片后可以随时切换六种模式。九宫格按原图像素设置四条切线，平铺宽度为 0 时使用原图，填充比例为 0 到 1。

“添加 UI → 布局”提供横向、纵向、网格、矩形裁剪、滚动和内容自适应容器。这些入口使用普通容器和不同的初始设置。已有容器、面板也可以在“子节点布局”切换排列方式。

自动排列按层级树顺序计算，跳过隐藏节点和勾选“脱离父级自动布局”的节点。网格控制格子宽高。内容自适应按参与排列的子节点尺寸、间距和内边距计算。自适应轴上的拉伸子节点使用尺寸差值，避免父子尺寸循环依赖。

滚动容器默认纵向排列，保持滚动方向的窗口尺寸固定。在“预览”中滚动，在编辑模式通过“编辑时展开内容”查看窗口外的节点。编辑器不保存滚动位置。

## 九宫格与交互

选中九宫格图片或使用九宫格背景的面板，选择原图后，在“切片边距（像素）”打开“编辑九宫格切线”。拖动四条切线，或选中切线后按方向键微调。点“应用切片”一次提交四个边距，取消或 Esc 放弃草稿。

“基础 → 按钮”可以设置颜色或图片状态。“交互”提供透明点击区、开关、互斥选项、滑动条、滚动条、输入框、数值输入框和下拉框。互斥选项填写相同组名，滚动条指定滚动目标并匹配方向。叠在按钮上的装饰可在“变换”中开启点击穿透。

在预览模式测试操作。选一个控件开启“默认焦点”，使用方向键或标准手柄十字键、左摇杆移动焦点，手柄 A 键确认。自动导航按屏幕位置寻找可交互控件，手动导航需分别指定目标。输入框保留原生文本编辑键。变化动作支持 `{value}`，例如 `settings:volume:{value}`。宿主通过 `onAction(action, value)` 接收变化，预览操作不修改预设默认值。

## 战斗 HUD · 基础布局

选择预设 `combat_hud`，或打开本页时带上 `?preset=combat_hud`。行动轴由一条轨道和六个独立头像组成，从左到右显示本回合的普通行动、额外行动、巨龙行动，以及下一回合的预览。玩家面板和巨龙部位面板中的血肉、油脂也各自是可编辑的资源条。可在对象树中展开分组，或通过“添加 UI → 战斗”复用头像、轨道与资源条。

主菜单有攻击、技能、物品、防御和逃跑。点击技能或物品进入相应列表，选中条目后确认，或点击返回取消。预览时，点击攻击或选定需要目标的条目才显示部位列表，选定有效部位后才可确认。切换菜单、返回或执行后清空目标。编辑模式保留部位列表方便布局。预览中，防御结束我方行动并使下次反击伤害减半，逃跑结束演示。普通行动和额外行动用完后点击“结算敌方行动”。战斗结束后可重新开始，底栏可随时重置。编辑模式显示静态属性，预览时 `metadata.runtime = "combat-preview"` 会为 `combat.*` 绑定提供本地演示数据。数值、角色和行动均来自 `combatPreview.ts`，不读写战斗存档或 TOML。组件向宿主发送 `combat:target:序号`、`combat:menu:main|skills|items`、`combat:select:行动ID`和 `combat:confirm`。

## 编辑器结构

`UiPreviewCanvasLab.tsx` 持有 UI 文档、选择、编辑操作和演示会话。
`UiPreviewWorkbench.tsx` 管文档栏、两侧浏览/属性区域、可调宽分隔条、常驻设置面板、问题与状态栏。
`uiPreviewWorkspace.ts` 规范化和恢复独立于文档的本地工作区偏好。

左侧只显示对象树；右侧默认展开文档设置（预设、可视区域与安全区）和视图设置（参考框、网格和吸附），可独立折叠并记住状态。
预制 React 组件位于 `core/ui/prefabs/`，自动扫描 `.ui.tsx` 文件，以目录层级生成右键“添加 UI”菜单。工作区空白处按鼠标位置添加根节点，右键 UI 或树节点添加子节点；对象栏按钮打开同一菜单。详见[预制件规范](../../../core/ui/prefabs/README.md)。
编辑模式的右键菜单同时提供复制、剪切、粘贴与删除，支持整个选区和完整子树。右键已选节点保留多选；空白处粘贴以鼠标位置定位，右键对象则粘贴为其子节点。剪贴板保留在当前编辑会话中，可跨预设粘贴；复制产生新 ID，剪切后粘贴可保留未占用的 ID，并消费剪切内容。批量剪切、粘贴、删除各占一个撤销步骤；锁定节点或后代阻止剪切/删除，锁定目标阻止粘贴。
对象树支持 Shift＋↑/↓ 按当前可见顺序扩展、收缩连续选区（含搜索过滤后的结果），普通 ↑/↓ 改为单选，Shift 点击也支持连续选择。Ctrl/Cmd＋C、X、V 和 Delete 执行同一套剪贴板/删除操作；输入框和可编辑文本内保留原生键盘行为。
选中 UI 时，组件属性面板位于两个设置面板上方；切换选择会将右侧滚动到顶部，没有选择时直接显示设置。
文档设置的“界面预设”通过下拉菜单切换所有预设，顶部只显示当前名称及保存状态；新建输入默认收起。加载、新建与切换预设不自动选择节点，直接显示设置。切换保留各预设的会话草稿与独立撤销记录，“保存全部”统一持久化。
开发环境通过当前 Vite 服务的 `/api/dialogue-preview-presets` 读取、保存到 `config/uiPreviewPresets/`：每个预设一个 JSON，`index.json` 登记文件与名称；新建后保存也会写入索引。无需额外启动 4550–4600 端口的数据服务。正式构建读取打包预设，不提供磁盘写入。
公共 InspectorSection 的可选受控展开接口用于记住分组状态，未使用该接口的其他 Lab 保持原行为。
侧栏在窄屏作为覆盖面板打开，可通过遮罩或标题收起；“恢复布局”不修改文档。

画布指逻辑设计工作区，内容均为 React DOM，不创建 HTMLCanvasElement。
UiReactEditor.tsx 管 DOM 拾取、移动、尺寸手柄、框选、平移和鼠标中心缩放；
实际组件统一由 core/ui-document/UiDocumentView.tsx 渲染。
设置宽高定义玩家可视区域和根锚点参考，绿色边框显示该范围；工作区不以此裁切，允许负坐标及框外 UI。
整个视口都能开始框选、平移和缩放，参考框与安全区线不接收鼠标。
“适应参考框”随工作区尺寸自动适配并保留框外留白；手动缩放和平移会退出适配模式。
“按实际分辨率”按下时将缩放设为 `1 / window.devicePixelRatio` 并居中、显示参考框。例如 1280×720 的框在屏幕上占 1280×720 个物理像素，补偿系统显示比例与浏览器缩放；框大于工作区时可平移查看。这只校准当前视角，不修改文档分辨率或组件布局。显示比例变化后可再次按下校准。
视图设置可隐藏参考框，显隐作为独立本地偏好恢复，不修改预设。
编辑与预览保持同一棵组件树；前者拦截组件原生交互，后者释放交互。
预览时可直接拖动工作区空白处平移；也可按住空格加左键，或使用鼠标中键，在组件上开始平移。平移手势不会触发组件按钮。
预览时滚轮以鼠标位置为中心缩放工作区；组件通过 `onWheel` 的 `stopPropagation()` 或 `preventDefault()` 接管滚轮后，不触发工作区缩放。
组件通过 registerReactUiComponent 同时注册实现及属性元数据，无须 Canvas 绘制适配。
底部“问题”和层级树标记提示未注册类型、静态本地资源缺失、导航与滚动引用异常。动态绑定和外部地址仍需在运行时验证。

验证：

```text
npx tsc --noEmit -p tsconfig.ui-preview.json
node --experimental-strip-types --test labs/standalone/ui-preview-canvas-lab/uiPreviewWorkspace.test.mjs core/ui-document/*.test.ts
node codex-tools/runElectronVerification.mjs codex-tools/verifyUiPreviewWorkbench.cjs
node codex-tools/runElectronVerification.mjs codex-tools/verifyUiPreviewCanvasLab.cjs
npm run test:ui-bindings-webgl
```

浏览器验证需要已有 127.0.0.1:1184 开发服务；在隔离会话中操作并拦截正式预设写请求。
verifyUiPreviewCanvasLab.cjs 是 verifyReactUiLayoutLab.cjs 的兼容入口；后者禁止 getContext，
验证零 Canvas、React 组件注册、编辑态交互隔离、真实指针移动/缩放和预览动作。
报告和多尺寸截图在 `node_modules/.cache/ui-preview-workbench-*`。
后续规划见 [工作台改版方案](../../../docs/ui-preview-workbench-redesign.md) 和
[React 组件规范](../../../docs/react-game-ui-component-spec.md)。

组合式 Lab 可通过 `ui-runtime` 服务加载本编辑器保存的预设，复用相同 React 组件并覆盖 3D 视口；参考 `labs/composable/dungeon-ui-overlay-lab/` 和 `labs/kit/README.md` 的接入说明。预览数据、运行时数据与游戏业务状态各自独立。

数据绑定面板列出组件声明的可绑定属性，可启用或解除绑定、编辑语义数据名称和模拟值；绑定生效时属性区标记静态备用值。模拟值以数据名为键，供同名绑定共享，进入 UI 文档历史并随预设保存；清除模拟值后使用绑定备用值，再回退静态属性。整备演示会话可关闭以查看模拟值。运行时使用模块提供的上下文，不读取模拟数据，也不修改 Lab 共享内存。自定义预制件通过 `bindableFields` 声明实际支持的绑定属性；组件如何读取绑定、如何在模块中提供数据，见[预制件的数据绑定示例](../../../core/ui/prefabs/README.md#给组件添加数据绑定)。

### 从节点查找逻辑

选中节点，点击「节点属性 → 脚本与组件逻辑 ↓ → 组件逻辑 ↗」查看组件使用的 TypeScript 函数。这个入口只在有对应辅助文件时显示。修改 `.logic.ts` 会影响使用它的所有预设。它们从参数读取数据并生成显示内容、可用状态和动作名，静态画布也能调用。只修改某个预设的行为时，点击挂载实例上的文件名。辅助文件不能单独挂载。

| 预设 | 普通脚本，路径相对 `config/uiPreviewPresets/scripts/` | 外部操作举例 |
| --- | --- | --- |
| 12 个对白布局 | `dialogue/Dialogue.ts` | `layer.call('dialogue.showLine', { label: '向导', text: '出发吧' })` |
| 存档列表 | `save/SaveMenu.ts` | `layer.setInputs({ data: model }, 'save')`，删除需先选择并确认 |
| 战斗 HUD、角色整备 | `shared/InteractiveSurface.ts` | `layer.call('combat.patch', { 'combat.menu': 'skills' })`，整备实例名为 `equipment` |
| 回合管理、行动顺序 | `combat/TurnManager.ts`、`combat/Timeline.ts` | 输入 `turn/roster/phases` 或调用 `timeline.display` 传入顺序和游标 |
| 地图信息、小地图 | `hud/MapHud.ts`、`hud/Minimap.ts` | 输入 `mapId/statusText` 或 `sourceModel/horizontal/vertical/settings` |
| 操作提示、消息栏 | `hud/Hints.ts`、`hud/Messages.ts` | 输入 `rows`，也可调用 `hints.press` 或 `messages.append` |
| 像素面板、五个布局示例 | `shared/PixelFrame.ts`、`shared/Layout.ts` | 调用 `panel.frame`、`layout.resize`，运行中可测试窄布局并恢复 |
| 三个动态示例 | `demos/Dynamic.ts` | `layer.call('demo.add')`，运行时批量添加由预览脚本提供 |
| 队伍属性、装备、背包 | `party_attributes/PartyAttributes.ts`、`party_equipment/Controller.ts`、`party_inventory/Controller.ts` | 由对应 Lab 模块传入队伍、物品定义和回调 |

`this.ui.context` 读取宿主通过 `context` 或 `update` 传入的原始字段。脚本在 `bindings()` 中输出对应的显示字段，再由装饰器成员提供实例字段。外部应为同一字段选定一个数据来源。普通脚本可用 `this.ui.send(action, value, item)` 将请求交回宿主，预览环境不会向宿主转发。原始 `onAction` 处理后返回 true 可以防止重复发送。战斗 HUD 和整备的 `command` 事件用于观察，返回 false 让预览或游戏继续处理动作。

实际读写存档、运行对白会话、切换地图和执行战斗规则由游戏模块负责。存档演示仅修改当前预览中的样例，停止运行即丢弃。
