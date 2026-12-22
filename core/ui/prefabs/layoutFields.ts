import type { UiPropertyField } from '../../ui-document/uiDocument.types';
import { layoutDefaults } from '../../ui-document/uiAutoLayout.ts';

type Field = UiPropertyField;
const group = '子节点布局';
const toggle = (path:string,label:string): Field => ({path,label,control:'checkbox',group});
const number = (path:string,label:string,min=0): Field => ({path,label,min,control:'number',group});
const select = (path:string,label:string,choices:Record<string,string>): Field => ({
  path,label,control:'select',group,options:Object.entries(choices).map(([value,label]) => ({value,label})),
});

export const layoutFields: Field[] = [
  select('flow','排列方式',{free:'自由定位',horizontal:'横向',vertical:'纵向',grid:'网格'}),
  { ...number('columns','列数',1), when:p => p.flow === 'grid' },
  { ...number('cellWidth','格宽',8), when:p => p.flow === 'grid' },
  { ...number('cellHeight','格高',8), when:p => p.flow === 'grid' },
  { ...number('gapX','水平间距'), when:p => p.flow === 'horizontal' || p.flow === 'grid' },
  { ...number('gapY','垂直间距'), when:p => p.flow === 'vertical' || p.flow === 'grid' },
  { ...toggle('stretchCross','拉伸交叉轴'), when:p => p.flow === 'horizontal' || p.flow === 'vertical' },
  ...[
    select('alignX','水平对齐',{start:'左',center:'居中',end:'右'}),
    select('alignY','垂直对齐',{start:'上',center:'居中',end:'下'}),
    number('paddingLeft','左内边距'),number('paddingRight','右内边距'),
    number('paddingTop','上内边距'),number('paddingBottom','下内边距'),
    toggle('fitWidth','宽度适应内容'),toggle('fitHeight','高度适应内容'),
  ].map(field => ({ ...field, when:(p:Record<string,unknown>) => !!p.flow && p.flow !== 'free' })),
  { ...select('viewport','溢出处理',{visible:'显示全部',clip:'矩形裁剪',scrollY:'纵向滚动',scrollX:'横向滚动',scrollBoth:'双向滚动'}),group:'裁剪与滚动' },
  { ...toggle('editOverflow','编辑时展开内容'),group:'裁剪与滚动',when:p => !!p.viewport && p.viewport !== 'visible' },
];

export const groupDefaults = () => ({ ...layoutDefaults });
