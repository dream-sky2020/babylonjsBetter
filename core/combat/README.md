# Combat 测试数据规范

修改 TOML 字段、默认值或引用关系时，同步更新本文和对应示例。
当前 [index.ts](index.ts) 负责回合顺序和行动次数。战斗 UI Lab 已在玩家队伍中计算装备的固定属性加成。物品使用和消耗仍是数据约定。

## 文件与 ID

| 文件 | 内容 | 引用方式 |
| --- | --- | --- |
| [test-attributes.toml](test-attributes.toml) | 属性显示规则 | 通过完整路径匹配角色属性与装备加成 |
| [test-characters.toml](test-characters.toml) | 战斗 UI Lab 的角色模板 | `characters.A` 对应玩家队伍的角色 ID `A` |
| [test-teams.toml](test-teams.toml) | 队伍、角色属性与状态、共享库存、装备栏 | `sharedInventory.potion = 3` 表示队伍持有 3 瓶治疗药水 |
| [test-playerable-character-single-example.toml](test-playerable-character-single-example.toml) | 单角色我方队伍，含 A 的属性、状态、共享库存与装备栏 | 使用与 test-teams.toml 相同的队伍结构 |
| [test-emeny-character-single-normal-example.toml](test-emeny-character-single-normal-example.toml) | 单个普通敌人 D，含属性、状态、个人库存与装备栏 | 使用与 test-teams.toml 相同的队伍结构 |
| [test-dragon.toml](test-dragon.toml) | 巨龙各部位的归属、属性、状态与装备栏 | 队伍用 `compositeFiles` 引入，部位按角色 ID 区分 |
| [test-items.toml](test-items.toml) | 物品、直接使用选项和可选的装备规则 | `[items.potion]` 定义物品 ID `potion` |
| [test-skills.toml](test-skills.toml) | 能力、主动技能及资源消耗 | `[skills.heal]` 定义技能 ID `heal` |
| [test-item-single-example.toml](test-item-single-example.toml) | 单个物品样例，标准仪式杖 `standardRitualStaff` | 战斗内调用 `standardAttack`，使用时不消耗杖 |
| [test-skill-single-example.toml](test-skill-single-example.toml) | 单个技能样例，标准攻击技能 `standardAttack` | 供标准仪式杖的使用选项引用 |
| [test-statuses.toml](test-statuses.toml) | 状态字段与触发规则 | `[statuses.poison]` 描述中毒及其触发时机 |

ID 区分大小写。库存用物品 ID，技能引用用技能 ID，显示名称可独立修改。等级用正整数，库存数量用非负整数。

## 物品与装备

物品用 `name`、`description` 和 `tags` 表示名称、描述和分类标签。按需添加以下子表。

| 子表 | 何时使用 | 示例 |
| --- | --- | --- |
| `items.<id>.skills` | 持有物品时提供的能力或技能 | 铁剑的 `cutting = 3` 可供任务判断 |
| `items.<id>.use` | 从背包或允许使用物品的仓库直接操作 | 战斗内投掷铁剑，战斗外查看铁剑 |
| `items.<id>.equipment` | 定义可装备物品的栏位、条件与加成 | 双手巨剑占两个手部栏位 |
| `items.<id>.equipment.skills` | 装备生效后额外提供的技能 | 铁剑的 `slash = 1` 和 `thrust = 1` |

两种 `skills` 表都按 `技能ID = 等级` 填写。直接使用菜单只读取 `use`。

装备的 `slotTypes` 列出可接受的栏位类型，对应角色栏位的 `type`。`slotCount` 是同时占用的栏位数。例如力量戒指可选一个 `ring` 或 `finger` 栏位。
拥有装备且栏位匹配、允许装入时即可穿戴，不检查角色属性。`attributes` 和 `combat.<类别>` 填固定加值，负值表示降低，缺省为 0。
角色栏位的 `canEquip`、`canUnequip`、`canActivate` 分别控制装入、卸下和生效。

## 直接使用与物品消耗

```toml
[items.ironSword.use]
battle = [{ id = "throwSword", level = 1, consume = 1, paySkillCost = false }]
field = [{ id = "inspectSword", level = 1, consume = 0, paySkillCost = false }]
```

