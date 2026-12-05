import { boundedNumber, settingsObject } from './SettingsValidation.ts';

export type Anchor = "top-left" | "top-right" | "bottom-left" | "bottom-right";

export interface OverlaySettings {
  size: number;
  opacity: number;
  anchor: Anchor;
  position?: { x: number; y: number };
}

export const DEFAULT_OVERLAY_SETTINGS: OverlaySettings = {
  size: 220,
  opacity: 0.5,
  anchor: "top-right",
  position: { x: 0.9370398323809712, y: 0 },
};

const STORAGE_KEY = "overlay-settings";

export function normalizeOverlaySettings(value: unknown): OverlaySettings {
  const parsed = settingsObject(value);
  const anchors: string[] = ['top-left', 'top-right', 'bottom-left', 'bottom-right'];
  const position = settingsObject(parsed.position);
  return {
    size: boundedNumber(parsed.size, DEFAULT_OVERLAY_SETTINGS.size, 50, 600),
    opacity: boundedNumber(parsed.opacity, DEFAULT_OVERLAY_SETTINGS.opacity, 0, 1),
    anchor: typeof parsed.anchor === 'string' && anchors.includes(parsed.anchor) ? parsed.anchor as Anchor : DEFAULT_OVERLAY_SETTINGS.anchor,
    ...(typeof position.x === 'number' && typeof position.y === 'number' && Number.isFinite(position.x) && Number.isFinite(position.y)
      ? { position: { x: boundedNumber(position.x, 0, 0, 1), y: boundedNumber(position.y, 0, 0, 1) } } : (Object.keys(parsed).length === 0 && DEFAULT_OVERLAY_SETTINGS.position ? { position: { ...DEFAULT_OVERLAY_SETTINGS.position } } : {})),
  };
}

export function loadOverlaySettings(): OverlaySettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return normalizeOverlaySettings(raw ? JSON.parse(raw) : null);
  } catch {
    return normalizeOverlaySettings(null);
  }
}

export function saveOverlaySettings(settings: OverlaySettings) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
}
