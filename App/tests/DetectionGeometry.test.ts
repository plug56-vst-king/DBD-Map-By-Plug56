import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { editRegion } from '../src/lib/DetectionGeometry.ts';
const region = { x: 0.2, y: 0.3, width: 0.3, height: 0.2 };
test('drawing backwards creates the same normalized rectangle', () => {
  const result = editRegion(region, { x: 0.8, y: 0.9 }, { x: 0.4, y: 0.6 }, 'draw');
  assert.equal(result.x, 0.4); assert.equal(result.y, 0.6);
  assert.ok(Math.abs(result.width - 0.4) < 1e-8);
  assert.ok(Math.abs(result.height - 0.3) < 1e-8);
});
test('moving preserves size and clamps the entire region inside the image', () => {
  const result = editRegion(region, { x: 0.2, y: 0.3 }, { x: 3, y: -4 }, 'move');
  assert.equal(result.x, 0.7); assert.equal(result.y, 0);
  assert.equal(result.width, 0.3); assert.equal(result.height, 0.2);
});
test('corner resize keeps the opposite corner fixed and enforces minimum size', () => {
  const result = editRegion(region, { x: 0.2, y: 0.3 }, { x: 1, y: 1 }, 'nw');
  assert.ok(result.width >= 0.0099 && result.height >= 0.0099);
  assert.ok(Math.abs(result.x + result.width - 0.5) < 1e-8);
  assert.ok(Math.abs(result.y + result.height - 0.5) < 1e-8);
});
test('drawing at an edge never produces an empty or out-of-image region', () => {
  const result = editRegion(region, { x: 1, y: 1 }, { x: 2, y: 2 }, 'draw');
  assert.ok(result.x >= 0 && result.y >= 0 && result.width > 0 && result.height > 0);
  assert.ok(result.x + result.width <= 1 && result.y + result.height <= 1);
});
