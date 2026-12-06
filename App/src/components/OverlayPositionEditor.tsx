import { useLanguage } from "../lib/Language";
import { useRef, useState, type PointerEvent } from "react";
import { convertFileSrc } from "@tauri-apps/api/core";
import type { OverlaySettings } from "../lib/OverlaySettings";
import { positionFromPointer } from "../lib/OverlayPosition";

type Props = { settings: OverlaySettings; image?: string; imageVersion?: string; onChange: (position: { x: number; y: number }) => void };

export default function OverlayPositionEditor({ settings, image, imageVersion, onChange }: Props) {
  const { t } = useLanguage();
  const area = useRef<HTMLDivElement>(null);
  const tile = useRef<HTMLButtonElement>(null);
  const dragOffset = useRef({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const pos = settings.position ?? {
    x: settings.anchor.endsWith("right") ? 1 : 0,
    y: settings.anchor.startsWith("bottom") ? 1 : 0,
  };
  function move(e: PointerEvent<HTMLButtonElement>) {
    if (!area.current || !tile.current) return;
    const bounds = area.current.getBoundingClientRect();
    const box = tile.current.getBoundingClientRect();
    onChange(positionFromPointer(e.clientX - bounds.left - dragOffset.current.x,
      e.clientY - bounds.top - dragOffset.current.y, bounds.width - box.width, bounds.height - box.height));
  }
  return <div>
    <p className="mb-2 text-sm font-medium">{t("Drag the map to position it")}</p>
    <div ref={area} className="relative aspect-video w-full overflow-hidden rounded border border-ink/30 bg-fog-dark">
      <button ref={tile} type="button" aria-label={t("Drag map preview")} className="absolute touch-none cursor-move border border-white/70 bg-black/70 text-[8px] text-white"
        style={{ left: `${pos.x * 100}%`, top: `${pos.y * 100}%`, transform: `translate(${-pos.x * 100}%, ${-pos.y * 100}%)`, width: `${Math.max(8, Math.min(45, settings.size / window.screen.width * 100))}%` }}
        onPointerDown={(e) => { const b = e.currentTarget.getBoundingClientRect(); dragOffset.current = { x: e.clientX - b.left, y: e.clientY - b.top }; e.currentTarget.setPointerCapture(e.pointerId); setDragging(true); }}
        onPointerMove={(e) => { if (dragging) move(e); }}
        onPointerUp={() => setDragging(false)} onPointerCancel={() => setDragging(false)}>
        <span className="block">{t("Close map → wait for next match:")}</span>
        {image ? <img src={`${convertFileSrc(image)}?v=${imageVersion ?? "0"}`} alt="" draggable={false} className="w-full" /> : <span className="block py-3">{t("MAP")}</span>}
      </button>
    </div>
  </div>;
}
