import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { shouldRefreshGallery, GalleryCache } from '../src/lib/GalleryCache.ts';

test('gallery cache refreshes initially and after expiration', () => {
  assert.equal(shouldRefreshGallery(null, 10), true);
  assert.equal(shouldRefreshGallery(1000, 1200), false);
  assert.equal(shouldRefreshGallery(1000, 31001), true);
});

test('concurrent gallery reads share one request and refresh after expiration', async () => {
  let calls = 0;
  let now = 100;
  const cache = new GalleryCache(async () => ++calls, () => now);
  assert.deepEqual(await Promise.all([cache.get(), cache.get()]), [1, 1]);
  assert.equal(await cache.get(), 1);
  now += 30001;
  assert.equal(await cache.get(), 2);
});

test('invalidating a pending gallery request prevents stale images from becoming current', async () => {
  let finish!: (value: string) => void;
  let calls = 0;
  const cache = new GalleryCache(() => ++calls === 1 ? new Promise<string>((resolve) => { finish = resolve; }) : Promise.resolve('new'));
  const old = cache.get();
  cache.invalidate();
  assert.equal(await cache.get(), 'new');
  finish('old');
  assert.equal(await old, 'new');
  assert.equal(await cache.get(), 'new');
});
