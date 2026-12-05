export interface RegionRect { x: number; y: number; width: number; height: number }
export interface Point { x: number; y: number }
export type RegionDrag = 'draw' | 'move' | 'nw' | 'ne' | 'sw' | 'se';
const MIN_SIZE = 0.01;
const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value));
export function editRegion(region: RegionRect, start: Point, current: Point, mode: RegionDrag): RegionRect {
  const dx = current.x - start.x, dy = current.y - start.y;
  if (mode === 'move') return { ...region, x: clamp(region.x + dx, 0, 1 - region.width), y: clamp(region.y + dy, 0, 1 - region.height) };
  if (mode === 'draw') {
    const x = clamp(Math.min(start.x, current.x), 0, 1 - MIN_SIZE);
    const y = clamp(Math.min(start.y, current.y), 0, 1 - MIN_SIZE);
    return { x, y, width: clamp(Math.max(start.x, current.x) - x, MIN_SIZE, 1 - x), height: clamp(Math.max(start.y, current.y) - y, MIN_SIZE, 1 - y) };
  }
  const right = region.x + region.width, bottom = region.y + region.height;
  const left = mode.includes('w') ? clamp(region.x + dx, 0, right - MIN_SIZE) : region.x;
  const top = mode.includes('n') ? clamp(region.y + dy, 0, bottom - MIN_SIZE) : region.y;
  return {
    x: left, y: top,
    width: (mode.includes('e') ? clamp(right + dx, left + MIN_SIZE, 1) : right) - left,
    height: (mode.includes('s') ? clamp(bottom + dy, top + MIN_SIZE, 1) : bottom) - top,
  };
}
