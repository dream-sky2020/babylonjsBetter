import type { UiPropertyField } from '../../ui-document/uiDocument.types';
import type { UiPrefabMetadata } from './metadata';

const field = (path:string,label:string,control:UiPropertyField['control']='text',group='交互'):UiPropertyField => ({path,label,control,group});
export const interactionDefaults = {
  interactable:true, navigation:'auto', navUp:'', navDown:'', navLeft:'', navRight:'', initialFocus:false, action:'',
};
export const interactionFields:UiPropertyField[] = [
  field('interactable','可交互','checkbox'),field('initialFocus','默认焦点','checkbox'),
  { ...field('navigation','方向导航','select'),options:[{value:'auto',label:'按位置自动'},{value:'manual',label:'手动指定'},{value:'none',label:'关闭'}] },
  ...Object.entries({navUp:'上',navDown:'下',navLeft:'左',navRight:'右'}).map(([path,label])=>({
    ...field(path,label+'方目标','select'),when:(p:Record<string,unknown>)=>p.navigation==='manual',
  })),
];
const states = { hover:'悬停', pressed:'按下', selected:'选中 / 聚焦', disabled:'禁用' };
export const buttonDefaults = {
  ...interactionDefaults, transition:'color', duration:120, selected:false, normalImage:'',
  hoverColor:'#345471',pressedColor:'#101e30',selectedColor:'#315d79',disabledColor:'#444950',
  hoverImage:'',pressedImage:'',selectedImage:'',disabledImage:'',
};
export const buttonFields:UiPropertyField[] = [
  ...interactionFields, field('selected','保持选中','checkbox'),
  { ...field('transition','状态表现','select','按钮状态'),options:[{value:'color',label:'颜色切换'},{value:'image',label:'图片切换'},{value:'none',label:'无'}] },
  {...field('duration','过渡毫秒','number','按钮状态'),min:0,when:p=>p.transition==='color'},
  ...Object.entries(states).map(([key,label])=>({...field(key+'Color',label,'color','按钮状态'),when:(p:Record<string,unknown>)=>p.transition==='color'})),
  ...Object.entries({normal:'普通',...states}).map(([key,label])=>({...field(key+'Image',label,'image','按钮状态'),when:(p:Record<string,unknown>)=>p.transition==='image'})),
];

const kinds = {
  'click-area':'透明点击区', toggle:'开关', radio:'互斥选项', slider:'滑动条', scrollbar:'滚动条',
  input:'输入框', 'number-input':'数值输入框', dropdown:'下拉框',
};
export function controlMetadata(type:keyof typeof kinds):UiPrefabMetadata {
  const fields:UiPropertyField[] = [...interactionFields, field('action',type==='click-area'?'点击动作':'变化动作（{value}）')];
  const defaults:Record<string,unknown> = {...interactionDefaults};
  const add = (key:string,label:string,value:unknown,control:UiPropertyField['control'])=>{
    defaults[key]=value; fields.push(field(key,label,control,'控件设置'));
  };
  if(type!=='click-area') {
    add('accent','强调色','#5facdd','color');
    add('fontSize','字号',18,'number');
    add('textColor','文字色','#ffffff','color');
    add('fill','背景色','#202b38','color');
  }
  if(type==='radio'||type==='toggle') {
    add('content','文字',kinds[type],'text');
    add('checked','默认勾选',false,'checkbox');
    if(type==='radio') add('radioGroup','互斥组名','group1','text');
  } else if(type==='input'||type==='dropdown') {
    if(type==='dropdown') add('options','选项（每行一项）','选项一\n选项二\n选项三','textarea');
    else {
      add('placeholder','占位文字','请输入','text');
      add('maxLength','字数限制（0 不限）',0,'number');
      add('password','密码模式',false,'checkbox');
    }
    add('value','默认值',type==='dropdown'?'选项一':'','text');
  } else if(type!=='click-area') {
    add('minimum','最小值',0,'number'); add('maximum','最大值',100,'number');
    add('step','步长',1,'number'); add('value','默认值',50,'number');
    if(type!=='number-input') add('vertical','纵向',false,'checkbox');
    if(type==='slider') add('showValue','显示数值',true,'checkbox');
    if(type==='scrollbar') add('scrollTarget','滚动目标','', 'select');
  }
  return {
    type, label:kinds[type], category:'交互', version:1, defaultSize:{width:240,height:type==='scrollbar'?20:44},
    fields,createDefaultProps:()=>({...defaults}),
    normalizeProps:raw=>({...defaults,...(raw&&typeof raw==='object'?raw:{})}),
    bindableFields:[{key:'action',label:'动作',propertyPath:'action',valueType:'string'},
      ...('value' in defaults ? [{key:'value',label:'值',propertyPath:'value',valueType:typeof defaults.value==='number'?'number' as const:'string' as const}]:[])],
  };
}
