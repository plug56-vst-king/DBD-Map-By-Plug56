import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { normalizeDetectionSettings, DEFAULT_DETECTION_SETTINGS } from '../src/lib/DetectionSettings.ts';
import { normalizeOverlaySettings, DEFAULT_OVERLAY_SETTINGS } from '../src/lib/OverlaySettings.ts';

test('valid existing settings and legacy regions survive normalization', () => {
  const settings = normalizeDetectionSettings({ autoDetectInterval: 3, closeShortcut: 'Alt+X', region: { x: 0.4, y: 0.85, width: 0.2, height: 0.05 } });
  assert.equal(settings.autoDetectInterval, 3);
  assert.equal(settings.closeShortcut, 'Alt+X');
  assert.equal(settings.regions[0].x, 0.4);
});

test('malformed settings cannot create a hot polling loop or an out-of-image crop', () => {
  const settings = normalizeDetectionSettings({ autoDetectInterval: -100, threshold: NaN, autoDetectEnabled: 'yes', regions: [{ x: 1, y: -1, width: 20, height: 0 }] });
  assert.ok(settings.autoDetectInterval >= 0.5);
  assert.equal(settings.threshold, DEFAULT_DETECTION_SETTINGS.threshold);
  assert.equal(settings.autoDetectEnabled, DEFAULT_DETECTION_SETTINGS.autoDetectEnabled);
  const region = settings.regions[0];
  assert.ok(region.x < 1 && region.y >= 0 && region.width > 0 && region.height > 0);
  assert.ok(region.x + region.width <= 1 && region.y + region.height <= 1);
});

test('fresh installs use the shared Plug56 detection and overlay defaults', () => {
  const detection = normalizeDetectionSettings(null);
  assert.equal(detection.autoDetectEnabled, true);
  assert.equal(detection.closeShortcut, 'CommandOrControl+X');
  assert.deepEqual(detection.regions.map(({ x, y, width, height }) => ({ x, y, width, height })), [
    { x: 0.03, y: 0.86, width: 0.27, height: 0.07 },
    { x: 0.4, y: 0.85, width: 0.2, height: 0.05 },
  ]);
  const overlay = normalizeOverlaySettings(null);
  assert.equal(overlay.size, 220);
  assert.equal(overlay.anchor, 'top-right');
  assert.deepEqual(overlay.position, { x: 0.9370398323809712, y: 0 });
});

test('invalid overlay size, opacity and coordinates are bounded', () => {
  const result = normalizeOverlaySettings({ size: Infinity, opacity: 4, anchor: 'other', position: { x: -2, y: 3 } });
  assert.equal(result.size, DEFAULT_OVERLAY_SETTINGS.size);
  assert.equal(result.opacity, 1);
  assert.equal(result.anchor, DEFAULT_OVERLAY_SETTINGS.anchor);
  assert.deepEqual(result.position, { x: 0, y: 1 });
});
