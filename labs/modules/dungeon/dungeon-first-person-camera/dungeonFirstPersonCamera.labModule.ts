import type { LabModule } from '@/labs/kit';
import { setupDungeonFirstPersonCameraSystem } from './dungeonFirstPersonCamera.system';

export const dungeonPlayerCameraLabModule: LabModule = {
  id: 'dungeon-player-camera',
  dependencies: ['player-movement', 'dungeon-map-loader'],
  setup: setupDungeonFirstPersonCameraSystem,
};

/** @deprecated 新 Lab 应使用 dungeon-player-camera；此 ID 仅保留旧组合配置兼容。 */
export const dungeonFirstPersonCameraLabModule: LabModule = {
  id: 'dungeon-first-person-camera',
  dependencies: ['dungeon-player-camera'],
  setup() {},
};
