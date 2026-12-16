import type { SceneEnvironmentModel, SceneEnvironmentVector3 } from '../../../core/scene/sceneEnvironment.types.ts';

export function snapModelPosition(position: SceneEnvironmentVector3, grid: SceneEnvironmentModel['grid'], before?: SceneEnvironmentVector3): SceneEnvironmentVector3 {
  if (!grid) return position;
  const axis = (i: number) => {
    // A one-sided resize can move a center pivot half a cell off-grid.
    if (before && Math.abs(position[i] - before[i]) < 1e-7) return before[i];
    const step = grid.step[i], origin = grid.origin?.[i] ?? 0;
    return step ? origin + Math.round((position[i] - origin) / step) * step : position[i];
  };
  return [axis(0), axis(1), axis(2)];
}
