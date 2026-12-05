import { runtimeClock, type RuntimeClock } from './RuntimeClock.ts';

export class IdleResource<T> {
  private value: T | null = null;
  private creating: Promise<T> | null = null;
  private generation = 0;
  private timer: unknown = null;
  private create: () => Promise<T>;
  private destroy: (value: T) => Promise<unknown>;
  private clock: RuntimeClock;

  constructor(create: () => Promise<T>, destroy: (value: T) => Promise<unknown>, clock: RuntimeClock = runtimeClock) {
    this.create = create;
    this.destroy = destroy;
    this.clock = clock;
  }

  acquire(): Promise<T> {
    this.cancelTimer();
    if (this.value !== null) return Promise.resolve(this.value);
    if (this.creating) return this.creating;
    const generation = this.generation;
    const creation = this.create().then(async (value) => {
      if (generation !== this.generation) {
        await this.destroy(value);
        throw new Error('OCR initialization cancelled');
      }
      this.value = value;
      return value;
    }).finally(() => { if (this.creating === creation) this.creating = null; });
    this.creating = creation;
    return creation;
  }

  releaseAfter(delay: number) {
    this.cancelTimer();
    if (this.value === null && !this.creating) return;
    this.timer = this.clock.set(() => { void this.dispose().catch(console.error); }, delay);
  }

  async dispose() {
    this.cancelTimer();
    this.generation++;
    this.creating = null;
    const value = this.value;
    this.value = null;
    if (value !== null) await this.destroy(value);
  }

  private cancelTimer() {
    if (this.timer !== null) this.clock.clear(this.timer);
    this.timer = null;
  }
}
