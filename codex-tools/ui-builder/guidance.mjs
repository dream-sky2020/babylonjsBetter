// Authoring policy is independent of folder names and the editor's menu.
// Parts are useful examples, not a guarantee that conditional elements are mounted.
const entry = (role, usage, parts = '', alternatives = []) => ({
  role, usage, exampleParts: parts ? parts.split(' ') : [], alternatives,
});
const control = (usage, parts) => entry('control', usage, parts);
const specialized = (usage, parts, alternatives) => entry('specialized', usage, parts, alternatives);

export const guidance = {
  group: entry('layout', '无底板的层级、横排、竖排、网格、滚动或动态列表'),
  panel: entry('layout', '需要底板的容器，支持自动布局和动态列表', 'root background-image'),
  label: entry('basic', '独立文字、标题、数字和绑定文本', 'root text'),
  image: entry('basic', '图标、装饰、九宫格和填充图片', 'root'),
  'resource-bar': entry('basic', '通用数值条，标签、数值和填充需独立排版时拆为图片与标签', 'root label value fill'),
  button: control('标准文字按钮，绑定动作', 'root'),
  'click-area': control('自定义组合按钮的透明点击区域', 'root'),
  input: control('文本输入', 'root'),
  'number-input': control('带数值范围的输入', 'root'),
  dropdown: control('固定选项下拉选择', 'root option'),
  toggle: control('布尔开关', 'root control'),
  radio: control('同组互斥选择', 'root control'),
  slider: control('调节数值', 'root range value'),
  scrollbar: control('联动滚动容器', 'root range value'),

  'dungeon-minimap': specialized('需要实时绘制地牢图时使用，外框与说明独立组合', 'root', ['panel','label']),
  'bottom-pixel-panel': specialized('需要专用像素边框采样时使用，普通底板优先九宫格', 'root surface fallback', ['panel','image']),
  'input-hints': specialized('设备按键图集和按下态，静态操作提示可组合', 'hint key label', ['group','image','label']),
  'lab-save-list': specialized('已有存档槽协议与确认流程，普通列表用行模板', 'records row name actions status', ['panel','group','label','button']),
  'message-list': specialized('已有消息栏协议，普通消息数组用动态列表', 'root message', ['group','label']),
  'dialogue-panel': specialized('固定对话主题底板，普通背景用面板', 'root', ['panel']),
  'dialogue-box': specialized('固定对话正文框', 'accent content text', ['panel','label']),
  'dialogue-actions': specialized('现有对话选择与继续事件协议', 'choice footer cancel advance', ['group','button']),
  nameplate: specialized('对话姓名牌和空值隐藏', 'root text', ['panel','label']),
  text: specialized('兼容对话文字，通用文字用 label', 'root', ['label']),
  icon: specialized('对话内置符号，普通图标用图片', 'arrow speaker symbol', ['image','label']),
  portrait: specialized('对话头像取图协议，普通头像用图片', 'root initials', ['image']),

  'combat-turn': specialized('固定行动条。新回合管理界面拆为回合、阶段、队伍与待行动区', 'round-number phase-value current-team team-name pending-list', ['panel','group','label']),
  'combat-player': specialized('固定玩家状态卡', 'portrait name meter fill', ['panel','image','label','resource-bar']),
  'combat-monster': specialized('固定怪物图片与说明', 'image caption', ['image','label']),
  'combat-log': specialized('固定战斗记录', 'title previous message', ['panel','label']),
  'combat-commands': specialized('固定战斗菜单与确认事件', 'command label cost confirm', ['group','button','label']),
  'combat-targets': specialized('固定部位选择与血量', 'target name health-value meter', ['group','button','resource-bar']),
  'combat-order': specialized('固定双回合行动轴，队列数组可用动态列表', 'track unit avatar name cursor', ['group','image','label']),
  'combat-order-track': specialized('战斗行动轨道和回合分界', 'round-number progress cursor split', ['panel','image','label']),
  'combat-portrait': specialized('战斗头像与行动状态', 'avatar tag name', ['image','label','click-area']),
  'combat-stat-bar': specialized('带危险阈值的战斗资源条', 'fill label value', ['resource-bar','label']),
};
