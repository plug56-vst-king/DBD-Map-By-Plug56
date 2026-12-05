import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { cachedUpdate, RELEASE_PAGE } from '../src/lib/AppUpdate.ts';
const info = { currentVersion: '1.4.0', latestVersion: '1.5.0', updateAvailable: true, releaseUrl: RELEASE_PAGE };
test('update cache expires and cannot survive an app version change', () => {
  const value = { fetchedAt: 1000, info };
  assert.deepEqual(cachedUpdate(value, '1.4.0', 2000), info);
  assert.equal(cachedUpdate(value, '1.4.0', 1000 + 7 * 60 * 60 * 1000), null);
  assert.equal(cachedUpdate(value, '1.5.0', 2000), null);
  assert.equal(cachedUpdate(value, '1.4.0', 500), null);
});
test('malformed cache or a foreign release URL cannot create an update prompt', () => {
  assert.equal(cachedUpdate(null, '1.4.0', 2000), null);
  assert.equal(cachedUpdate({ fetchedAt: 1000, info: { ...info, releaseUrl: 'https://other.test' } }, '1.4.0', 2000), null);
  assert.equal(cachedUpdate({ fetchedAt: 1000, info: { ...info, latestVersion: 'junk' } }, '1.4.0', 2000), null);
});
