import { runtimeClock, type RuntimeClock } from './RuntimeClock.ts';

export class SerialLoop {
  private generation = 0;
  private timer: unknown = null;
  private pending: Promise<void> = Promise.resolve();
  private clock: RuntimeClock;
  private active = false;

  constructor(clock: RuntimeClock = runtimeClock) { this.clock = clock; }
  get running() { return this.active; }

  start(task: () => Promise<number>, onError: (error: unknown) => void = console.error) {
    this.stop();
    this.active = true;
    const generation = this.generation;
    const run = () => {
      this.timer = null;
      this.pending = this.pending.then(async () => {
        if (generation !== this.generation) return;
        let delay = 5000;
        try { delay = await task(); } catch (error) { onError(error); }
        if (generation === this.generation) this.timer = this.clock.set(run, Math.max(0, delay));
      });
    };
    run();
  }

  stop() {
    this.active = false;
    this.generation++;
    if (this.timer !== null) this.clock.clear(this.timer);
    this.timer = null;
  }
}
