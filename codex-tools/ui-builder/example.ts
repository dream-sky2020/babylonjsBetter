import { createUI } from './index.ts';

// All IDs in the list template refer to authored nodes. Runtime rows are transient.
export function buildRoster(){
  const ui=createUI('builder_roster',{
    name:'队伍概览',canvas:{width:1280,height:720},
    previewContext:{teams:[{id:'a',name:'先遣队',hp:72},{id:'b',name:'后援队',hp:48}]},
  });
  const card=ui.add('panel',{id:'roster',name:'队伍面板'})
    .rect(40,40,360,200).anchor(0,0)
    .css('background: #172333; border: 1px solid #465972; border-radius: 8px;');
  card.add('label','标题').rect(16,12,320,32)
    .props({content:'队伍概览'}).css('font-size: 22px; color: #ffd680;');

  const list=card.add('group',{id:'teams',name:'队伍列表'}).rect(16,60,328,124).flow('vertical',8);
  const row=list.add('group','队伍条目').rect(0,0,328,48).flow('horizontal',8);
  row.add('label','队名').rect(0,0,120,48).bind('text','$item.name','队伍');
  row.add('resource-bar','生命值').rect(0,0,200,48)
    .props({content:'HP',maximum:100}).bind('value','$item.hp',0)
    .css('& [data-ui-part="fill"] { background: #64bb99; }');
  list.list('teams',row);
  return ui.build();
}

if(import.meta.main) console.log(JSON.stringify(buildRoster(),null,2));
