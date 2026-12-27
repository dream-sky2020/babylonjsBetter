# 组合式 Lab 模块使用指南

在项目根目录运行 `npm run dev`，打开终端显示的地址，从首页进入「组合式 Lab」。第一次使用时，先在独立测试 Lab 跑通预设，再到地牢交互 Lab 验证地图事件。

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
