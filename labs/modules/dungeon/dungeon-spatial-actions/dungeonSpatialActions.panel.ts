import type { LabContext } from '../../../kit/labKit.types.ts';
import { createLabField } from '@/labs/kit';

export function createDungeonSpatialActionsPanel(context: LabContext) {
  const panel=context.ui.addPanel('spatial-example','空间动作验证');
  const scenario=document.createElement('select');
  for(const [value,label] of [['push','推动'],['swap','换位'],['narrow','窄道换位']])scenario.add(new Option(label,value));
  const actor=document.createElement('select');for(const [value,label] of [['$dungeon-player','蓝色角色'],['box','橙色箱子'],['peer','绿色角色']])actor.add(new Option(label,value));
  const status=document.createElement('p'),summary=document.createElement('pre');summary.dataset.spatialSummary='true';
  panel.content.append(createLabField('验证场景', scenario), createLabField('操控角色', actor), status, summary);
  return {
    scenario, status, panel, summary, actor,
  };
}