- `battle` 对应战斗内，`field` 对应战斗外。两个字段都用数组。省略或空数组表示不可用，一项直接执行，多项按数组顺序显示技能名称供选择。
- 每个选项的 `id` 必须指向主动技能，`level` 指定本次发动的等级。
- `consume` 是选中该项后消耗的当前物品数量，非负整数，默认 0。填 0 仍需持有物品，填 2 则至少需要两件。只扣选中项，不能把所有选项相加。
- `paySkillCost` 是每个使用选项独立的布尔值，省略时默认为 `false`，跳过技能 `cost` 的资源检查和扣除。仅在设为 `true` 时才检查并支付技能消耗。物品数量、场景限制和其他发动条件仍然有效。

## 技能与角色资源消耗

```toml
[skills.fireball]
name = "火球术"
description = "向一名敌人发射火球，造成血肉损失。等级越高，攻击力加成越高。"

[skills.fireball.cost]
grease = 10
```

- `type = "ability"` 仅提供等级供查询，例如切割。
- 物品直接使用的场景由 `use.battle` 和 `use.field` 指定。
- `cost` 按角色资源 ID 填写每次发动消耗的非负数。未配置的资源消耗为 0。示例中的火球术需要角色支付 10 点油脂，目前没有物品引用它。

假设某个物品选项调用火球术，四种配置的结果如下。

| `consume` | `paySkillCost` | 消耗物品 | 消耗油脂 |
| --- | --- | --- | --- |
| 1 | `true` | 1 件 | 10 点 |
| 1 | `false` | 1 件 | 0 点 |
| 0 | `true` | 0 件 | 10 点 |
| 0 | `false` | 0 件 | 0 点 |

**结算约定**。发动前检查选中项需要支付的全部消耗和其他发动条件。取消或条件不足时不扣除任何消耗。成功发动后按配置扣除一次，未命中不返还。

## 标准攻击的目标、请求数据与返回数据

[test-skill-single-example.toml](test-skill-single-example.toml) 是标准仪式杖引用的单技能示例。以下字段是数据约定，运行时尚未接入技能结算。

- `category` 标明技能分类，`damageType` 标明伤害属性。
- `targeting` 指定手动选择一名未死亡的敌人，攻击一次。该示例省略无关的筛选、随机和扩散字段。
- `inputs` 下的键名直接作为公式变量名。`source` 从释放者（`caster`）或目标（`target`）读取当前属性，`type` 指定类型，`required` 指定是否必填。角色的 `combat` 对应 `teams.attributes.<角色 ID>.combat`。
- `outputs.damage` 返回本次血肉损失增量，按 `max(0, attack - defense)` 计算。`operation = "add"` 表示将增量累加到 `targetField` 指定的 `target.statuses.fleshLoss.value`，对应 `teams.statuses.<目标 ID>.fleshLoss.value`。

标准攻击没有额外的冷却、次数限制、资源消耗或倍率参数，因此省略 `limits`、`costs` 和 `params`。物品是否消耗自身、是否支付技能消耗仍由物品的使用选项决定。

## 技能与状态的效果说明

在技能或状态自身的 `description` 中用自然语言说明目标、时机和结果。多个效果按发生顺序写清楚。文字供设计和阅读使用，不参与运行时求值。等级、资源消耗和触发次数由相应字段记录。

```toml
[skills.slash]
name = "斩击"
description = "挥动武器斩击一名敌人，造成血肉损失。等级越高，攻击力加成越高。"
```

### 状态字段

| 状态 ID | 字段 fields | 说明 |
| --- | --- | --- |
| `fleshLoss` | `value` | 当前血肉损失，初始为 0，无法行动阈值待定 |
| `incapacitated` | 无 | 战斗不能。状态存在时无法行动，仍可被攻击或治疗 |
| `poison` | `value`、`stacks`、`uses` | 分别记录毒素值、层数和剩余触发次数 |
| `baseCritical` | `value` | 保留最近一次基础暴击判定的值，每次判定覆盖旧值 |

