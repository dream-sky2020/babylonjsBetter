import type { AbstractEngine, Material } from '@babylonjs/core';

const budgets = new WeakMap<AbstractEngine, number>();

export function modelLightBudget(engine: AbstractEngine): number {
  if (engine.isWebGPU || !engine.supportsUniformBuffers) return Infinity;
  const cached = budgets.get(engine);
  if (cached !== undefined) return cached;

  // Each lit shader may use Scene, Material, Mesh and an additional block.
  // Babylon's standard lights need one more block per light in both stages.
  const gl = engine.getRenderingCanvas()?.getContext('webgl2');
  const blocks = gl && Math.min(gl.getParameter(gl.MAX_VERTEX_UNIFORM_BLOCKS),
    gl.getParameter(gl.MAX_FRAGMENT_UNIFORM_BLOCKS), gl.getParameter(gl.MAX_UNIFORM_BUFFER_BINDINGS));
  const budget = blocks && blocks >= 12 ? blocks - 4 : 8;
  budgets.set(engine, budget);
  return budget;
}

export function limitModelLights(materials: readonly Material[], budget: number) {
  if (!Number.isFinite(budget)) return;
  for (const material of materials) {
    if ('maxSimultaneousLights' in material && typeof material.maxSimultaneousLights === 'number'
      && material.maxSimultaneousLights > budget) {
      material.maxSimultaneousLights = budget;
    }
  }
}
