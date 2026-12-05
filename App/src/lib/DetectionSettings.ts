import { boundedNumber, settingBoolean, settingsObject } from './SettingsValidation.ts';

export interface DetectionRegion {
  x: number;
  y: number;
  width: number;
  height: number;
  // Master switch - a disabled region is skipped by every scan, regardless
  // of the two flags below.
  enabled: boolean;
  // Whether this region is captured when a scan is triggered manually (the
  // scan shortcut or the "Scan Now" button), independently of auto-detect.
  scanOnShortcut: boolean;
  // Whether this region is captured by the auto-detect loop, independently
  // of manual scans.
  scanOnAutoDetect: boolean;
  // Whether the crop is reduced to grayscale then thresholded to pure
  // black/white before OCR (see capture_screen_region in lib.rs) or left as
  // the raw color crop.
  grayscale: boolean;
}

export interface DetectionSettings {
  regions: DetectionRegion[];
  threshold: number;
  windowTitle: string;
  brightnessThreshold: number;
  scanShortcut: string;
  closeShortcut: string;
  autoDetectEnabled: boolean;
  autoDetectInterval: number;
}

// Generic single-region template - used as the new-region default (addRegion)
// and to backfill fields on regions loaded from storage that predate them.
export const DEFAULT_REGION: DetectionRegion = {
  x: 0.3,
  y: 0.75,
  width: 0.4,
  height: 0.15,
  enabled: true,
  scanOnShortcut: true,
  scanOnAutoDetect: true,
  grayscale: true,
};

export const DEFAULT_REGIONS: DetectionRegion[] = [
  { x: 0.03, y: 0.86, width: 0.27, height: 0.07, enabled: true, scanOnShortcut: true, scanOnAutoDetect: true, grayscale: false },
  { x: 0.4, y: 0.85, width: 0.2, height: 0.05, enabled: true, scanOnShortcut: true, scanOnAutoDetect: true, grayscale: false },
];

export const DEFAULT_DETECTION_SETTINGS: DetectionSettings = {
  regions: DEFAULT_REGIONS,
  threshold: 0.55,
  windowTitle: "DeadByDaylight",
  brightnessThreshold: 120,
  scanShortcut: "CommandOrControl+O",
  closeShortcut: "CommandOrControl+X",
  autoDetectEnabled: true,
  autoDetectInterval: 1,
};

const STORAGE_KEY = "map-detection-settings";

export function normalizeDetectionSettings(value: unknown): DetectionSettings {
  const parsed = settingsObject(value);
  const source = Array.isArray(parsed.regions) && parsed.regions.length ? parsed.regions
    : parsed.region && typeof parsed.region === 'object' ? [parsed.region] : DEFAULT_REGIONS;
  const regions = source.map((value) => {
    const region = settingsObject(value);
    const x = boundedNumber(region.x, DEFAULT_REGION.x, 0, 0.995);
    const y = boundedNumber(region.y, DEFAULT_REGION.y, 0, 0.995);
    return {
      x, y,
      width: boundedNumber(region.width, Math.min(DEFAULT_REGION.width, 1 - x), 0.005, 1 - x),
      height: boundedNumber(region.height, Math.min(DEFAULT_REGION.height, 1 - y), 0.005, 1 - y),
      enabled: settingBoolean(region.enabled, DEFAULT_REGION.enabled),
      scanOnShortcut: settingBoolean(region.scanOnShortcut, DEFAULT_REGION.scanOnShortcut),
      scanOnAutoDetect: settingBoolean(region.scanOnAutoDetect, DEFAULT_REGION.scanOnAutoDetect),
      grayscale: settingBoolean(region.grayscale, DEFAULT_REGION.grayscale),
    };
  });
  const text = (key: string, fallback: string) => typeof parsed[key] === 'string' && parsed[key].trim() ? parsed[key].trim() : fallback;
  return {
    regions,
    threshold: boundedNumber(parsed.threshold, DEFAULT_DETECTION_SETTINGS.threshold, 0.1, 1),
    windowTitle: text('windowTitle', DEFAULT_DETECTION_SETTINGS.windowTitle),
    brightnessThreshold: Math.round(boundedNumber(parsed.brightnessThreshold, DEFAULT_DETECTION_SETTINGS.brightnessThreshold, 0, 255)),
    scanShortcut: text('scanShortcut', DEFAULT_DETECTION_SETTINGS.scanShortcut),
    closeShortcut: text('closeShortcut', DEFAULT_DETECTION_SETTINGS.closeShortcut),
    autoDetectEnabled: settingBoolean(parsed.autoDetectEnabled, DEFAULT_DETECTION_SETTINGS.autoDetectEnabled),
    autoDetectInterval: boundedNumber(parsed.autoDetectInterval, DEFAULT_DETECTION_SETTINGS.autoDetectInterval, 0.5, 60),
  };
}

export function loadDetectionSettings(): DetectionSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return normalizeDetectionSettings(raw ? JSON.parse(raw) : null);
  } catch {
    return normalizeDetectionSettings(null);
  }
}

export function saveDetectionSettings(settings: DetectionSettings) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
}
