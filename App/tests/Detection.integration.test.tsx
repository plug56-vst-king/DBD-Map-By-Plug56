import { StrictMode } from 'react';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DetectionProvider, useDetection } from '../src/lib/DetectionContext';
import { LanguageProvider } from '../src/lib/Language';
import Overlay from '../src/Overlay';
import MapsSyncGate from '../src/layout/MapsSyncGate';

const mock = vi.hoisted(() => ({
  invoke: vi.fn(), emit: vi.fn(async () => {}), createWorker: vi.fn(), recognize: vi.fn(), terminate: vi.fn(async () => {}),
  listeners: new Map<string, Set<(event: { payload: unknown }) => void>>(),
}));
vi.mock('@tauri-apps/api/core', () => ({ invoke: mock.invoke, convertFileSrc: (path: string) => `asset://${path}` }));
vi.mock('@tauri-apps/api/event', () => ({
  emit: mock.emit,
  listen: async (name: string, callback: (event: { payload: unknown }) => void) => {
    if (!mock.listeners.has(name)) mock.listeners.set(name, new Set());
    mock.listeners.get(name)!.add(callback);
    return () => mock.listeners.get(name)?.delete(callback);
  },
}));
vi.mock('tesseract.js', () => ({ createWorker: mock.createWorker }));

const mapA = { name: 'Coal Tower', family: 'MacMillan', creator: 'Hens', path: 'a.webp' };
const mapB = { name: 'Dead Dawg Saloon', family: 'Glenvale', creator: 'Hens', path: 'b.webp' };
let api: ReturnType<typeof useDetection>;
let snapshot: { imageUrl: string | null; mapName: string | null; visible: boolean; revision: number };
let available: boolean;
function Probe() { api = useDetection(); return null; }
const flush = () => act(async () => { await Promise.resolve(); });
async function mount(strict = false) {
  render(strict ? <StrictMode><DetectionProvider><Probe /></DetectionProvider></StrictMode> : <DetectionProvider><Probe /></DetectionProvider>);
  await waitFor(() => expect(api.images.length).toBe(2));
}
function send(name: string, payload: unknown) { for (const callback of mock.listeners.get(name) ?? []) callback({ payload }); }

beforeEach(() => {
  localStorage.clear();
  mock.listeners.clear();
  mock.invoke.mockReset(); mock.createWorker.mockReset(); mock.recognize.mockReset(); mock.terminate.mockClear();
  available = true;
  snapshot = { imageUrl: null, mapName: null, visible: false, revision: 0 };
  mock.recognize.mockResolvedValue({ data: { text: 'COAL TOWER' } });
  mock.createWorker.mockResolvedValue({ recognize: mock.recognize, terminate: mock.terminate, setParameters: vi.fn(async () => {}) });
  mock.invoke.mockImplementation(async (command: string, args: Record<string, unknown> = {}) => {
    switch (command) {
      case 'list_gallery_images': return [mapA, mapB];
      case 'list_capturable_windows': return [];
      case 'get_maps_sync_status': return { phase: 'done' };
      case 'set_shortcuts': return;
      case 'get_overlay_state': return { ...snapshot };
      case 'capture_screen_region': return { available, images: available ? ['data:image/png;base64,test'] : [] };
      case 'set_overlay_map':
        snapshot = { imageUrl: args.imageUrl as string | null, mapName: args.mapName as string | null, visible: args.imageUrl !== null, revision: snapshot.revision + 1 };
        return { ...snapshot };
      case 'refresh_overlay_image':
        if (snapshot.revision === args.expectedRevision && snapshot.mapName) {
          snapshot = { ...snapshot, imageUrl: args.imageUrl as string, revision: snapshot.revision + 1 };
        }
        return { ...snapshot };
      case 'set_overlay_visible': snapshot = { ...snapshot, visible: args.visible as boolean, revision: snapshot.revision + 1 }; return { ...snapshot };
      default: throw new Error(`Unexpected command: ${command}`);
    }
  });
});
afterEach(async () => { cleanup(); await flush(); vi.useRealTimers(); });

