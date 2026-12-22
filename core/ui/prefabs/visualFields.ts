import { layoutDefaults } from '../../ui-document/uiAutoLayout.ts';
import { layoutFields } from './layoutFields.ts';
import type { UiPropertyField } from '../../ui-document/uiDocument.types';

type Props = Record<string, unknown>;
type Field = UiPropertyField;
const number = (path: string, label: string, min = 0, step = 1): Field => ({ path, label, control: 'number', min, step });
const color = (path: string, label: string): Field => ({ path, label, control: 'color' });
const check = (path: string, label: string): Field => ({ path, label, control: 'checkbox' });
const select = (path: string, label: string, choices: Record<string, string>): Field => ({
  path, label, control: 'select', options: Object.entries(choices).map(([value, label]) => ({ value, label })),
});
const section = (group: string, fields: Field[], when?: (p: Props) => boolean): Field[] =>
  fields.map(field => ({ ...field, group, when }));
const sides = (prefix: string) => ['Top', 'Right', 'Bottom', 'Left'].map((side, i) => number(prefix + side, ['上','右','下','左'][i]));
const edges = (prefix: string, initial: number) => Object.fromEntries(sides(prefix).map(f => [f.path, initial]));

export const imageDefaults = {
  sourceRect: null, spriteName: '',
  src: '', imageMode: 'contain', pixelated: false, ...edges('slice', 12), sliceScale: 1, centerFill: true,
  amount: 1, direction: 'right', tileSize: 0,
};
export const imageFields = [
  ...section('图片', [
    { path: 'src', label: '图片资源', control: 'image' },
    select('imageMode', '显示模式', { contain: '保持比例', cover: '覆盖裁剪', stretch: '拉伸', sliced: '九宫格', tiled: '平铺', filled: '填充' }),
    check('pixelated', '像素采样'),
  ]),
  ...section('切片边距（像素）', [...sides('slice'), number('sliceScale', '边框倍率', 0.01, 0.1), check('centerFill', '填充中心')], p => p.imageMode === 'sliced'),
  ...section('平铺', [number('tileSize', '单块宽度（0 原图）')], p => p.imageMode === 'tiled'),
  ...section('填充', [
    { ...number('amount', '比例', 0, .01), max: 1 },
    select('direction', '方向', { right: '向右', left: '向左', up: '向上', down: '向下', radial: '顺时针' }),
  ], p => p.imageMode === 'filled'),
];

const shadow = { shadow: false, shadowColor: '#00000080', shadowX: 1, shadowY: 2, blur: 3 };
const shadowFields = [
  ...section('效果', [check('shadow', '启用阴影')]),
  ...section('阴影', [color('shadowColor','颜色'), number('shadowX','偏移 X',-999), number('shadowY','偏移 Y',-999), number('blur','模糊')], p => !!p.shadow),
];

export const panelDefaults = {
  ...layoutDefaults, ...shadow, ...imageDefaults, backgroundMode: 'solid', gradientEnd: '#00000000', angle: 180,
  borderStyle: 'solid', separateEdges: false, ...edges('edge', 1), separateCorners: false,
  topLeft: 8, topRight: 8, bottomLeft: 8, bottomRight: 8, inset: false, spread: 0, clipChildren: false,
};
export const panelFields = [
  ...layoutFields,
  ...section('背景', [select('backgroundMode','模式',{ solid:'纯色', gradient:'渐变', image:'图片' }), color('fill','底色')]),
  ...section('渐变', [color('gradientEnd','结束颜色'), number('angle','角度',-360)], p => p.backgroundMode === 'gradient'),
  ...imageFields.map(f => ({ ...f, when: (p: Props) => p.backgroundMode === 'image' && (!f.when || f.when(p)) })),
  ...section('边框', [color('stroke','颜色'), select('borderStyle','样式',{ solid:'实线', dashed:'虚线', dotted:'点线', none:'无' }), check('separateEdges','独立边宽')]),
  ...section('边框', [number('strokeWidth','宽度',0,.5)], p => !p.separateEdges),
  ...section('边框', sides('edge'), p => !!p.separateEdges),
  ...section('圆角', [check('separateCorners','独立圆角')]),
  ...section('圆角', [number('cornerRadius','半径')], p => !p.separateCorners),
  ...section('圆角', [number('topLeft','左上'),number('topRight','右上'),number('bottomLeft','左下'),number('bottomRight','右下')], p => !!p.separateCorners),
  ...shadowFields,
  ...section('阴影',[check('inset','内阴影'),number('spread','扩散',-999)], p => !!p.shadow),
];

export const labelDefaults = {
  ...shadow, fontFamily: 'Microsoft YaHei', fontAsset: '', weight: 500, italic: false, underline: false, strike: false,
  align: 'left', vertical: 'center', letterSpacing: 0, lineHeight: 0, wrap: true, preserveLines: false,
  overflow: 'hidden', maxLines: 0, outlineWidth: 0, outlineColor: '#000000',
  ...edges('pad', 0), padLeft: 4, padRight: 4, autoSize: false, minFontSize: 10,
};
export const labelFields = [
  ...section('内容', [{ path:'content', label:'显示文字', control:'textarea' }]),
  ...section('字体', [
    { path:'fontFamily',label:'系统字体',control:'text' }, { path:'fontAsset',label:'字体资源（优先）',control:'font' },
    number('fontSize','字号',1), { ...number('weight','字重',100,100), max:900 }, color('textColor','文字颜色'),
    check('italic','斜体'),check('underline','下划线'),check('strike','删除线'), check('autoSize','自动缩小'),
  ]),
  ...section('字体',[number('minFontSize','最小字号',1)],p => !!p.autoSize),
  ...section('排版', [
    select('align','水平对齐',{left:'左',center:'中',right:'右',justify:'两端'}),
    select('vertical','垂直对齐',{start:'上',center:'中',end:'下'}),
    number('letterSpacing','字距',-100,.5), number('lineHeight','行高（0 自动）'),
    check('wrap','自动换行'),check('preserveLines','保留换行'),number('maxLines','最多行数（0 不限）'),
    select('overflow','溢出',{hidden:'裁剪',visible:'显示',ellipsis:'省略号'}),
  ]),
  ...section('内边距', sides('pad')),
  ...section('文字描边',[number('outlineWidth','宽度',0,.5),color('outlineColor','颜色')]),
  ...shadowFields,
];
