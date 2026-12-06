import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { ScanSession } from '../src/lib/ScanSession.ts';
import { SerialLoop } from '../src/lib/SerialLoop.ts';
import { IdleResource } from '../src/lib/IdleResource.ts';

class FakeClock {
  next = 0;
  timers = new Map<number, { task: () => void; delay: number }>();
  set(task: () => void, delay: number) { const id = ++this.next; this.timers.set(id, { task, delay }); return id; }
  clear(id: unknown) { this.timers.delete(id as number); }
  fire() { const tasks = [...this.timers.values()]; this.timers.clear(); for (const item of tasks) item.task(); }
}
const tick = () => new Promise<void>((resolve) => setImmediate(resolve));

test('a scan cannot overlap and invalidated results cannot confirm a map', () => {
  const session = new ScanSession();
  const ticket = session.begin()!;
  assert.equal(session.begin(), null);
  session.invalidate();
  assert.equal(session.consider(ticket, { key: 'A', score: 1 }, true), false);
  session.finish();
  assert.notEqual(session.begin(), null);
});

test('fuzzy automatic matches require agreement across readable scans; exact and manual matches do not', () => {
  const session = new ScanSession();
  const ticket = session.begin()!;
  assert.equal(session.consider(ticket, { key: 'A', score: 0.8 }, true), false);
  assert.equal(session.consider(ticket, null, true), false);
  assert.equal(session.consider(ticket, { key: 'A', score: 0.8 }, true), true);
  assert.equal(session.consider(ticket, { key: 'B', score: 0.8 }, true), false);
  assert.equal(session.consider(ticket, { key: 'B', score: 0.8 }, true), true);
  assert.equal(session.consider(ticket, { key: 'C', score: 1 }, true), true);
  assert.equal(session.consider(ticket, { key: 'D', score: 0.8 }, false), true);
});

test('restarting an auto loop waits for the previous task and stopping cancels its timer', async () => {
  const clock = new FakeClock();
  const loop = new SerialLoop(clock);
  let finish!: () => void;
  let calls = 0;
  loop.start(async () => { calls++; await new Promise<void>((resolve) => { finish = resolve; }); return 100; });
  await tick();
  loop.start(async () => { calls++; return 200; });
  await tick();
  assert.equal(calls, 1);
  finish();
  await tick();
  assert.equal(calls, 2);
  assert.equal(clock.timers.size, 1);
  assert.equal([...clock.timers.values()][0].delay, 200);
  loop.stop();
  clock.fire();
  await tick();
  assert.equal(calls, 2);
});

test('OCR is reused during a short idle period and released after its idle timeout', async () => {
  const clock = new FakeClock();
  let created = 0;
  const destroyed: number[] = [];
  const pool = new IdleResource(async () => ++created, async (value) => { destroyed.push(value); }, clock);
  assert.equal(await pool.acquire(), 1);
  pool.releaseAfter(15000);
  assert.equal(await pool.acquire(), 1);
  assert.equal(clock.timers.size, 0);
  pool.releaseAfter(15000);
  clock.fire();
  await tick();
  assert.deepEqual(destroyed, [1]);
  assert.equal(await pool.acquire(), 2);
  await pool.dispose();
});

test('disposing during OCR initialization destroys that worker and permits a new one', async () => {
  let finish!: (value: number) => void;
  let count = 0;
  const destroyed: number[] = [];
  const pool = new IdleResource(() => ++count === 1 ? new Promise<number>((resolve) => { finish = resolve; }) : Promise.resolve(2), async (value) => { destroyed.push(value); });
  const pending = pool.acquire();
  const rejected = assert.rejects(pending, /cancelled/i);
  await pool.dispose();
  assert.equal(await pool.acquire(), 2);
  finish(1);
  await rejected;
  assert.deepEqual(destroyed, [1]);
  await pool.dispose();
});