describe('map lifecycle', () => {
  it('manual selection and automatic/manual scanning share the map and restore a hidden overlay', async () => {
    await mount();
    await act(() => api.selectMap(mapA));
    expect(api.lastMatch).toBe(mapA.name);
    await act(() => api.toggleOverlayVisible());
    expect(api.overlayVisible).toBe(false);
    await act(() => api.scanNow());
    expect(api.overlayVisible).toBe(true);
    expect(api.lastMatch).toBe(mapA.name);
    expect(api.settings.autoDetectEnabled).toBe(false);
  });

  it('pausing on a found map does not disable auto detect for the next launch', async () => {
    await mount();
    act(() => api.updateSettings({ autoDetectEnabled: true }));
    await act(() => api.selectMap(mapA));
    expect(api.settings.autoDetectEnabled).toBe(false);
    expect(JSON.parse(localStorage.getItem('map-detection-settings')!).autoDetectEnabled).toBe(true);
    act(() => api.updateSettings({ autoDetectInterval: 2 }));
    expect(JSON.parse(localStorage.getItem('map-detection-settings')!).autoDetectEnabled).toBe(true);
  });

  it('an explicit auto-detect opt-out is still saved after selecting a map', async () => {
    await mount();
    act(() => api.updateSettings({ autoDetectEnabled: false }));
    await act(() => api.selectMap(mapA));
    act(() => api.updateSettings({ autoDetectInterval: 2 }));
    expect(JSON.parse(localStorage.getItem('map-detection-settings')!).autoDetectEnabled).toBe(false);
  });

  it('new artwork refreshes the selected map while preserving its hidden state', async () => {
    await mount();
    await act(() => api.selectMap(mapA));
    await act(() => api.toggleOverlayVisible());
    const original = mock.invoke.getMockImplementation()!;
    mock.invoke.mockImplementation((command, args) => command === 'list_gallery_images'
      ? Promise.resolve([{ ...mapA, version: 'new' }, mapB]) : original(command, args));
    act(() => send('maps-updated', null));
    await waitFor(() => expect(snapshot.imageUrl).toContain('?v=new'));
    expect(api.overlayVisible).toBe(false);
    expect(api.lastMatch).toBe(mapA.name);
  });

  it('an artwork refresh finishing after clear cannot restore the old map', async () => {
    await mount();
    await act(() => api.selectMap(mapA));
    let finish!: (value: unknown) => void;
    const original = mock.invoke.getMockImplementation()!;
    mock.invoke.mockImplementation((command, args) => command === 'list_gallery_images'
      ? new Promise((resolve) => { finish = resolve; }) : original(command, args));
    act(() => send('maps-updated', null));
    await waitFor(() => expect(finish).toBeTypeOf('function'));
    available = false;
    await act(() => api.clearMap());
    await act(async () => { finish([{ ...mapA, version: 'new' }, mapB]); });
    await waitFor(() => expect(mock.invoke).toHaveBeenCalledWith('refresh_overlay_image', expect.any(Object)));
    expect(api.lastMatch).toBeNull();
    expect(snapshot.imageUrl).toBeNull();
    act(() => api.updateSettings({ autoDetectEnabled: false }));
  });

  it('clear resumes detection and a pending old result cannot resurrect the map', async () => {
    await mount();
    await act(() => api.selectMap(mapA));
    let finish!: (data: unknown) => void;
    mock.recognize.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
    let scanning!: Promise<void>;
    act(() => { scanning = api.scanNow(); });
    await waitFor(() => expect(finish).toBeTypeOf('function'));
    await act(() => api.clearMap());
    expect(api.lastMatch).toBeNull();
    expect(api.settings.autoDetectEnabled).toBe(true);
    await act(async () => { finish({ data: { text: 'COAL TOWER' } }); await scanning; });
    expect(api.lastMatch).toBeNull();
    expect(snapshot.imageUrl).toBeNull();
    act(() => api.updateSettings({ autoDetectEnabled: false }));
  });

  it('manual map selection wins over a pending OCR result', async () => {
    await mount();
    let finish!: (data: unknown) => void;
    mock.recognize.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
    let scanning!: Promise<void>;
    act(() => { scanning = api.scanNow(); });
    await waitFor(() => expect(finish).toBeTypeOf('function'));
    await act(() => api.selectMap(mapB));
    await act(async () => { finish({ data: { text: 'COAL TOWER' } }); await scanning; });
    expect(api.lastMatch).toBe(mapB.name);
  });

  it('fuzzy automatic results are confirmed before detection stops', async () => {
    await mount();
    mock.recognize.mockResolvedValue({ data: { text: 'COAL TOWFR' } });
    act(() => api.updateSettings({ autoDetectEnabled: true }));
    await waitFor(() => expect(api.status).toBe('confirming'));
    expect(api.lastMatch).toBeNull();
    expect(api.settings.autoDetectEnabled).toBe(true);
    await waitFor(() => expect(api.lastMatch).toBe(mapA.name));
    expect(api.settings.autoDetectEnabled).toBe(false);
    expect(mock.recognize).toHaveBeenCalledTimes(2);
  });

  it('waits without creating OCR when the game is absent', async () => {
    await mount(); available = false;
    act(() => api.updateSettings({ autoDetectEnabled: true }));
    await waitFor(() => expect(api.status).toBe('waiting'));
    expect(mock.createWorker).not.toHaveBeenCalled();
    expect(api.error).toBeNull();
    act(() => api.updateSettings({ autoDetectEnabled: false }));
  });

  it('resumes when auto detect is toggled off and on in the same UI update', async () => {
    await mount(); available = false;
    act(() => api.updateSettings({ autoDetectEnabled: true }));
    await waitFor(() => expect(api.status).toBe('waiting'));
    available = true;
    act(() => {
      api.updateSettings({ autoDetectEnabled: false });
      api.updateSettings({ autoDetectEnabled: true });
    });
    await waitFor(() => expect(api.lastMatch).toBe(mapA.name));
  });

  it('serializes repeated visibility toggles against the latest map state', async () => {
    await mount();
    await act(() => api.selectMap(mapA));
    await act(async () => { await Promise.all([api.toggleOverlayVisible(), api.toggleOverlayVisible()]); });
    expect(api.overlayVisible).toBe(true);
  });

  it('keeps one hotkey listener after strict-mode mount and removes it on exit', async () => {
    await mount(true);
    expect(mock.listeners.get('trigger-scan')?.size).toBe(1);
    cleanup();
    await flush();
    expect(mock.listeners.get('trigger-scan')?.size).toBe(0);
  });

  it('reports overlay command errors even after the accepted scan was invalidated', async () => {
    await mount();
    const original = mock.invoke.getMockImplementation()!;
    mock.invoke.mockImplementation((command, args) => command === 'set_overlay_map' ? Promise.reject(new Error('Cannot show overlay')) : original(command, args));
    await act(() => api.scanNow());
    expect(api.error).toContain('Cannot show overlay');
    expect(api.scanning).toBe(false);
  });

  it('recreates a failed OCR worker instead of reusing a permanently broken one', async () => {
    await mount();
    mock.createWorker.mockResolvedValueOnce({ recognize: vi.fn().mockRejectedValue(new Error('OCR worker failed')), terminate: mock.terminate, setParameters: vi.fn(async () => {}) });
    await act(() => api.scanNow());
    expect(api.error).toContain('OCR worker failed');
    await act(() => api.scanNow());
    expect(api.lastMatch).toBe(mapA.name);
    expect(mock.createWorker).toHaveBeenCalledTimes(2);
  });
});

