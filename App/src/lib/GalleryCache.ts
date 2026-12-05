export function shouldRefreshGallery(lastRefresh: number | null, now: number): boolean {
  return lastRefresh === null || now - lastRefresh >= 30_000;
}

export class GalleryCache<T> {
  private value: { data: T; time: number } | null = null;
  private pending: Promise<T> | null = null;
  private generation = 0;
  private load: () => Promise<T>;
  private now: () => number;

  constructor(load: () => Promise<T>, now: () => number = () => performance.now()) {
    this.load = load;
    this.now = now;
  }

  invalidate() { this.generation++; this.value = null; this.pending = null; }

  get(): Promise<T> {
    if (this.value && !shouldRefreshGallery(this.value.time, this.now())) return Promise.resolve(this.value.data);
    if (this.pending) return this.pending;
    const generation = this.generation;
    const pending = this.load().then((data) => {
      if (generation !== this.generation) return this.get();
      this.value = { data, time: this.now() };
      return data;
    }).finally(() => { if (this.pending === pending) this.pending = null; });
    this.pending = pending;
    return pending;
  }
}
