# 组合式 Lab 对话模块

[模块目录](../../README.md) · [对话画布编辑器](../../../standalone/dialogue-map-canvas-lab/README.md) · [技能特效模块](../skill-effect/README.md)

`dialogue` 负责运行对话预设，处理对白推进、分支、条件、计算、事件和动作。要改剧情请打开对话画布编辑器，要验证玩家看到的界面和实际调用，请在组合式 Lab 中运行。

## 第一次测试

1. 启动开发服务器，打开[对话测试 Lab](http://127.0.0.1:1184/labs/composable/dialogue-test-lab/index.html)。如果端口不同，用终端显示的地址。
2. 在面板选择 `dialogue_test`，入口选 `greeting`，UI 选 `default_dialogue_ui`，点击「开始测试对话」。应看到向导的对白。
3. 按 Enter 或空格继续，出现选项时按 1–9 或直接点击。长按不会跳过多句，更多选项可在列表中滚动查看。
4. 按 Esc 结束，再点「开始测试对话」可从入口重试。要测试地图调查、障碍物或实体写回，请切换到[地牢交互 Lab](../../../composable/dungeon-interaction-lab/main.ts)。

## 在对白之间播放特效

现成示例见[鸣雷宝箱](../../../../config/dialogueMapPresets/thunder_chest_demo.json)。在地牢交互 Lab 加载 `dungeon_interaction_test`，站在 (7,2) 面向北方，按 E 调查 (7,1) 的箱子。选择「触碰雷纹」后播放「落雷三连」，结束后显示收尾对白。也可在对话测试 Lab 选择 `thunder_chest_demo` 的 `intro` 入口单独测试。

以「向导施法 → 护盾播完 → 下一句」为例。独立对话测试 Lab 和地牢交互 Lab 都已装配 `skill-effect`。

1. 在对话画布编辑器里打开自己的预设，在两段对白之间插入动作节点，把前一段的出口接到动作节点，再把动作节点接到下一段。
2. 选择「调用公开服务操作」→「播放特效」，选择「复苏护盾」（`demo_renew_guard`），勾选「等待播放结束」。只想让特效与下一句同时出现时，取消勾选。
3. 保存对话预设，在对话测试 Lab 选中它和对应入口，开始测试。推进第一段后应看到护盾，播完才进入第二段。画布内的流程模拟不渲染特效。
4. 如果要在后续节点提前结束特效，播放时填入分组 `guide.guard` 并取消等待，后续动作选择「停止分组特效」并填同一分组。等待期间无法推进到同一路径的停止节点。

独立测试支持这两条特效指令。其他需要地图的动作仍由地图执行器处理。自建 Lab 需要把特效模块加入宿主，详见[服务动作与参数](../skill-effect/README.md#地图和对话中的服务动作)。

## 配置与界面

[测试 Lab 配置](../../../../config/labs/dialogue-test-lab.json) 的 `modules.dialogue` 支持以下字段。示例给出模块默认值。

```json
{
  "preset": "dialogue_test",
  "entry": "greeting",
  "ui-preset": "default_dialogue_ui",
  "display-mode": "viewport"
}
```

`preset` 是对话预设 Key，`entry` 是该预设中的入口节点 ID。`ui-preset` 选择界面预设，`display-mode` 可填 `viewport`（铺满视口）或 `fit`（等比缩放）。

对白、选项、条件与事件通过同一运行时推进。发布卡调用 Lab 通信；等待卡按协议、来源、关联 ID 和字段筛选下一次匹配，并可设置超时出口。允许移动的等待会隐藏对话并释放输入，命中后恢复界面；Esc、取消、切图和卸载会清理等待。地牢交互 Lab 在 (12,9) 的调查点使用 `village_gate` 验证任务事件、石障操作和踏板等待。

「UI 预设」根据当前入口判断兼容性。所有界面需要可见正文绑定 `dialogue.text`；入口能走到选项时，还需要可见的「对话操作与选项」绑定 `dialogue.choices`。姓名、头像与继续按钮可按样式选用；纯对白可用键盘推进。地图可指定自己的 UI，留空沿用 Lab 的 `dialogue.ui-preset`。不兼容的配置会说明原因，运行不会打开对应的覆盖层。

「UI 显示模式」在下次开始对话时生效，并随 Lab 配置保存。

## 从其他模块启动对话

宿主的 `catalog` 需要提供 `dialogueLabModule` 和它依赖的 `uiRuntimeLabModule`，可参考[测试入口](../../../composable/dialogue-test-lab/main.ts)。调用模块声明 `dependencies: ['dialogue']`，在 `setup(context)` 获取服务，在交互回调中启动。

```ts
import { LAB_DIALOGUE } from '@/labs/modules/shared/dialogue/dialogue.service';
import type { LabContext } from '@/labs/kit/labKit.types';

export function createGreeting(context: LabContext) {
  const dialogue = context.services.get(LAB_DIALOGUE);
  return async () => {
    if (dialogue.inspect().busy) return;
    await dialogue.start({
      presetKey: 'dialogue_test',
      entryNodeId: 'greeting',
      uiPresetKey: 'default_dialogue_ui',
    });
  };
}
```

- `await start()` 等待启动处理。要判断整段剧情是否结束，读取 `inspect().status` 或用 `subscribe` 监听 `ended`、`cancelled`、`error`，卸载时调用订阅返回的取消函数。启动失败也要捕获异常。
- `next()` 继续，`choose(id)` 接收选项 ID，`cancel()` 取消。三者返回布尔值，表示本次请求是否被接受。
- `inputs` 传入剧情参数，`seed` 可固定会话随机种子。需要地图执行能力时，由地牢接入层提供 `map`。参数、存档和状态结构见[服务类型](dialogue.service.ts)。
- UI 按钮使用下文列出的 UI 操作。地图启动对话请选「开始对话」，无需手写 `dialogue.start` 服务指令。

## 运行机制

- `core/dialogue-runtime/DialogueSession.ts`：只读编译后的剧情快照，管理对白、选择、效果节点及流程推进；不依赖 DOM、Lab 或编辑器。
- `dialogue.effects.ts`：对接 Lab 通信及地图适配层，执行效果并返回下一节点。
- `dialogue.runtime.ts`：加载、打开 UI、管理输入占用及取消/错误/卸载清理。可以不创建测试面板而独立安装。
- `dialogue.panel.ts`：只负责选择配置、发起开始/取消请求和显示状态。游戏播放不从控件读取参数。
- `dialogue.labModule.ts`：适配现有预设仓库、编译器、ui-runtime 和键盘仲裁，注册 `LAB_DIALOGUE` 服务。

一次开始请求捕获配置；播放期间改参数只影响下一次开始。保存 Lab 配置不启动、取消或重新加载当前对话。模块参数选择不是剧情进度，当前对话状态不写入配置或预设。

调用 `start()` 时省略的参数沿用当前 Lab 的配置。一个模块实例同时只运行一段对话，启动中再次请求会拒绝。

对话覆盖层使用 modal 模式阻止场景鼠标输入，键盘锁只放行对话消费者。完成、取消、UI 加载失败和卸载均释放锁。不会主动暂停其他游戏系统的模拟。取消或卸载时迟到的异步 UI 会立即销毁，不会重新打开。

## UI 预设绑定

UI 编辑器把底部对话、顶部对白、居中叙事和地图角色气泡分别列为无头像、左侧头像、右侧头像三套预设，共十二套。每组使用同一段模拟正文。逐句布局根据当前对白的 `portrait` 和 `portrait.side` 选择对应差分。顶部和底部的底板、正文框与头像组按画面水平中线镜像，共用字体、颜色与间距，分支选项向画面中心展开。有头像时对白标签在头像正上方。十二套预设的「结束对话」与「继续」都位于正文右下角。等待选择时，右下角显示「结束对话」。

| 数据名 | 内容 |
| --- | --- |
| `dialogue.label` | 当前对白标签 |
| `dialogue.portrait` | 当前对白头像的 JSON，未配置时为 `null` |
| `dialogue.text` | 当前完整对白 |
| `dialogue.choices` | `[{ id, text }]` 的 JSON 字符串 |
| `dialogue.canAdvance` | 0 或 1，当前是否可以继续 |

新预制组件 `对话/DialogueActions.ui.tsx` 自动出现在 UI 编辑器添加菜单，按数据渲染任意数量的选项，并发送 `dialogue.next`、`dialogue.cancel` 和 `dialogue.choose:<编码后的选项ID>`。选项和继续按钮通过语义绑定连接，不依赖 UI 节点 ID。姓名牌和对白框沿用现有 text 绑定。

已有 UI 预设的 `dialogue.speaker` 绑定仍可读取同一标签。登记内存 `dialogue.current` 通过 `label` 提供该值，也接受旧字段路径 `speaker`。

对白行的可选 `portrait` 包含图片资源路径 `src` 和可选的 `crop`。裁切框的 `x`、`y`、`width`、`height` 使用原图像素，坐标原点是左上角。省略裁切框时显示整图，省略头像字段时隐藏头像。可选的 `side` 为 `left` 或 `right`，省略时居左。对话 UI 预设决定两侧布局的具体位置和尺寸。编辑器流程预览和游戏 UI 共用裁切渲染。

### 立绘与 CG

对白可选填 `visuals`。每行只写本句发生的变化，换卡和换对话框布局时延续画面，结束或取消时清空。

- `characters` 按立绘实例 ID 存放更新。首次出现需要 `src`，之后可单独改图、`crop`、`position`、`scale` 或 `zIndex`。坐标以演出视口左上为 `(0, 0)`、右下为 `(1, 1)`，可超出范围。图片底边中心对齐坐标。新实例默认 `position: { "x": 0.5, "y": 1 }`、`scale: 1`、`zIndex: 0`。默认立绘高度约为 16:9 演出区的 78%。实例值为 `null` 时撤下该立绘，`characters: null` 清空整组，`crop: null` 改为使用整图。
- `characters.<实例 ID>.crop` 以原图左上角为原点，按像素填写整数，例如 `{"x":0,"y":0,"width":1426,"height":1444}`。宽高必须为正，区域越界时该立绘不显示。省略时沿用上句范围，首次省略则显示整图。
- `illustration` 使用 `src` 和可选的 `fit`（默认 `cover`，也可用 `contain`），`illustration: null` 撤下 CG。
- `transition` 使用 `kind: "fade"` 或 `"move"` 和 `durationMs`，分别用于图片淡入淡出和立绘位置／大小变化。省略时即时更新。

在对话地图编辑器的单句属性面板展开「立绘与 CG」，编辑 JSON 后点击「应用演出更新」。在编辑器或组合式对话测试 Lab 选择「对白演出测试 · 立绘与 CG」，从「地牢场景 · 立绘与 CG」播放。第 2 句从透明 PNG `resources/龙猫立绘.png` 和 `resources/主角立绘.png` 裁出两名角色的正面。第 5 句更新 `dragon` 的 `crop`，切换到同一张 PNG 的背面。第 1 句和第 7 句使用同一张 CG `resources/测试用cg用例.png`，分别演示 `cover` 和 `contain`。演出层的图像和层级渲染由两个入口共用。

### 逐句对白布局

可选的 `presentation.kind` 为 `bottom`、`top`、`centered` 或 `actor-bubble`。省略后沿用启动时选定的界面。角色气泡的 `presentation.anchor.kind` 支持 `interaction-target`、`player` 和 `entity`，其中指定实体需要填写 `entityId`。交互目标由地图交互传入，标签字段仍用于文字显示。

角色气泡跟随可见角色的实时投影。当前角色在画面外、地图没有提供锚点或找不到实体时，回退到该段对白选定的常规界面。居中叙事和气泡出现选项时使用底部选项布局。

## 常见问题

| 现象 | 检查方法 |
| --- | --- |
| 能看到正文，选项不显示 | 检查所选 UI 是否有可见的 `dialogue.choices` 绑定，确认当前入口确实能走到分支。 |
| 一直停在等待节点 | 检查 `inspect().waiting`、事件来源、关联 ID 和筛选值。允许移动的等待会暂时隐藏界面。 |
| 提示需要当前地牢地图 | 在地牢交互 Lab 通过地图事件启动。仅选择同一份对话预设不会自动提供地图上下文。 |
| 再次启动提示对话正在播放 | 先结束当前会话或按 Esc。修改面板配置后要重新启动才生效。 |

## 验证

- `npm run test:dialogue-runtime`：独立会话、分支、非法入口/不支持节点、无面板运行、取消/失败/卸载与异步清理。
- `npm run typecheck:lab-settings`：模块和 UI 组件类型。
- `npm run build:dialogue-test`，再 `npm run test:dialogue-test-webgl`：构建页面通过 file:// 实际点击测试按钮，检查对白、选项、键盘和重启；禁止网络请求，不改正式预设。
- 报告和截图：`node_modules/.cache/dialogue-test.json` / `dialogue-test.png`。

该构建是完整 Lab 验证产物，包含工作台，不是去除编辑器的正式发行包。
