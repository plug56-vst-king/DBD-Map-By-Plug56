import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { invoke, convertFileSrc } from "@tauri-apps/api/core";
import { emit, listen, type UnlistenFn } from "@tauri-apps/api/event";
import { createWorker, type Worker } from "tesseract.js";
import { DEFAULT_REGION, type DetectionRegion, type DetectionSettings, loadDetectionSettings, saveDetectionSettings, normalizeDetectionSettings } from "./DetectionSettings";
import { loadGlobalSettings } from "./GlobalSettings";
import { findBestMapMatch } from "./MapMatching";
import type { GalleryImage } from "./Gallery";
import { GalleryCache } from "./GalleryCache";
import { IdleResource } from "./IdleResource";
import { ScanSession } from "./ScanSession";
import { SerialLoop } from "./SerialLoop";
import { EMPTY_OVERLAY, newestOverlay, type OverlaySnapshot } from "./OverlayState";

interface CapturableWindow { title: string; appName: string }
type DetectionStatus = "idle" | "syncing" | "waiting" | "scanning" | "confirming" | "matched" | "error";
interface DetectionContextValue {
  settings: DetectionSettings;
  scanning: boolean;
  status: DetectionStatus;
  candidate: string | null;
  lastTexts: string[];
  lastMatch: string | null;
  overlayVisible: boolean;
  scanDuration: number | null;
  previews: string[];
  error: string | null;
  windows: CapturableWindow[];
  images: GalleryImage[];
  scanNow: (trigger?: "manual" | "auto") => Promise<void>;
  selectMap: (image: GalleryImage) => Promise<void>;
  clearMap: () => Promise<void>;
  toggleOverlayVisible: () => Promise<void>;
  refreshWindows: () => void;
  refreshGalleryImages: () => void;
  updateSettings: (patch: Partial<DetectionSettings>) => void;
  addRegion: () => void;
  updateRegion: (index: number, patch: Partial<DetectionRegion>) => void;
  removeRegion: (index: number) => void;
  setScanShortcut: (accelerator: string) => Promise<void>;
  setCloseShortcut: (accelerator: string) => Promise<void>;
}
const DetectionContext = createContext<DetectionContextValue | null>(null);

