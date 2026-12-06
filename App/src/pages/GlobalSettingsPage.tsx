import { useLanguage } from "../lib/Language";
import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import DetectionRegionEditor from "../components/DetectionRegionEditor";
import { AppUpdateSettings } from "../components/AppUpdateNotice";
import { emit } from "@tauri-apps/api/event";
import { invoke } from "@tauri-apps/api/core";
import { openUrl } from "@tauri-apps/plugin-opener";
import { useDetection } from "../lib/DetectionContext";
import { getCreators } from "../lib/Gallery";
import {
  GlobalSettings,
  loadGlobalSettings,
  saveGlobalSettings,
} from "../lib/GlobalSettings";
import {
  DEFAULT_OVERLAY_SETTINGS,
  loadOverlaySettings,
  saveOverlaySettings,
  OverlaySettings,
  normalizeOverlaySettings,
} from "../lib/OverlaySettings";
import { DEFAULT_DETECTION_SETTINGS } from "../lib/DetectionSettings";
import { keyEventToAccelerator, formatAccelerator } from "../lib/Shortcut";
import {
  headingClass,
  fieldClass,
  secondaryButtonClass,
  sliderLabelClass,
  sliderHeaderClass,
} from "../lib/Styles";
import ResetButton from "../components/ResetButton";
import Accordion from "../components/Accordion";
import Switch from "../components/Switch";
import OverlayPositionEditor from "../components/OverlayPositionEditor";

