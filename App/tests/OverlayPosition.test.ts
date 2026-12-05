import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { positionFromPointer } from '../src/lib/OverlayPosition.ts';

test('converts drag position to the available space and clamps edges', () => {
  assert.deepEqual(positionFromPointer(50, 25, 100, 50), { x: 0.5, y: 0.5 });
  assert.deepEqual(positionFromPointer(-10, 80, 100, 50), { x: 0, y: 1 });
  assert.deepEqual(positionFromPointer(2, 2, 0, 0), { x: 0, y: 0 });
});
