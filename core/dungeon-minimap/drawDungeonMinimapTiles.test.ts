import assert from 'node:assert/strict';
import test from 'node:test';
import { drawDungeonMinimapTiles } from './drawDungeonMinimapTiles.ts';

test('the reported staircase composes every concave corner before non-integer scaling', () => {
  const model = { width: 4, height: 4, blockedTiles: [0, 1, 3, 5, 6, 7, 10, 11, 15] };
  const atlas = {} as CanvasImageSource;

  for (const size of [16, 23, 24, 29, 32]) {
    let nativeClips: number[][] = [];
    const tileCanvas = {
      width: 0, height: 0,
      getContext: () => ({
        clearRect: () => { nativeClips = []; },
        drawImage: (source: CanvasImageSource, ...args: number[]) => {
          assert.equal(source, atlas);
          assert.equal(args[2], args[6]);
          assert.equal(args[3], args[7]);
          nativeClips.push(args);
        },
      }),
    };
    const blitted = new Map<string, number[][]>();
    const output = {
      canvas: { ownerDocument: { createElement: () => tileCanvas } },
      drawImage(source: unknown, x: number, y: number, width: number, height: number) {
        assert.equal(source, tileCanvas);
        assert.equal(width, size);
        assert.equal(height, size);
        blitted.set(`${x / size},${y / size}`, nativeClips);
      },
    } as unknown as CanvasRenderingContext2D;
    drawDungeonMinimapTiles(output, atlas, model, size, 0, 0);

    assert.equal(tileCanvas.width, 16);
    assert.equal(tileCanvas.height, 16);
    assert.equal(blitted.size, model.blockedTiles.length);
    for (const corner of ['1,0', '2,1', '3,2']) {
      assert.deepEqual(blitted.get(corner)?.at(-1), [96, 21, 8, 11, 0, 5, 8, 11]);
    }
  }
});
