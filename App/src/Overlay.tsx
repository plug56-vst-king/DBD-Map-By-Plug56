import { useEffect, useState } from 'react';
import { listen } from '@tauri-apps/api/event';
import { invoke } from '@tauri-apps/api/core';
import { loadOverlaySettings, OverlaySettings } from './lib/OverlaySettings';
import { loadDetectionSettings, type DetectionSettings } from './lib/DetectionSettings';
import { formatAccelerator } from './lib/Shortcut';
import { EMPTY_OVERLAY, newestOverlay, type OverlaySnapshot } from './lib/OverlayState';
import { useLanguage } from './lib/Language';

interface OverlayProps {
  chromaKey?: boolean;
}

export default function Overlay({ chromaKey = false }: OverlayProps) {
  const { t } = useLanguage();
  const [content, setContent] = useState(EMPTY_OVERLAY);
  const [settings, setSettings] = useState<OverlaySettings>(() => loadOverlaySettings());
  const [shortcuts, setShortcuts] = useState<DetectionSettings>(() => loadDetectionSettings());
  const position = settings.position ?? { x: settings.anchor.endsWith('right') ? 1 : 0, y: settings.anchor.startsWith('bottom') ? 1 : 0 };

  useEffect(() => {
    let disposed = false;
    const unlistenContent = listen<OverlaySnapshot>('overlay-state', (event) => {
      if (!disposed) setContent((current) => newestOverlay(current, event.payload));
    });
    void unlistenContent.then(async () => {
      const snapshot = await invoke<OverlaySnapshot>('get_overlay_state');
      if (!disposed) setContent((current) => newestOverlay(current, snapshot));
    }).catch(console.error);
    const unlistenSettings = listen<OverlaySettings>('update-overlay-settings', (event) => {
      setSettings(event.payload);
    });
    const unlistenShortcuts = listen<DetectionSettings>('update-detection-settings', (event) => setShortcuts(event.payload));
    return () => {
      disposed = true;
      unlistenContent.then(fn => fn());
      unlistenSettings.then(fn => fn());
      unlistenShortcuts.then(fn => fn());
    };
  }, []);

  return (
    <div
      className="pointer-events-none relative h-screen w-screen overflow-hidden"
      style={chromaKey ? { backgroundColor: "#00ff00" } : undefined}
    >
      {content.imageUrl && <div className="absolute" style={{ left: `${position.x * 100}%`, top: `${position.y * 100}%`, transform: `translate(${-position.x * 100}%, ${-position.y * 100}%)`, width: settings.size }}>
        <div className="flex flex-wrap justify-between gap-x-1 bg-black/75 px-1 py-0.5 text-[10px] leading-snug text-white">
          <span>{t('Close map → wait for next match:')} {formatAccelerator(shortcuts.closeShortcut)}</span>
          <span>{t('Detect:')} {formatAccelerator(shortcuts.scanShortcut)}</span>
        </div>
        <img src={content.imageUrl} alt={content.mapName ?? ''} className="h-auto w-full" style={{ opacity: chromaKey ? 1 : settings.opacity }} />
      </div>}
    </div>
  );
}
