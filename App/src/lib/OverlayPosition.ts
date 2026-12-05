export function positionFromPointer(x: number, y: number, width: number, height: number) {
  const fraction = (value: number, span: number) => span > 0 ? Math.max(0, Math.min(1, value / span)) : 0;
  return { x: fraction(x, width), y: fraction(y, height) };
}
