import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { EMPTY_OVERLAY, newestOverlay } from '../src/lib/OverlayState.ts';

test('late initial snapshots cannot replace a newer overlay event', () => {
  const current = { ...EMPTY_OVERLAY, revision: 2, imageUrl: 'new', mapName: 'B', visible: true };
  assert.equal(newestOverlay(current, { ...EMPTY_OVERLAY, revision: 1 }), current);
  const cleared = { ...EMPTY_OVERLAY, revision: 3 };
  assert.equal(newestOverlay(current, cleared), cleared);
});
