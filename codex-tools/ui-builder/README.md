# AI 制作 UI 预设

本目录提供制作规范与组件查询工具。正式资源是 `config/uiPreviewPresets/` 中的 UI Document V2。工具不进入游戏运行时，支持创建 UI Document V2 和局部修改已有 V2 预设。

## 接到制作请求时

1. 明确用户要独立改动的内容。先列节点树，分别安排背景、装饰、图标、标题、实际数值、按钮和重复条目。可以在工作中完成，不需要等用户确认。
2. 查看目标预设、索引、相近范例及宿主模块提供的真实数据和事件。修改现有预设时保留未涉及的节点 ID、父子关系、布局、样式、绑定和交互。保存新预设时同步索引。不要覆盖其他手工调整。
3. 运行 `npm run ui:catalog` 查看分类和替代方案，运行 `npm run ui:catalog -- group label` 只读所需类型。按下表选择组件。优先交付可在层级树中逐项选中的文档。
4. 普通制作任务默认只改预设数据。已有专用组件可以按原有用途维护。新界面只有在用户明确要求或存在基础节点无法承担的渲染、交互、宿主协议时才使用专用能力。说明限制并将专用部分缩到最小，其他内容保持独立。新增 React 组件前先评估通用组件是否值得补足。不能因为 JSON 长、命名相似或写 JSX 更快就封装整屏。
5. 在编辑器检查关键元素能否单独移动、换图、改文字样式、重新绑定。检查预览中的真实输入、空数据、长文本和交互。保留有用的语义分组，避免为了提高基础组件占比堆空节点。对列表只做一次行模板。交付时说明仍依赖的专用能力及原因。

## 用 TypeScript 新建预设

入口为 [index.ts](index.ts)，支持目录中全部组件类型的 TypeScript 补全。完整示例见 [example.ts](example.ts)。在仓库根目录运行 `node --experimental-strip-types codex-tools/ui-builder/example.ts` 只向终端输出 JSON，不写入预设。

一次性脚本放在仓库根目录下的 `.asset-migration/`，按以下相对路径导入。先验证文档，再按实际任务需要保存。示例使用 Node 24。

```ts
import { createUI, saveNewUI } from '../codex-tools/ui-builder/index.ts';

const ui = createUI('team_status', {
  name: '当前行动队伍',
  canvas: { width: 1280, height: 720 },
  previewContext: { 'turn.currentTeamName': '先遣队' },
});
const card = ui.add('panel', { id: 'team', name: '队伍卡' })
  .rect(40, 24, 320, 96).anchor(0, 0)
  .css('background: #18232c; border-radius: 8px;');
card.add('label', '标题').rect(16, 8, 288, 28).props({ content: '当前行动队伍' });
card.add('label', { id: 'team-name', name: '队伍名称' })
  .rect(16, 40, 288, 40).bind('text', 'turn.currentTeamName', '先遣队')
  .css('color: #75e1bd; font-size: 24px;');
const document = ui.build();
console.log(JSON.stringify(document, null, 2));
// 确认要新增到正式目录时启用下一行
// await saveNewUI(document);
```

| API | 行为 |
| --- | --- |
| `createUI(key, options)` | 指定 name、canvas、previewContext、metadata。省略画布时沿用文档默认的 1600 × 900。 |
| `ui.add(type, nameOrOptions)`、`parent.add(...)` | 返回新节点句柄。可指定 id、name、rect、props、bindings、css、visible、locked、opacity、zIndex。自动 ID 按类型递增，需被引用的节点宜显式命名。 |
| `node.rect(x,y,w,h)` | 相对父节点左上角，默认原点和组件默认尺寸。宽高至少 8。 |
| `node.anchor(x,y,maxX?,maxY?)` | 以最终画布和父级尺寸保持原位置，转换为现有锚点布局。坐标在 0 到 1 之间。 |
| `node.props({...})` | 浅合并属性，属性名以组件目录为准。 |
| `node.css(text)` | 设置整段节点 CSS，空串清除。沿用节点样式检查，Node 环境不提供浏览器 CSS.supports 值校验。 |
| `node.bind(key,source,fallback?)` | 使用目录中声明的绑定键，或通用 visible、enabled 和 prop:字段。数据路径由实际宿主提供。 |
| `node.flow(mode,gap?)` | 容器采用 free、horizontal、vertical 或 grid。可通过 props 设置列数等参数。 |
| `node.list(source,template,key?)` | 使用同一容器的直接子节点句柄作为行模板，默认键为 id。 |
| `ui.build()` | 生成独立 V2 快照，可重复调用。构建与运行无需保存脚本。 |
| `await saveNewUI(document)` | 走现有预设存储接口，新建 JSON 并更新索引。同名时拒绝覆盖。 |

