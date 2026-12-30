# 组合式 Lab 模块使用指南

在项目根目录运行 `npm run dev`，打开终端显示的地址，从首页进入「组合式 Lab」。第一次使用时，先在独立测试 Lab 跑通预设，再到地牢交互 Lab 验证地图事件。

## 查看系统源码

左上角按钮可收起或展开源码目录。拖动分隔线调整宽度，双击恢复默认宽度。标签按文件职责简写，跨系统时加上系统名，悬停可查看完整路径。双击标签栏切换最大化，底栏显示当前路径与同步状态。

开发模式下点击模块标题栏「源码」，或从顶栏「系统源码」选择当前 Lab 装配的系统。左侧列出系统文件和依赖，支持切换、查找、复制和最大化。关闭窗口后恢复 Lab 输入。查看器没有写入接口，正式构建不启用。

外部保存文件后，当前标签自动重读，后台标签出现蓝点，切回时读取最新版。文件删除后保留已读内容并标记删除，重命名按删除和新增处理。「重新读取」刷新当前文件，「全部刷新」重新读取目录和打开的文件。看到「已同步」表示文件内容已更新，运行中的系统仍遵循 Vite 原有的热更新或页面刷新行为。

整页刷新后，同一浏览器标签页会尝试恢复打开的文件、阅读位置、目录折叠和最大化状态。手动关闭查看器会清除这份会话记录。禁用浏览器存储或存储空间不足时，恢复功能可能不可用。

模块目录使用 `labs/modules/<分组>/<模块 ID>/`。同一目录下的 TS、TSX、JS、MJS 和 CSS 文件自动收录。目录名与 ID 不同时，在 `labs/kit/sources/sourceIndex.ts` 中补充映射。查看器只展示模块目录和登记的共享面板及样式，不追踪所有外部 import。

以 [回合管理](combat/turn-manager/turnManager.system.ts) 为例，优先从 `*.system.ts` 阅读业务逻辑。系统通过共享内存管理数据，提供操作方法和订阅，脱离 DOM 也能运行。独立算法可以放在同目录辅助文件中。`*.memory.ts` 定义数据与存档，`*.panel.ts` 负责测试控件和交互，样式放在 CSS 中。`*.labModule.ts` 装配依赖、系统、面板与覆盖层，负责生命周期和资源释放。有 JSX 的系统使用 `*.system.tsx`。其余系统沿用 Lab 的 setup 生命周期，在系统入口订阅事件、管理服务并协调面板，交互相关的状态同步可以留在系统中。三类定义模块共用 [摘要面板](shared/definitionSummary.panel.ts)。没有调试控件的系统无需创建独立面板。

玩家摄像机的实现位于 `dungeon-first-person-camera/`，`dungeon-player-camera/` 转发入口并提供投影、协议和服务定义。旧 ID `dungeon-first-person-camera` 与 `dungeon-grid-debug` 只声明依赖，避免重复初始化。对话和技能特效保留各自的 `*.runtime.ts`，由系统入口管理会话和资源。数值规则、可复用算法与渲染仍归各自的领域文件。分离面板时保留设置键、事件与检查点格式。


## 从要做的事开始

| 我要做什么 | 使用指南 | 对应入口 |
| --- | --- | --- |
| 测试对白、选项、头像、立绘或 CG | [对话模块](shared/dialogue/README.md) | [对话测试 Lab](../composable/dialogue-test-lab/main.ts) |
| 调整特效入参、坐标、种子或播放速度 | [技能特效模块](shared/skill-effect/README.md) | [技能特效测试 Lab](../composable/skill-effect-test-lab/main.ts) |
| 让对白结束后播放特效，再继续下一句 | [对话与特效联调](shared/dialogue/README.md#在对白之间播放特效) | 对话测试 Lab 或地牢交互 Lab |
| 调查实体时播放特效，或停止一组特效 | [地图和对话中的服务动作](shared/skill-effect/README.md#地图和对话中的服务动作) | [地牢交互 Lab](../composable/dungeon-interaction-lab/main.ts) |

## 其他已有说明

- 地牢交互与角色行为见 [交互](dungeon/dungeon-interaction/README.md)、[角色](dungeon/dungeon-agent/README.md)。
- 地牢画面见 [玩家相机](dungeon/dungeon-player-camera/README.md)、[俯视视图](dungeon/dungeon-overhead-view/README.md)、[视觉变形](dungeon/dungeon-visual-deformation/README.md)。
- 怪物相关模块见 [怪物模块说明](monster/README.md)。

## 为模块补充文档

每个模块的使用说明放在模块目录的 `README.md`，与实现一起维护。下列提纲可直接复制，按实际功能取舍。更新后在本页加上相对链接。

1. **用途与入口**　模块 ID、已经装配它的 Lab、独立测试入口、需要的其他模块。
2. **第一次使用**　写出真实的预设名、点击顺序、预期画面和结束方式。
3. **配置与保存**　给出配置文件位置、默认值、合法范围，说明哪些设置只在本次测试生效。
4. **跨模块调用**　分别列出可由编辑器选择的指令、代码调用示例、共享数据和取消时的行为。
5. **排查与验证**　列出典型症状、检查位置、最小验证步骤和已有测试命令。
