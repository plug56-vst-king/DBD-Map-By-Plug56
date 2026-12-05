export interface RuntimeClock {
  set(task: () => void, delay: number): unknown;
  clear(handle: unknown): void;
}

export const runtimeClock: RuntimeClock = {
  set: (task, delay) => setTimeout(task, delay),
  clear: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
};