所有异常状态统一保存在队伍的 `statuses.<角色ID>` 下。角色的 `attributes.<角色ID>.flesh` 仍是血肉总量，`attributes.<角色ID>.combat.fleshLoss` 仍是攻防参数。

基础暴击首次判定时写入 `statuses.<角色ID>.baseCritical.value`，攻击结束后保留。下次判定直接覆盖，即使新值为 0 也照常写入。`attributes.<角色ID>.combat.baseCritical` 仅保存判定所需的攻防参数。

```toml
# test-teams.toml
[teams.statuses.A.fleshLoss]
value = 0

# test-dragon.toml
[statuses.dragonTail.fleshLoss]
value = 0
```

加载巨龙时，将各部位的 `statuses` 按角色 ID 合入所属队伍。尾部受伤不会改变头部或躯体的血肉损失。

战斗不能用空表表示。例如在角色 A 所属队伍下添加 `[teams.statuses.A.incapacitated]` 即表示 A 战斗不能，移除该表表示解除。无需填写数值或布尔开关。当前样例无人初始战斗不能。自动添加、解除和禁止行动的逻辑尚未接入。

```toml
[statuses.poison]
name = "中毒"
description = "每个完整回合结束时，中毒者受到一次血肉损失攻击。中毒层数越高，伤害越高。"
fields = ["value", "stacks", "uses"]

[statuses.poison.trigger]
timing = "roundEnd"
consumeUses = 1
removeAtZeroUses = true
```

`roundEnd` 指整个回合结束。队伍之间交接行动权时不触发。每次发作后按 `consumeUses` 扣减剩余次数，`removeAtZeroUses` 为真时次数耗尽就解除中毒。未设置剩余次数时不按次数移除。

### 尚未接入的效果

投掷油脂瓶提到的易燃状态尚未定义。查看铁剑预期发布事件 `combat.sword.inspected`（版本 1，物品 ID 为 `ironSword`）。石障计数测试对应地图 `dungeon_dialogue_test` 已登记的变量 `dialogue-gate-count`。这些行为目前只作文字说明。

## 修改后检查

1. 解析所有 TOML，核对库存、装备、物品使用选项引用的 ID。
2. 检查等级、消耗数量与 `paySkillCost` 的类型和取值。
3. 核对技能和状态说明与使用场景、触发时机及文档示例是否一致。

## 战斗 UI Lab 角色属性

在 `test-characters.toml` 中用 `[characters.<ID>.attributes]` 声明任意数值属性。支持嵌套表，例如 `combat.fleshLoss.attack`。状态和护盾放在 `statuses` 中。队伍按 ID 初始化角色，存档后保留各自的基础值。单角色示例和独立战斗测试仍使用原有的队伍内嵌格式。

玩家队伍的 `getAttributes(id)` 返回基础值与当前装备加成之和。用 `readAttribute(values, 'combat', 'fleshLoss', 'attack')` 读取单项，缺失路径返回 0。装备的 `equipment.attributes` 加到普通属性，`equipment.combat` 加到同名战斗分组。多格装备要求全部占用格允许生效，只计算一次。同款装备独立穿戴时分别计算。

B 的基础属性没有 `precision`。装备铁剑后该属性为 1，卸下后不再列出，读取结果为 0。

## 属性显示规则

`attribute-definitions` 读取 [test-attributes.toml](test-attributes.toml)。修改显示规则不影响属性计算或角色存档。

- `[groups]` 定义分组。组的 `section` 选择现有的 `general` 或 `combat` 页，组名作为分组标题。没有可见属性的组自动隐藏。组内属性名省略与标题相同的“组名·”前缀。
- `[attributes]` 以属性路径为键。嵌套路径要加引号，如 `"combat.fleshLoss.attack"`。每项填写显示名 `name`、分组 `group`、组内顺序 `order`、`visible` 和 `showWhenZero`。
- 先按组的 `order`，再按组内的 `order` 升序排列。同序的组或属性按键名排序。
- 未登记或 `visible = false` 的属性不展示。角色面板对 `showWhenZero = true` 的缺失属性也显示 0。装备和仓库仅列出有加成或换装发生变化的可见属性。