it('a newly opened overlay reads current state and rejects an older initial response', async () => {
  let finish!: (value: unknown) => void;
  mock.invoke.mockImplementation((command) => command === 'get_overlay_state' ? new Promise((resolve) => { finish = resolve; }) : Promise.resolve());
  render(<Overlay />);
  await waitFor(() => expect(finish).toBeTypeOf('function'));
  act(() => send('overlay-state', { imageUrl: 'b.webp', mapName: mapB.name, visible: true, revision: 2 }));
  await act(async () => { finish({ imageUrl: 'a.webp', mapName: mapA.name, visible: true, revision: 1 }); });
  expect(screen.getByAltText(mapB.name)).toBeTruthy();
  expect(screen.queryByAltText(mapA.name)).toBeNull();
});

it('the overlay tip shows the configured close and detect shortcuts in English and Thai', () => {
  localStorage.setItem('map-detection-settings', JSON.stringify({ closeShortcut: 'Alt+X', scanShortcut: 'Alt+O' }));
  const english = render(<Overlay />);
  act(() => send('overlay-state', { imageUrl: 'b.webp', mapName: mapB.name, visible: true, revision: 1 }));
  expect(screen.getByText(/Close map → wait for next match:/)).toBeTruthy();
  expect(screen.getByText(/Alt \+ X/)).toBeTruthy();
  expect(screen.getByText(/Detect: Alt \+ O/)).toBeTruthy();
  english.unmount();
  localStorage.setItem('interface-language', 'th');
  render(<LanguageProvider><Overlay /></LanguageProvider>);
  act(() => send('overlay-state', { imageUrl: 'b.webp', mapName: mapB.name, visible: true, revision: 2 }));
  expect(screen.getByText(/ปิดแมพ → รอตาถัดไป:/)).toBeTruthy();
  expect(screen.getByText(/Alt \+ X/)).toBeTruthy();
  expect(screen.getByText(/ตรวจจับ: Alt \+ O/)).toBeTruthy();
});

it('a completed map update is not undone by an older initial sync response', async () => {
  let finish!: (value: unknown) => void;
  const original = mock.invoke.getMockImplementation()!;
  mock.invoke.mockImplementation((command, args) => command === 'get_maps_sync_status' ? new Promise((resolve) => { finish = resolve; }) : original(command, args));
  render(<DetectionProvider><Probe /></DetectionProvider>);
  await waitFor(() => expect(finish).toBeTypeOf('function'));
  act(() => send('maps-sync-state', { phase: 'done' }));
  await act(async () => { finish({ phase: 'checking' }); });
  await waitFor(() => expect(api.images.length).toBe(2));
  await act(() => api.scanNow());
  expect(api.lastMatch).toBe(mapA.name);
});

it('the update gate remains open when an older initial response arrives after completion', async () => {
  let finish!: (value: unknown) => void;
  mock.invoke.mockImplementation(() => new Promise((resolve) => { finish = resolve; }));
  render(<MapsSyncGate><span>App content</span></MapsSyncGate>);
  await waitFor(() => expect(finish).toBeTypeOf('function'));
  act(() => send('maps-sync-state', { phase: 'done', current: 0, total: 0, error: null }));
  await act(async () => { finish({ phase: 'checking', current: 0, total: 0, error: null }); });
  expect(screen.queryByText('Checking for map updates')).toBeNull();
});
