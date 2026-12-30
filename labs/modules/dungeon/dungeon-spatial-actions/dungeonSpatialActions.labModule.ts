import type { LabModule } from '@/labs/kit';
import { setupDungeonSpatialActionsSystem, changed } from './dungeonSpatialActions.system';

export const dungeonSpatialActionsLabModule: LabModule={
  id:'dungeon-spatial-actions',events:[{definition:changed,publishes:true}],
  manifest:{kind:'system',responsibility:'统一空间世界与多人动作验收',
    core:[{path:'core/dungeon-actions/dungeonActionEngine.ts',symbols:'DungeonActionEngine',purpose:'唯一动作时间轴与组提交'}],
    services:[],protocols:['dungeon.spatial-example.changed'],scheduling:'simulation 推进、presentation 显示、debug 4Hz'},
  setup: setupDungeonSpatialActionsSystem,
};