export function DetectionProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState(loadDetectionSettings);
  const [scanning, setScanning] = useState(false);
  const [status, setStatus] = useState<DetectionStatus>("idle");
  const [candidate, setCandidate] = useState<string | null>(null);
  const [lastTexts, setLastTexts] = useState<string[]>([]);
  const [scanDuration, setScanDuration] = useState<number | null>(null);
  const [previews, setPreviews] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [windows, setWindows] = useState<CapturableWindow[]>([]);
  const [images, setImages] = useState<GalleryImage[]>([]);
  const [overlay, setOverlay] = useState(EMPTY_OVERLAY);
  const settingsRef = useRef(settings);
  const autoDetectPreferenceRef = useRef(settings.autoDetectEnabled);
  const overlayRef = useRef(overlay);
  const mountedRef = useRef(false);
  const mapsReadyRef = useRef(false);
  const sessionRef = useRef(new ScanSession());
  const autoLoopRef = useRef(new SerialLoop());
  const mutationRef = useRef<Promise<unknown>>(Promise.resolve());
  const cacheRef = useRef(new GalleryCache(() => invoke<GalleryImage[]>("list_gallery_images")));
  const poolRef = useRef<IdleResource<Worker> | null>(null);
  if (!poolRef.current) poolRef.current = new IdleResource(async () => {
    const worker = await createWorker("eng");
    try {
      await worker.setParameters({ tessedit_char_whitelist: "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz " });
      return worker;
    } catch (err) { await worker.terminate(); throw err; }
  }, (worker) => worker.terminate());

  function reportError(err: unknown) {
    if (mountedRef.current) { setError(String(err)); setStatus("error"); }
  }
  function applyOverlay(snapshot: OverlaySnapshot) {
    if (!mountedRef.current) return;
    const next = newestOverlay(overlayRef.current, snapshot);
    overlayRef.current = next;
    setOverlay(next);
  }
  // Serialize map actions so a delayed result cannot overtake a later clear.
  async function mutateOverlay(command: string, args: Record<string, unknown> | (() => Record<string, unknown>)) {
    const request = mutationRef.current.catch(() => {}).then(() => invoke<OverlaySnapshot>(command, typeof args === "function" ? args() : args));
    mutationRef.current = request;
    applyOverlay(await request);
  }
  async function loadImages() {
    const fresh = await cacheRef.current.get();
    if (mountedRef.current) setImages(fresh);
    return fresh;
  }
  function refreshGalleryImages() {
    sessionRef.current.invalidate();
    cacheRef.current.invalidate();
    const selected = overlayRef.current;
    void loadImages().then(async (fresh) => {
      const image = fresh.find((entry) => entry.name === selected.mapName);
      if (!image || !selected.mapName || !mountedRef.current) return;
      const imageUrl = `${convertFileSrc(image.path)}?v=${image.version ?? "0"}`;
      if (imageUrl !== selected.imageUrl) {
        await mutateOverlay("refresh_overlay_image", { expectedRevision: selected.revision, imageUrl });
      }
    }).catch(reportError);
  }
  function refreshWindows() {
    void invoke<CapturableWindow[]>("list_capturable_windows").then((result) => {
      if (mountedRef.current) setWindows(result);
    }).catch(reportError);
  }
  function writeSettings(patch: Partial<DetectionSettings>, persistAutoDetect = true) {
    if (persistAutoDetect && typeof patch.autoDetectEnabled === "boolean") autoDetectPreferenceRef.current = patch.autoDetectEnabled;
    const next = normalizeDetectionSettings({ ...settingsRef.current, ...patch });
    settingsRef.current = next;
    syncAutoLoop();
    setSettings(next);
    saveDetectionSettings({ ...next, autoDetectEnabled: autoDetectPreferenceRef.current });
    void emit("update-detection-settings", next).catch(reportError);
  }
  function syncAutoLoop() {
    if (!settingsRef.current.autoDetectEnabled || !mountedRef.current) autoLoopRef.current.stop();
    else if (!autoLoopRef.current.running) autoLoopRef.current.start(() => runScan("auto"), reportError);
  }
  function updateSettings(patch: Partial<DetectionSettings>) {
    if (["regions", "threshold", "windowTitle", "brightnessThreshold", "autoDetectEnabled"].some((key) => key in patch)) {
      sessionRef.current.invalidate();
      setCandidate(null);
    }
    writeSettings(patch);
    if (patch.autoDetectEnabled === false) setStatus(overlayRef.current.mapName ? "matched" : "idle");
  }
  async function presentMap(image: GalleryImage) {
    const action = sessionRef.current.invalidate();
    setCandidate(null);
    writeSettings({ autoDetectEnabled: false }, false);
    try {
      await mutateOverlay("set_overlay_map", { imageUrl: `${convertFileSrc(image.path)}?v=${image.version ?? "0"}`, mapName: image.name });
      if (sessionRef.current.isCurrent(action)) setStatus("matched");
    } catch (err) { if (sessionRef.current.isCurrent(action)) reportError(err); throw err; }
  }
  async function selectMap(image: GalleryImage) {
    try { await presentMap(image); setError(null); } catch (err) { reportError(err); }
  }
  async function clearMap() {
    const action = sessionRef.current.invalidate();
    setCandidate(null);
    writeSettings({ autoDetectEnabled: true });
    setStatus("waiting");
    try {
      await mutateOverlay("set_overlay_map", { imageUrl: null, mapName: null });
      if (sessionRef.current.isCurrent(action)) setError(null);
    } catch (err) { reportError(err); }
  }
  async function toggleOverlayVisible() {
    try { await mutateOverlay("set_overlay_visible", () => ({ visible: !overlayRef.current.visible })); }
    catch (err) { reportError(err); }
  }
  function addRegion() { updateSettings({ regions: [...settingsRef.current.regions, { ...DEFAULT_REGION }] }); }
  function updateRegion(index: number, patch: Partial<DetectionRegion>) {
    updateSettings({ regions: settingsRef.current.regions.map((region, i) => i === index ? { ...region, ...patch } : region) });
  }
  function removeRegion(index: number) {
    const regions = settingsRef.current.regions.filter((_, i) => i !== index);
    updateSettings({ regions: regions.length ? regions : [{ ...DEFAULT_REGION }] });
  }
  async function setScanShortcut(accelerator: string) {
    await invoke("set_shortcuts", { scan: accelerator, close: settingsRef.current.closeShortcut });
    writeSettings({ scanShortcut: accelerator });
  }
  async function setCloseShortcut(accelerator: string) {
    await invoke("set_shortcuts", { scan: settingsRef.current.scanShortcut, close: accelerator });
    writeSettings({ closeShortcut: accelerator });
  }

  async function runScan(trigger: "manual" | "auto"): Promise<number> {
    const current = settingsRef.current;
    const interval = Math.max(0.5, current.autoDetectInterval) * 1000;
    if (trigger === "auto" && !current.autoDetectEnabled) return interval;
    if (!mapsReadyRef.current) { if (mountedRef.current) setStatus("syncing"); return 1000; }
    const ticket = sessionRef.current.begin();
    if (ticket === null) return 500;
    const valid = () => mountedRef.current && sessionRef.current.isCurrent(ticket);
    const started = performance.now();
    let scanned = false;
    let ocrInUse = false;
    let releaseDelay = 15000;
    try {
      if (!current.windowTitle.trim()) throw new Error("Pick a window to capture first.");
      const regions = current.regions.filter((region) => region.enabled && (trigger === "auto" ? region.scanOnAutoDetect : region.scanOnShortcut));
      if (!regions.length) {
        writeSettings({ autoDetectEnabled: false });
        throw new Error(`No regions are enabled for ${trigger === "auto" ? "auto-detect" : "manual scans"}.`);
      }
      const captured = await invoke<{ available: boolean; images: string[] }>("capture_screen_region", {
        regions: regions.map(({ x, y, width, height, grayscale }) => ({ x, y, width, height, grayscale })),
        windowTitle: current.windowTitle, brightnessThreshold: current.brightnessThreshold,
      });
      if (!valid()) return interval;
      if (!captured.available) {
        sessionRef.current.consider(ticket, null, true);
        setCandidate(null);
        setStatus("waiting");
        setError(trigger === "manual" ? "Capture window is not available. Open or restore the game." : null);
        releaseDelay = 0;
        return 5000;
      }
      setScanning(true);
      setStatus("scanning");
      setError(null);
      scanned = true;
      const dataUrls = captured.images;
      setPreviews(dataUrls);
      const [freshImages, worker] = await Promise.all([loadImages(), poolRef.current!.acquire()]);
      if (!valid()) return interval;
      const texts: string[] = [];
      ocrInUse = true;
      for (const dataUrl of dataUrls) {
        if (!valid()) return interval;
        const { data } = await worker.recognize(dataUrl);
        texts.push(data.text.trim());
      }
      ocrInUse = false;
      if (!valid()) return interval;
      setLastTexts(texts);
      const creator = loadGlobalSettings().preferredCreator;
      const preferred = creator ? freshImages.filter((image) => image.creator === creator) : freshImages;
      let best: (GalleryImage & { score: number }) | null = null;
      for (const text of texts) {
        const match = findBestMapMatch(text, preferred, current.threshold)
          ?? (creator ? findBestMapMatch(text, freshImages, current.threshold) : null);
        if (match && (!best || match.score > best.score)) best = match;
      }
      const accepted = sessionRef.current.consider(ticket, best ? { key: best.path, score: best.score } : null, trigger === "auto");
      if (accepted && best) await presentMap(best);
      else if (best) { setCandidate(best.name); setStatus("confirming"); return Math.min(interval, 500); }
      else { setCandidate(null); setStatus("waiting"); }
      return interval;
    } catch (err) {
      if (ocrInUse) await poolRef.current!.dispose().catch(console.error);
      if (valid()) { sessionRef.current.consider(ticket, null, true); setCandidate(null); reportError(err); }
      return Math.max(interval, 5000);
    } finally {
      sessionRef.current.finish();
      poolRef.current!.releaseAfter(releaseDelay);
      if (mountedRef.current) { setScanning(false); if (scanned) setScanDuration(performance.now() - started); }
    }
  }
  async function scanNow(trigger: "manual" | "auto" = "manual") { await runScan(trigger); }

  useEffect(() => {
    mountedRef.current = true;
    syncAutoLoop();
    let disposed = false;
    let syncRevision = 0;
    const unlisteners: UnlistenFn[] = [];
    async function subscribe<T>(name: string, callback: (payload: T) => void) {
      const unlisten = await listen<T>(name, (event) => { if (!disposed) callback(event.payload); });
      if (disposed) unlisten(); else unlisteners.push(unlisten);
    }
    void (async () => {
      await Promise.all([
        subscribe("trigger-scan", () => { void scanNow(); }),
        subscribe("close-map-and-detect", () => { void clearMap(); }),
        subscribe("maps-updated", refreshGalleryImages),
        subscribe<OverlaySnapshot>("overlay-state", applyOverlay),
        subscribe<{ phase: string }>("maps-sync-state", ({ phase }) => {
          syncRevision++;
          mapsReadyRef.current = phase === "done" || phase === "error";
          if (!mapsReadyRef.current) sessionRef.current.invalidate();
        }),
      ]);
      if (disposed) return;
      const requestedAt = syncRevision;
      const sync = await invoke<{ phase: string }>("get_maps_sync_status");
      if (disposed) return;
      if (requestedAt === syncRevision) mapsReadyRef.current = sync.phase === "done" || sync.phase === "error";
      applyOverlay(await invoke<OverlaySnapshot>("get_overlay_state"));
      if (disposed) return;
      refreshWindows();
      refreshGalleryImages();
      await invoke("set_shortcuts", { scan: settingsRef.current.scanShortcut, close: settingsRef.current.closeShortcut });
    })().catch((err) => { if (!disposed) { mapsReadyRef.current = true; reportError(err); } });
    return () => {
      disposed = true;
      mountedRef.current = false;
      sessionRef.current.invalidate();
      autoLoopRef.current.stop();
      for (const unlisten of unlisteners) unlisten();
      void poolRef.current!.dispose().catch(console.error);
    };
  }, []);

  const value: DetectionContextValue = {
    settings, scanning, status, candidate, lastTexts, lastMatch: overlay.mapName,
    overlayVisible: overlay.visible, scanDuration, previews, error, windows, images,
    scanNow, selectMap, clearMap, toggleOverlayVisible, refreshWindows, refreshGalleryImages,
    updateSettings, addRegion, updateRegion, removeRegion, setScanShortcut, setCloseShortcut,
  };
  return <DetectionContext.Provider value={value}>{children}</DetectionContext.Provider>;
}

export function useDetection() {
  const context = useContext(DetectionContext);
  if (!context) throw new Error("useDetection must be used within a DetectionProvider");
  return context;
}