已发布预设仍以 JSON 为准，不要删除后重建来绕过同名保护。

## 结构校验与组合质量

提交前运行 `npm run test:ui-quality`，依次核对组件目录、运行 Builder 测试、只读检查索引中的全部预设。日常可单独检查改动的 Key。

```sh
npm run ui:check
npm run ui:check -- combat_turn_manager dungeon_minimap
npm run --silent ui:check -- --json
npm run ui:check -- --strict combat_turn_manager
```

- 默认有错误时退出码为 1。严格模式下任何建议也会返回 1。JSON 的顶层 ok 反映命令结果，单份报告的 ok 只反映结构错误。读取失败时检查其余可读文件。
- 错误包括无效文档与层级、未注册类型、布局数值异常、已声明字段的类型或范围错误、CSS 解析失败、无效导航、绑定槽、列表变量作用域与模板引用。saveNewUI 要求校验通过。openUI 的 save 允许保留未触及的历史问题，拦截新增错误和改后仍无效的属性。
- 建议包括未声明扩展属性、组件版本差异、缺失的本地图片或字体、列表预览数据问题。仅靠单个固定战斗界面组件加可选容器撑起整个预设时，会列出可选基础组件。专用地图等绘制节点不按数量比例扣分。建议不会自动改变预设。
- createUI 和 openUI 都提供 ui.validate()。也可从 index.ts 导入 validateUI(raw) 检查未经默认值补齐的 V2 JSON。报告含 counts、issues、ok 和 presetKey。每项问题含 severity、code、message，能定位时提供 nodeId 和 field。
- 列表默认用 previewContext 展开验证。传入 ui.validate({context: sample}) 时改用该样本，并提示找不到的全局绑定及列表来源。实际宿主可能在运行时补齐数据。资源检查默认以 public 为根，可传 publicDir，不请求远程资源。仍需在 Lab 检查文字溢出、视觉效果、CSS 浏览器支持与实际交互。


## 局部修改已有 V2 预设

使用 `openUI` 按索引读取一个已有文档。一次性脚本可放在仓库根目录下的 `.asset-migration/`。以下示例默认只预览变更，不改动磁盘。

```ts
import { openUI } from '../codex-tools/ui-builder/index.ts';

const ui = await openUI('combat_turn_manager');
const turn = ui.find('round-number'); // 精确节点 ID，未找到时抛错
console.log(turn.snapshot());
turn.setStyle('color', '#ffd680', '& [data-ui-part="text"]');
console.log(ui.diff());
// 核对 path、before、after 后，执行实际修改任务时启用下一行
// await ui.save();
```

| 操作 | 行为 |
| --- | --- |
| `ui.find(id)`、`ui.findAllByType('label')` | 返回可操作的句柄，批量修改前核对 ID。节点名称可能重复，不能当作定位键。 |
| `node.snapshot()` | 读取节点副本。锚点在 build 时结算，要查看最终布局用 ui.build()。 |
| `node.patch({name, note, visible, opacity, zIndex, props})` | 所有参数可选。props 按属性浅合并，嵌套对象与数组作为单个属性替换。 |
| `node.setStyle('color','gold')` | 仅替换根层最后一条同名声明。第三参数可传完整局部选择器，按原文匹配。没有对应声明就追加。原 CSS 有解析问题时拒绝局部编辑。`css(text)` 仍是明确的整段替换。 |
| `node.bind('text','team.name')`、`node.unbind('text')` | 改绑时不传第三参数会保留旧回退值，解绑只删指定槽。 |
| `parent.add(type, options)` | 添加子节点，保留原有兄弟顺序。 |
| `ui.clone(id)` | 在同级复制子树并返回新根句柄，重映射子树内部的导航、滚动目标与列表模板引用。 |
| `ui.move(id,parentId)` | 父级为 null 时移到根层，默认保持世界位置。传第三参数 false 保留局部布局。父级自动排列仍会影响最终位置。 |
| `ui.remove(id)` | 删除整个子树。外部导航、滚动或列表模板仍指向它时拒绝删除。移动不能拆走列表模板。 |
| `ui.diff()`、`await ui.save()` | 对比上次读取或保存的快照，返回变化路径与前后值。保存返回变化路径数，零变更不写盘。 |