export default function GlobalSettingsPage() {
  const { t, language, setLanguage } = useLanguage();
  const [params, setParams] = useSearchParams();
  const tab = params.get("tab") === "detect" ? "detect" : "overlay";
  function selectTab(value: "overlay" | "detect") { setParams({ tab: value }, { replace: true }); }

  const {
    images,
    lastMatch,
    settings: detectionSettings,
    windows,
    refreshWindows,
    updateSettings: updateDetectionSettings,
    addRegion,
    updateRegion,
    removeRegion,
    setScanShortcut,
    setCloseShortcut,
  } = useDetection();

  const [settings, setSettings] = useState<GlobalSettings>(() => loadGlobalSettings());
  const creators = getCreators(images);
  const previewMap = images.find((image) => image.name === lastMatch) ?? images[0];

  const [sourceLinkError, setSourceLinkError] = useState<string | null>(null);
  const [startupEnabled, setStartupEnabled] = useState<boolean | null>(null);
  const [startupBusy, setStartupBusy] = useState(false);
  const [startupError, setStartupError] = useState<string | null>(null);

  useEffect(() => {
    invoke<boolean>("get_windows_startup")
      .then(setStartupEnabled)
      .catch((err) => setStartupError(String(err)));
  }, []);

  async function updateStartup(enabled: boolean) {
    if (startupBusy) return;
    setStartupBusy(true);
    setStartupError(null);
    try {
      await invoke("set_windows_startup", { enabled });
      setStartupEnabled(await invoke<boolean>("get_windows_startup"));
    } catch (err) {
      setStartupError(String(err));
    } finally {
      setStartupBusy(false);
    }
  }

  function updateSettings(patch: Partial<GlobalSettings>) {
    const next = { ...settings, ...patch };
    setSettings(next);
    saveGlobalSettings(next);
  }

  // --- Overlay ---
  const [overlaySettings, setOverlaySettings] = useState<OverlaySettings>(() => loadOverlaySettings());

  function updateOverlaySettings(patch: Partial<OverlaySettings>) {
    const next = normalizeOverlaySettings({ ...overlaySettings, ...patch });
    setOverlaySettings(next);
    saveOverlaySettings(next);
    emit("update-overlay-settings", next);
  }

  // --- Detect ---
  const [recordingShortcut, setRecordingShortcut] = useState<"scan" | "close" | null>(null);
  const [shortcutError, setShortcutError] = useState<string | null>(null);

  useEffect(() => {
    if (!recordingShortcut) return;

    function handleKeyDown(e: KeyboardEvent) {
      e.preventDefault();
      e.stopPropagation();

      if (e.key === "Escape") {
        setRecordingShortcut(null);
        return;
      }

      const accelerator = keyEventToAccelerator(e);
      if (!accelerator) return; // still only modifiers held, or an unsupported key

      if (!accelerator.includes("+")) {
        setShortcutError("Include a modifier key (Ctrl, Alt, or Shift) with it.");
        return;
      }

      setRecordingShortcut(null);
      setShortcutError(null);
      (recordingShortcut === "scan" ? setScanShortcut(accelerator) : setCloseShortcut(accelerator)).catch((err) => setShortcutError(String(err)));
    }

    window.addEventListener("keydown", handleKeyDown, true);
    return () => window.removeEventListener("keydown", handleKeyDown, true);
  }, [recordingShortcut, setScanShortcut, setCloseShortcut]);

  // Mirrors the case-insensitive substring match capture_screen_region uses,
  // so the picker shows the live window that's actually being captured
  // rather than requiring its title to equal the saved pattern verbatim.
  const matchedWindow = detectionSettings.windowTitle.trim() ? windows.find((w) =>
    w.title.toLowerCase().includes(detectionSettings.windowTitle.toLowerCase())
  ) : undefined;
  const windowSelectValue = matchedWindow ? matchedWindow.title : detectionSettings.windowTitle;

  return (
    <main className="mx-auto w-full max-w-[1440px] px-5 py-7 text-left sm:px-8">
      <header className="mb-6"><h1 className={headingClass}>{t("Settings")}</h1><p className="mt-1 text-sm text-ink/75">{t("Adjust the overlay and map detection.")}</p></header>
      <div className="grid min-w-0 grid-cols-1 items-start gap-6 lg:grid-cols-[280px_minmax(0,1fr)]">
        <aside aria-label={t("General settings")} className="flex min-w-0 flex-col gap-5 rounded border border-ink/15 bg-bone p-5">
          <h2 className="font-display text-2xl">{t("General")}</h2>
          <label className="flex flex-col gap-1 text-sm font-medium">{t('Language')}
            <select className={fieldClass} value={language} onChange={(e) => setLanguage(e.currentTarget.value === 'th' ? 'th' : 'en')}>
              <option value="en">English</option><option value="th">ไทย</option>
            </select>
          </label>
          <div>
            {startupEnabled !== null ? <Switch checked={startupEnabled} onChange={(checked) => void updateStartup(checked)} label={t("Start with Windows")} /> : !startupError && <p className="text-sm text-ink/70">{t("Loading startup preference...")}</p>}
            {startupBusy && <p role="status" className="mt-2 text-xs text-ink/70">{t("Saving...")}</p>}
            {startupError && <p role="alert" className="mt-2 text-sm text-blood">{startupError}</p>}
            <p className="mt-2 text-xs leading-relaxed text-ink/70">{t("Runs when you sign in. Keep the app in its current folder.")}</p>
          </div>
          <div className="border-t border-ink/15 pt-4">
            <h3 className="text-sm font-semibold">{t("Map images")}</h3>
            <p className="mt-1 text-sm"><button type="button" onClick={() => { setSourceLinkError(null); void openUrl("https://hens333.com/callouts/").catch(() => setSourceLinkError("Could not open your browser. Visit hens333.com/callouts.")); }} className="text-blood underline underline-offset-4">Hens callouts</button></p>
            <p className="mt-2 text-xs leading-relaxed text-ink/70">{t("Images check for updates when the app starts and stay available offline.")}</p>
            {sourceLinkError && <p role="alert" className="mt-2 text-xs text-blood">{sourceLinkError}</p>}
            {creators.length > 1 && <label className="mt-3 flex flex-col gap-1 text-sm">{t("Preferred creator")}<select value={settings.preferredCreator} onChange={(e) => updateSettings({ preferredCreator:e.currentTarget.value })} className={fieldClass}><option value="">{t("Any creator")}</option>{creators.map((creator) => <option key={creator} value={creator}>{creator}</option>)}</select></label>}
          </div>
          <AppUpdateSettings />
          <section aria-labelledby="hotkeys-heading" className="flex flex-col gap-3 border-t border-ink/15 pt-4">
            <h2 id="hotkeys-heading" className="font-display text-xl">{t("Hotkeys")}</h2>
            {([['scan','Scan map'],['close','Close & detect']] as const).map(([key,label]) => <div key={key}>
              <div className="mb-1 flex items-center justify-between text-xs"><span>{t(label)}</span><ResetButton onClick={() => { setShortcutError(null); void (key === 'scan' ? setScanShortcut(DEFAULT_DETECTION_SETTINGS.scanShortcut) : setCloseShortcut(DEFAULT_DETECTION_SETTINGS.closeShortcut)).catch((err) => setShortcutError(String(err))); }} disabled={detectionSettings[key === 'scan' ? 'scanShortcut' : 'closeShortcut'] === DEFAULT_DETECTION_SETTINGS[key === 'scan' ? 'scanShortcut' : 'closeShortcut']} /></div>
              <button type="button" onClick={() => { setShortcutError(null); setRecordingShortcut(key); }} className={`w-full text-left ${fieldClass} ${recordingShortcut === key ? 'border-blood text-blood' : ''}`}>
                {recordingShortcut === key ? t("Press keys... Esc to cancel") : formatAccelerator(detectionSettings[key === 'scan' ? 'scanShortcut' : 'closeShortcut'])}
              </button>
            </div>)}
            {shortcutError && <p role="alert" className="text-sm text-blood">{shortcutError}</p>}
            <p className="text-xs text-ink/70">{t("Click a shortcut to change it.")}</p>
          </section>
          <p className="border-t border-ink/15 pt-4 text-xs leading-relaxed text-ink/65">{t("Callout artwork by Lethia and diesermerlin.")}</p>
        </aside>
        <section aria-label={t("Overlay and detection settings")} className="min-w-0 overflow-hidden rounded border border-ink/15 bg-bone">
          <div role="tablist" aria-label={t("Settings category")} className="flex border-b border-ink/15">
            {(['overlay','detect'] as const).map((value) => <button key={value} id={`settings-tab-${value}`} role="tab" aria-selected={tab === value} aria-controls={`settings-panel-${value}`} tabIndex={tab === value ? 0 : -1} onClick={() => selectTab(value)} onKeyDown={(e) => { if (['ArrowLeft','ArrowRight'].includes(e.key)) { e.preventDefault(); const next = value === 'overlay' ? 'detect' : 'overlay'; selectTab(next); document.getElementById(`settings-tab-${next}`)?.focus(); } }} className={`flex-1 border-b-2 px-5 py-4 text-center font-display text-xl transition-colors ${tab === value ? 'border-blood bg-blood/5 text-blood' : 'border-transparent text-ink/70 hover:bg-ink/5 hover:text-ink'}`}>{value === 'overlay' ? t("Overlay") : t("Detect")}</button>)}
          </div>
        <div id="settings-panel-overlay" role="tabpanel" aria-labelledby="settings-tab-overlay" className={tab === "overlay" ? "p-5 sm:p-6" : "hidden"}>
          <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
            <div className="sm:col-span-2">
            <OverlayPositionEditor settings={overlaySettings} image={previewMap?.path} imageVersion={previewMap?.version} onChange={(position) => updateOverlaySettings({ position })} />
            </div>
            <label className={sliderLabelClass}>
              <span className={sliderHeaderClass}>
                <span>{t("Image size")}</span>
                <span className="flex items-center gap-2">
                  {overlaySettings.size}px
                  <ResetButton
                    onClick={() => updateOverlaySettings({ size: DEFAULT_OVERLAY_SETTINGS.size })}
                    disabled={overlaySettings.size === DEFAULT_OVERLAY_SETTINGS.size}
                  />
                </span>
              </span>
              <input
                type="range"
                min={50}
                max={600}
                step={10}
                value={overlaySettings.size}
                onChange={(e) => updateOverlaySettings({ size: Number(e.currentTarget.value) })}
              />
            </label>

            <label className={sliderLabelClass}>
              <span className={sliderHeaderClass}>
                <span>{t("Opacity")}</span>
                <span className="flex items-center gap-2">
                  {Math.round(overlaySettings.opacity * 100)}%
                  <ResetButton
                    onClick={() => updateOverlaySettings({ opacity: DEFAULT_OVERLAY_SETTINGS.opacity })}
                    disabled={overlaySettings.opacity === DEFAULT_OVERLAY_SETTINGS.opacity}
                  />
                </span>
              </span>
              <input
                type="range"
                min={0}
                max={100}
                step={5}
                value={Math.round(overlaySettings.opacity * 100)}
                onChange={(e) => updateOverlaySettings({ opacity: Number(e.currentTarget.value) / 100 })}
              />
            </label>

          </div>
        </div>


          <div id="settings-panel-detect" role="tabpanel" aria-labelledby="settings-tab-detect" className={tab === "detect" ? "flex min-w-0 flex-col gap-6 p-5 sm:p-6" : "hidden"}>
            <details className="border-b border-ink/15 pb-4" open={!detectionSettings.windowTitle.trim()}>
              <summary className="cursor-pointer text-sm text-ink/75">{t("Capture target:") + " "}<strong className="font-medium text-ink">{detectionSettings.windowTitle || 'Choose a window'}</strong></summary>
              <div className="mt-4">
            <div>
              <div className="mb-2 flex items-center justify-between text-sm font-medium"><label htmlFor="capture-window">{t("Capture window")}</label><ResetButton onClick={() => updateDetectionSettings({windowTitle:DEFAULT_DETECTION_SETTINGS.windowTitle})} disabled={detectionSettings.windowTitle === DEFAULT_DETECTION_SETTINGS.windowTitle} /></div>
              <div className="flex gap-2"><select id="capture-window" value={windowSelectValue} onChange={(e) => updateDetectionSettings({windowTitle:e.currentTarget.value})} className={`min-w-0 flex-1 ${fieldClass}`}>
                <option value="">{t("Select a window...")}</option>
                {detectionSettings.windowTitle && !matchedWindow && <option value={detectionSettings.windowTitle}>{detectionSettings.windowTitle} {" " + t("(not running)")}</option>}
                {windows.map((w) => <option key={w.title} value={w.title}>{w.title} ({w.appName})</option>)}
              </select><button type="button" onClick={refreshWindows} className={`${secondaryButtonClass} shrink-0 text-sm`}>{t("Refresh")}</button></div>
              <p className="mt-2 text-xs text-ink/70">{t("DeadByDaylight is matched automatically when the game is running.")}</p>
            </div>
              </div>
            </details>
            <DetectionRegionEditor regions={detectionSettings.regions} windowTitle={detectionSettings.windowTitle} onUpdate={updateRegion} onAdd={addRegion} onRemove={removeRegion} onReset={() => updateDetectionSettings({regions:DEFAULT_DETECTION_SETTINGS.regions})} />
            <Accordion title={t("Advanced detection")}><div className="flex flex-col gap-6">
            <label className={sliderLabelClass}>
              <span className={sliderHeaderClass}>
                <span>{t("Match threshold")}</span>
                <span className="flex items-center gap-2">
                  {Math.round(detectionSettings.threshold * 100)}%
                  <ResetButton
                    onClick={() => updateDetectionSettings({ threshold: DEFAULT_DETECTION_SETTINGS.threshold })}
                    disabled={detectionSettings.threshold === DEFAULT_DETECTION_SETTINGS.threshold}
                  />
                </span>
              </span>
              <input
                type="range"
                min={0}
                max={100}
                step={5}
                value={Math.round(detectionSettings.threshold * 100)}
                onChange={(e) => updateDetectionSettings({ threshold: Number(e.currentTarget.value) / 100 })}
              />
            </label>

            <label className={sliderLabelClass}>
              <span className={sliderHeaderClass}>
                <span>{t("Brightness threshold")}</span>
                <span className="flex items-center gap-2">
                  {detectionSettings.brightnessThreshold}
                  <ResetButton
                    onClick={() =>
                      updateDetectionSettings({
                        brightnessThreshold: DEFAULT_DETECTION_SETTINGS.brightnessThreshold,
                      })
                    }
                    disabled={
                      detectionSettings.brightnessThreshold === DEFAULT_DETECTION_SETTINGS.brightnessThreshold
                    }
                  />
                </span>
              </span>
              <input
                type="range"
                min={0}
                max={255}
                step={1}
                value={detectionSettings.brightnessThreshold}
                onChange={(e) => updateDetectionSettings({ brightnessThreshold: Number(e.currentTarget.value) })}
              />
              <p className="text-xs text-ink/70">
                {t("Pixels brighter than this are kept as text, everything else is dropped to isolate the map name from the background. Lower it if scans miss text on a dim screen/HDR setup, raise it if the background is being picked up as text.") + " "}</p>
            </label>

            <label className={sliderLabelClass}>
              <span className={sliderHeaderClass}>
                <span>{t("Auto detect interval")}</span>
                <span className="flex items-center gap-2">
                  {detectionSettings.autoDetectInterval}s
                  <ResetButton
                    onClick={() =>
                      updateDetectionSettings({ autoDetectInterval: DEFAULT_DETECTION_SETTINGS.autoDetectInterval })
                    }
                    disabled={detectionSettings.autoDetectInterval === DEFAULT_DETECTION_SETTINGS.autoDetectInterval}
                  />
                </span>
              </span>
              <input
                type="range"
                min={1}
                max={60}
                step={1}
                value={detectionSettings.autoDetectInterval}
                onChange={(e) => updateDetectionSettings({ autoDetectInterval: Number(e.currentTarget.value) })}
              />
              <p className="text-xs text-ink/70">
                {t("Delay after each scan finishes. Scans never overlap. Enable auto detection from Gallery.") + " "}</p>
            </label>

            </div></Accordion>
          </div>
        </section>
      </div>
    </main>
  );
}
