import { Mesh, VertexData, type Scene } from '@babylonjs/core';
import { cornerOutline, type OpenCorners } from '../../../../core/dungeon-space/index.ts';

/** A unit prism in map X/Z coordinates, scaled by the caller's tile layout. */
export function cornerDebugMesh(name: string, corners: OpenCorners, scene: Scene) {
  const ring = cornerOutline(corners);
  const n = ring.length;
  const positions = [-.5, .5].flatMap(h => ring.flatMap(([x, y]) => [x - .5, h, y - .5]));
  const indices: number[] = [];
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    indices.push(i, j, j + n, i, j + n, i + n);
    if (i > 0 && i < n - 1) indices.push(0, j, i, n, n + i, n + j);
  }
  const mesh = new Mesh(name, scene);
  const data = new VertexData();
  data.positions = positions;
  data.indices = indices;
  data.normals = [];
  VertexData.ComputeNormals(positions, indices, data.normals);
  data.applyToMesh(mesh);
  return mesh;
}