锁定节点和继承锁定的节点不可编辑。移动或删除子树时也检查后代锁定。不要通过删除重建、修改索引或解除锁定来绕过保护。调用失败后若不想保存前面的成功操作，丢弃当前句柄并重新打开。

局部保存针对已落盘的预设。未保存的编辑器草稿不在读取范围内。先检查差异，仅向原始 JSON 合并有变化的字段，保留省略的默认值和未识别的扩展数据。写入使用两空格 JSON 格式，可能调整文件排版，不修改索引。目标文件内容或索引文件映射已改变时停止写入。重新打开后核对差异，再按需要重做修改。存储队列只在同一进程内串行化，不提供跨进程文件锁。

## 组件选择

| role | 用途 | 制作原则 |
| --- | --- | --- |
| layout | group、panel | 无底板用 group，需要底板用 panel。用 props.flow 设置 free、horizontal、vertical 或 grid。 |
| basic | label、image、resource-bar | 默认组合元素。数值、底图与填充需要分别排版时继续拆开。 |
| control | button、click-area、输入和选择控件 | 优先保留原生控件交互。复杂外观可独立组合图片、文字与点击区。 |
| specialized | 对话、战斗、地图、存档等 | 看 usage 和 alternatives。替代项是视觉拆分建议，不能保证替代业务协议。 |

目录的 role 与编辑器菜单独立。例如“基础”菜单下的存档列表仍是专用组件。所有未锁定节点都能按层级规则挂载子节点，自动排列和动态列表只由 group、panel 提供。动态列表配置 props.listSource、listTemplate、listKey，模板必须是直接子节点，数组项键应唯一且稳定。DOM 部件只用于样式定位，无法代替可独立编辑的文档节点。

## 示例决策 · 战斗回合管理

[正式预设](../../config/uiPreviewPresets/combat_turn_manager.json) 由 Builder 组合，根节点 turn 下有五个分区。标题和绑定值均可分别编辑。

```text
panel turn
  group round → round-title + round-number ← turn.round
  group phase → phase-title + phase-value ← turn.phase
  panel current-team → current-team-title + current-team-value ← turn.currentTeamName
  group next-team → next-team-title + next-team-value ← turn.nextTeamName
  group pending-teams → pending-title + pending-list ← turn.pendingTeamNames
```

`turn.pendingTeamNames` 目前是已拼接的字符串，不能直接当作数组。若需要逐队图标或不同样式，先明确新增数组数据契约。回合管理模块将数字格式化为至少两位的 turn.round 显示文本。不要为了这些细节直接使用整块 combat-turn。

标签的静态文案写入 `props.content`，文字绑定用 `bindings.text`，节点样式用顶层 `cssText`。以下只是节点字段片段。

```json
{
  "type": "label",
  "props": { "content": "玩家队伍" },
  "bindings": { "text": { "source": "turn.currentTeamName" } },
  "cssText": "color: #75e1bd; font-weight: 700;"
}
```

## 目录维护

- [component-catalog.json](component-catalog.json) 由真实注册表生成，记录来源文件、菜单、版本、默认尺寸、默认属性、Inspector 字段、显式绑定槽。条件字段标记 conditional 和 visibleByDefault，具体条件以组件实现为准。字段声明不等同于宿主实际提供的数据。
- [guidance.mjs](guidance.mjs) 人工维护用途、分类、示例部件和替代建议。exampleParts 只列典型标识，实际可见部件以编辑器只读 HTML 为准。新类型需补齐分类，删除类型也要移除对应条目。
- 更新定义或分类后运行 `npm run ui:catalog -- --write`，提交生成结果。运行 `npm run test:ui-catalog` 只读核对注册、分类、替代类型和生成数据。此检查不判断具体预设是否组合合理。
- 参考 [UI 制作手册](../../labs/standalone/ui-preview-canvas-lab/UI%20制作手册.md)、[DOM 部件规范](../../core/ui/prefabs/README.md) 和 [UI 预设](../../config/uiPreviewPresets/)。
