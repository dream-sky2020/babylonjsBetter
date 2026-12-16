import { Mesh, SubMesh, Vector3, VertexBuffer } from '@babylonjs/core';
import type { ModelEntity } from '../model/types/model.types.ts';
import type { SceneModelArray } from './sceneEnvironment.types.ts';

// The first three components are positions in the normalized model space.
// The remaining components carry UV sets, normals, tangents and vertex colors.
type Point = number[];
type Band = { start: number; end: number; copies: number };

function split(poly: Point[], axis: number, plane: number): [Point[], Point[]] {
  const lower: Point[] = [], upper: Point[] = [];
  // Assign triangles on a plane to one side only, including vertical faces.
  if (poly.every(p => p[axis] <= plane)) return [poly, upper];
  if (poly.every(p => p[axis] >= plane)) return [lower, poly];
  let a = poly[poly.length - 1];
  for (const b of poly) {
    const d = a[axis] - plane, e = b[axis] - plane;
    if (d * e < 0) {
      const t = d / (d - e);
      const hit = a.map((n, i) => n + (b[i] - n) * t);
      hit[axis] = plane;
      lower.push(hit);
      upper.push(hit);
    }
    if (e <= 0) lower.push(b);
    if (e >= 0) upper.push(b);
    a = b;
  }
  return [lower, upper];
}

function bands(poly: Point[], axis: number, band: Band) {
  const [first, rest] = split(poly, axis, band.start);
  const [middle, last] = split(rest, axis, band.end);
  return [first, middle, last];
}

function mapped(n: number, section: number, copy: number, band: Band, stretch: boolean) {
  if (section === 0) return n;
  const width = band.end - band.start;
  if (section === 2) return n + width * (band.copies - 1);
  return stretch ? band.start + (n - band.start) * band.copies : n + width * copy;
}

/** Clip triangles across the entire asset, not independently per mesh or per material. */
export function sliceModel(entity: ModelEntity, array: SceneModelArray): readonly number[] {
  const border = array.borders ?? { left: 20, right: 20, near: 20, far: 20 };
  const { min, max } = entity.root.getHierarchyBoundingVectors();
  const size = max.subtract(min);
  if (!(size.x > 1e-5 && size.z > 1e-5)) throw new Error('单模型九宫格需要在局部 X、Z 方向都具有宽度');
  if (entity.animationGroups.length || entity.skeletons.length) throw new Error('单模型九宫格仅支持静态模型');
  const xBand = { start: min.x + size.x * border.left / 100, end: max.x - size.x * border.right / 100, copies: array.count[0] - 3 + (array.tail?.[0] ?? 1) };
  const zBand = { start: min.z + size.z * border.near / 100, end: max.z - size.z * border.far / 100, copies: array.count[2] - 3 + (array.tail?.[2] ?? 1) };
  const stretch = array.fill === 'stretch';
  let total = 0;
  for (const mesh of entity.meshes) {
    if (!mesh.getTotalVertices()) continue;
    if (!(mesh instanceof Mesh) || mesh.skeleton || mesh.morphTargetManager || mesh.hasThinInstances) {
      throw new Error('切片需要静态三角网格，不支持骨骼、变形目标或嵌套实例');
    }
    const matrix = mesh.computeWorldMatrix(true).clone();
    if (!matrix.determinant()) throw new Error('切片网格变换不可逆');
    const inverse = matrix.clone().invert();
    const positions = mesh.getVerticesData(VertexBuffer.PositionKind)!;
    const indices = mesh.getIndices();
    const channels = mesh.getVerticesDataKinds().filter(k => k !== VertexBuffer.PositionKind).map(kind => ({
      kind, data: mesh.getVerticesData(kind)!, width: mesh.getVertexBuffer(kind)!.getSize(), out: [] as number[],
    }));
    const read = (index: number) => {
      const i = indices?.length ? indices[index] : index;
      const p = Vector3.TransformCoordinates(Vector3.FromArray(positions, i * 3), matrix);
      const point = [p.x, p.y, p.z];
      for (const channel of channels) for (let j = 0; j < channel.width; j++) point.push(channel.data[i * channel.width + j]);
      return point;
    };
    const vertices: number[] = [], triangles: number[] = [];
    const ranges = mesh.subMeshes.map(sub => {
      const start = triangles.length;
      const end = sub.indexStart + sub.indexCount;
      const from = indices?.length ? sub.indexStart : sub.verticesStart;
      const to = indices?.length ? end : from + sub.verticesCount;
      if ((to - from) % 3) throw new Error('九宫格只支持三角面');
      for (let i = from; i < to; i += 3) {
        const columns = bands([read(i), read(i+1), read(i+2)], 0, xBand);
        for (const [x, column] of columns.entries()) {
          if (column.length < 3) continue;
          for (const [z, poly] of bands(column, 2, zBand).entries()) {
            if (poly.length < 3) continue;
            const nx = x === 1 && !stretch ? xBand.copies : 1;
            const nz = z === 1 && !stretch ? zBand.copies : 1;
            for (let a = 0; a < nx; a++) for (let b = 0; b < nz; b++) {
              // Clip in source space so the last repeat retains its texel density.
              let piece = poly;
              if (a + 1 > nx) piece = split(piece, 0, xBand.start + (xBand.end - xBand.start) * (nx - a))[0];
              if (b + 1 > nz) piece = split(piece, 2, zBand.start + (zBand.end - zBand.start) * (nz - b))[0];
              if (piece.length < 3) continue;
              total += piece.length;
              if (total > 1000000) throw new Error('单模型切片超过 100 万顶点，请减少重复数量或使用拉伸');
              const base = vertices.length / 3;
              for (const point of piece) {
                const local = Vector3.TransformCoordinates(new Vector3(mapped(point[0], x, a, xBand, stretch),
                  point[1], mapped(point[2], z, b, zBand, stretch)), inverse);
                vertices.push(local.x, local.y, local.z);
                let offset = 3;
                for (const { out, width } of channels) for (let j = 0; j < width; j++) out.push(point[offset++]);
              }
              for (let j = 2; j < piece.length; j++) triangles.push(base, base + j - 1, base + j);
            }
          }
        }
      }
      return { material: sub.materialIndex, start, count: triangles.length - start };
    });
    if (!triangles.length) throw new Error('九宫格未找到可切分的三角面');
    // Never mutate the cached prefab or other uses of this GLB.
    mesh.makeGeometryUnique();
    mesh.setVerticesData(VertexBuffer.PositionKind, new Float32Array(vertices));
    for (const channel of channels) mesh.setVerticesData(channel.kind, new Float32Array(channel.out), false, channel.width);
    mesh.isUnIndexed = false;
    mesh.setIndices(triangles);
    mesh.releaseSubMeshes();
    for (const range of ranges) if (range.count) SubMesh.CreateFromIndices(range.material, range.start, range.count, mesh);
    mesh.refreshBoundingInfo();
    mesh.computeWorldMatrix(true);
  }
  return [xBand.end - xBand.start, 0, zBand.end - zBand.start];
}
