import { useLanguage } from "../lib/Language";
import { useState } from "react";
import { invoke, convertFileSrc } from "@tauri-apps/api/core";

import { getCreators } from "../lib/Gallery";
import { loadGlobalSettings } from "../lib/GlobalSettings";
import { useDetection } from "../lib/DetectionContext";
import {
  pageClass,
  fieldClass,
  primaryButtonClass,
  secondaryButtonClass,
  outlineButtonClass,
  panelClass,
} from "../lib/Styles";
import PageHeading from "../components/PageHeading";
import Switch from "../components/Switch";

export default function GalleryPage() {
  const { t } = useLanguage();
  const { settings: detectionSettings, updateSettings: updateDetectionSettings, clearMap, images,
    selectMap, overlayVisible, toggleOverlayVisible, refreshGalleryImages, lastMatch, status, candidate, error } = useDetection();
  const [search, setSearch] = useState("");
  const [creatorFilter, setCreatorFilter] = useState(() => loadGlobalSettings().preferredCreator);
  const [popoutError, setPopoutError] = useState<string | null>(null);

  async function openPopout() {
    try { await invoke("open_obs_popout"); setPopoutError(null); }
    catch (err) { setPopoutError(String(err)); }
  }

  const creators = getCreators(images);

  const filtered = images.filter((image) => {
    const term = search.toLowerCase();
    // Searching the family name (e.g. "Coldwind Farm") surfaces every map in
    // that realm, even though each tile's displayed name is just its own
    // filename ("Rotten Fields").
    const matchesSearch =
      image.name.toLowerCase().includes(term) || image.family.toLowerCase().includes(term);
    const matchesCreator = !creatorFilter || image.creator === creatorFilter;
    return matchesSearch && matchesCreator;
  });

  return (
    <main className={pageClass}>
      <PageHeading>DBD Map By Plug56</PageHeading>

      <div className="mb-6 flex w-full max-w-[480px] gap-2">
        <input
          className={`w-full ${fieldClass}`}
          type="text"
          placeholder={t("Search images...")}
          value={search}
          onChange={(e) => setSearch(e.currentTarget.value)}
        />
        <select
          value={creatorFilter}
          onChange={(e) => setCreatorFilter(e.currentTarget.value)}
          className={`shrink-0 ${fieldClass}`}
        >
          <option value="">{t("All creators")}</option>
          {creators.map((creator) => (
            <option key={creator} value={creator}>
              {creator}
            </option>
          ))}
        </select>
        <button onClick={refreshGalleryImages} className={`shrink-0 ${secondaryButtonClass}`}>
          {t("Refresh") + " "}</button>
      </div>

      <div className="mb-6 flex w-full max-w-[480px] gap-2">
        <button onClick={toggleOverlayVisible} disabled={!lastMatch} className={`flex-1 ${primaryButtonClass} disabled:opacity-50`}>
          {overlayVisible ? t("Hide Overlay") : t("Show Overlay")}
        </button>
        <button onClick={clearMap} className={`flex-1 ${secondaryButtonClass}`}>
          {t("Close & Detect") + " "}</button>
        <button onClick={openPopout} className={`flex-1 ${outlineButtonClass}`}>
          {t("Popout OBS") + " "}</button>
      </div>

      <p className="mb-4 text-sm text-ink/70">
        {status === "confirming" ? `${t('Confirming')} ${candidate}…` : status === "scanning" ? t("Reading map name…") :
          status === "syncing" ? t("Waiting for map updates…") : detectionSettings.autoDetectEnabled ? t("Auto detect: waiting for map name") : lastMatch ? `${t('Current map:')} ${lastMatch}` : t("Auto detect is off")}
      </p>
      {popoutError && <p className="mb-4 text-xs text-blood">{popoutError}</p>}
      {error && <p role="alert" className="mb-4 text-xs text-blood">{error}</p>}

      <div className="mb-6 flex w-full max-w-[480px] items-center justify-center">
        <Switch
          checked={detectionSettings.autoDetectEnabled}
          onChange={(checked) => updateDetectionSettings({ autoDetectEnabled: checked })}
          label={t("Auto Detect")}
        />
      </div>

      <div className="grid w-full grid-cols-[repeat(auto-fill,minmax(200px,1fr))] gap-6">
        {filtered.map((image) => (
          <button
            key={image.path}
            onClick={() => selectMap(image)}
            className={`flex flex-col items-center p-5 font-medium text-ink transition-all duration-200 hover:-translate-y-1 hover:border-blood/50 ${panelClass}`}
          >
            <img
              src={`${convertFileSrc(image.path)}?v=${image.version ?? "0"}`}
              loading="lazy"
              decoding="async"
              className="h-44 py-3"
              alt={image.name}
            />
            <span>{image.name}</span>
          </button>
        ))}
        {filtered.length === 0 && (
          <p className="col-span-full mt-4 text-ink/65">
            {images.length === 0
              ? t("No maps saved yet. Connect to the internet and reopen the app to sync Hens callouts.")
              : `${t('No images match')} "${search}"`}
          </p>
        )}
      </div>
    </main>
  );
}
