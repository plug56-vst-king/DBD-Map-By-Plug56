export interface OverlaySnapshot {
  imageUrl: string | null;
  mapName: string | null;
  visible: boolean;
  revision: number;
}

export const EMPTY_OVERLAY: OverlaySnapshot = { imageUrl: null, mapName: null, visible: false, revision: 0 };

export function newestOverlay(current: OverlaySnapshot, incoming: OverlaySnapshot): OverlaySnapshot {
  return incoming.revision >= current.revision ? incoming : current;
}
