import { useLanguage } from "../lib/Language";
import { useEffect, useId, useRef, useState, type PointerEvent, type KeyboardEvent } from 'react';
import { invoke } from '@tauri-apps/api/core';
import type { DetectionRegion } from '../lib/DetectionSettings';
import { editRegion, type Point, type RegionDrag, type RegionRect } from '../lib/DetectionGeometry';
import { fieldClass, primaryButtonClass, secondaryButtonClass, resetButtonClass } from '../lib/Styles';
import Switch from './Switch';

interface Preview { imageUrl: string; width: number; height: number }
interface Props {
  regions: DetectionRegion[]; windowTitle: string;
  onUpdate: (index: number, patch: Partial<DetectionRegion>) => void;
  onAdd: () => void; onRemove: (index: number) => void; onReset: () => void;
}
type Drag = { index: number; origin: RegionRect; start: Point; mode: RegionDrag; pointer: number; clientX: number; clientY: number };
const corners = ['nw','ne','sw','se'] as const;
const cornerStyle = { nw: '-left-3 -top-3 cursor-nwse-resize', ne: '-right-3 -top-3 cursor-nesw-resize', sw: '-left-3 -bottom-3 cursor-nesw-resize', se: '-right-3 -bottom-3 cursor-nwse-resize' };

async function screenshotPreview(file: File): Promise<Preview> {
  if (!['image/png','image/jpeg','image/webp'].includes(file.type) || file.size > 20 * 1024 * 1024) throw new Error('Choose a PNG, JPEG or WebP screenshot smaller than 20 MB.');
  const url = URL.createObjectURL(file);
  try {
    const image = new Image(); image.src = url; await image.decode();
    const ratio = Math.min(1, 1600 / image.naturalWidth, 1000 / image.naturalHeight);
    const canvas = document.createElement('canvas'); canvas.width = Math.max(1, Math.round(image.naturalWidth * ratio)); canvas.height = Math.max(1, Math.round(image.naturalHeight * ratio));
    const context = canvas.getContext('2d'); if (!context) throw new Error('Could not read this screenshot. Try another image.');
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return { imageUrl: canvas.toDataURL('image/png'), width: image.naturalWidth, height: image.naturalHeight };
  } finally { URL.revokeObjectURL(url); }
}
export default function DetectionRegionEditor({ regions, windowTitle, onUpdate, onAdd, onRemove, onReset }: Props) {
  const { t } = useLanguage();
  const [preview, setPreview] = useState<Preview | null>(null);
  const [selected, setSelected] = useState(0);
  const [draft, setDraft] = useState<{ index: number; rect: RegionRect } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const canvas = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  const generation = useRef(0);
  const fileId = useId();
  const active = Math.min(selected, regions.length - 1);
  const region = regions[active];
  useEffect(() => () => { generation.current++; }, []);
  useEffect(() => { generation.current++; setPreview(null); setBusy(false); setError(null); cancel(); }, [windowTitle]);
  function point(e: { clientX: number; clientY: number }): Point {
    const box = canvas.current!.getBoundingClientRect();
    return { x: Math.max(0, Math.min(1, (e.clientX - box.left) / Math.max(1, box.width))), y: Math.max(0, Math.min(1, (e.clientY - box.top) / Math.max(1, box.height))) };
  }
  function begin(e: PointerEvent, index: number, mode: RegionDrag) {
    if (e.button !== 0 || !preview || !regions[index]) return;
    e.preventDefault(); e.stopPropagation();
    setSelected(index);
    drag.current = { index, mode, origin: { ...regions[index] }, start: point(e), pointer: e.pointerId, clientX: e.clientX, clientY: e.clientY };
    canvas.current!.setPointerCapture(e.pointerId);
  }
  function move(e: PointerEvent) {
    const current = drag.current;
    if (current && current.pointer === e.pointerId) setDraft({ index: current.index, rect: editRegion(current.origin, current.start, point(e), current.mode) });
  }
  function finish(e: PointerEvent) {
    const current = drag.current;
    if (!current || current.pointer !== e.pointerId) return;
    drag.current = null; setDraft(null);
    if (Math.hypot(e.clientX - current.clientX, e.clientY - current.clientY) >= 3) onUpdate(current.index, editRegion(current.origin, current.start, point(e), current.mode));
    if (canvas.current?.hasPointerCapture(e.pointerId)) canvas.current.releasePointerCapture(e.pointerId);
  }
  function cancel() { drag.current = null; setDraft(null); }
  function keyboard(e: KeyboardEvent<HTMLDivElement>, index: number) {
    if (e.key === 'Escape') { cancel(); return; }
    if (e.target !== e.currentTarget) return;
    const delta = ({ ArrowLeft: [-0.005,0], ArrowRight: [0.005,0], ArrowUp: [0,-0.005], ArrowDown: [0,0.005] } as Record<string, number[]>)[e.key];
    if (!delta) return;
    e.preventDefault(); setSelected(index);
    onUpdate(index, editRegion(regions[index], { x: 0, y: 0 }, { x: delta[0], y: delta[1] }, e.shiftKey ? 'se' : 'move'));
  }
  async function load(file?: File) {
    const request = ++generation.current;
    setBusy(true); setError(null); cancel();
    try {
      const result = file ? await screenshotPreview(file) : await invoke<Preview>('capture_window_preview', { windowTitle });
      if (request === generation.current) setPreview(result);
    } catch (err) { if (request === generation.current) setError(String(err)); }
    finally { if (request === generation.current) setBusy(false); }
  }
  return <section aria-labelledby="scan-region-heading" className="flex min-w-0 flex-col gap-4">
    <div className="flex flex-wrap items-center justify-between gap-3"><div className="flex items-center gap-3"><h3 id="scan-region-heading" className="text-base font-semibold">{t("Scan regions")}</h3><button type="button" onClick={() => { cancel(); onReset(); }} className={resetButtonClass}>{t("Reset regions")}</button></div>
    <div className="flex flex-wrap items-center gap-2">
      <button type="button" disabled={busy || !windowTitle.trim()} onClick={() => void load()} className={`${primaryButtonClass} text-sm disabled:opacity-50`}>{busy ? t("Loading image...") : t("Capture game")}</button>
      <label htmlFor={fileId} className={`${secondaryButtonClass} cursor-pointer text-sm ${busy ? 'pointer-events-none opacity-50' : ''}`}>{t("Load screenshot")}</label>
      <input id={fileId} type="file" accept="image/png,image/jpeg,image/webp" aria-label={t("Load screenshot")} disabled={busy} className="sr-only" onChange={(e) => { const file=e.currentTarget.files?.[0]; if (file) void load(file); e.currentTarget.value=''; }} />
    </div></div>
    {preview && <p className="text-xs tabular-nums text-ink/70">{t("Image:") + " "}{preview.width} x {preview.height}</p>}
    {error && <p role="alert" className="text-sm text-blood">{error}</p>}
    <div className="flex flex-wrap gap-2" aria-label={t("Select a scan region")}>
      {regions.map((r,index) => <button key={index} type="button" aria-pressed={index === active} onClick={() => { cancel(); setSelected(index); }} className={`rounded border px-3 py-1.5 text-sm ${index === active ? 'border-blood bg-blood text-bone' : 'border-ink/20 bg-bone text-ink hover:border-blood'}`}>{t("Region") + " "}{index+1}{r.enabled ? '' : t(" (off)")}</button>)}
      <button type="button" onClick={() => { cancel(); onAdd(); setSelected(regions.length); }} className="rounded px-3 py-1.5 text-sm font-semibold text-blood hover:bg-blood/10">{t("Add region")}</button>
    </div>
    <div ref={canvas} data-testid="region-canvas" className={`relative w-full touch-none select-none rounded bg-fog-deep ${preview ? 'cursor-crosshair' : 'flex min-h-56 items-center justify-center'}`} onPointerDown={(e) => begin(e,active,'draw')} onPointerMove={move} onPointerUp={finish} onPointerCancel={cancel} onLostPointerCapture={cancel}>
      {preview ? <>
        <img src={preview.imageUrl} alt={t("Captured game window for placing scan regions")} draggable={false} className="block h-auto w-full rounded" onError={() => { setPreview(null); setError('Could not display this image. Capture again or load another screenshot.'); }} />
        {regions.map((r,index) => {
          const rect = draft?.index === index ? draft.rect : r;
          return <div key={index} tabIndex={index === active ? 0 : -1} role="group" aria-label={`Region ${index+1}: arrow keys move, Shift and arrow keys resize`} onKeyDown={(e) => keyboard(e,index)} onPointerDown={(e) => begin(e,index,'move')} className={`absolute cursor-move border-2 outline-none focus-visible:ring-4 focus-visible:ring-blood-light ${index===active ? 'z-10 border-blood-light bg-blood/15' : 'border-bone/80 bg-black/10'} ${r.enabled ? '' : 'opacity-50'}`} style={{ left:`${rect.x*100}%`,top:`${rect.y*100}%`,width:`${rect.width*100}%`,height:`${rect.height*100}%` }}>
            <span className={`absolute left-0 top-0 px-1.5 text-xs font-semibold text-bone ${index===active ? 'bg-blood' : 'bg-fog-dark'}`}>{index+1}</span>
            {index===active && corners.map((corner) => <span key={corner} data-corner={corner} aria-hidden="true" className={`absolute flex h-6 w-6 items-center justify-center ${cornerStyle[corner]}`} onPointerDown={(e) => begin(e,index,corner)}><span className="h-2.5 w-2.5 rounded-sm border border-blood bg-bone" /></span>)}
          </div>;
        })}
      </> : <div className="max-w-sm px-6 py-10 text-center text-bone"><p className="font-semibold">{t("Place the boxes over the map name")}</p><p className="mt-2 text-sm leading-relaxed text-bone/75">{t("Capture your open game or load a screenshot. Then drag a box, resize its corners, or draw a new area for the selected region.")}</p></div>}
    </div>
    <p className="text-xs leading-relaxed text-ink/70">{preview ? t("Drag to move. Pull a corner to resize. Draw on the background to replace the selected region. Changes save when you release. Arrow keys move; Shift + arrows resize.") : t("Game capture is a single snapshot. Keep the game open and restored, or use a screenshot of the same game window.")}</p>
    {region && <>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
        <Switch label={t("Enabled")} checked={region.enabled} onChange={(value) => onUpdate(active,{enabled:value})} />
        <Switch label={t("Auto detect")} checked={region.scanOnAutoDetect} onChange={(value) => onUpdate(active,{scanOnAutoDetect:value})} />
        <Switch label={t("Hotkey scan")} checked={region.scanOnShortcut} onChange={(value) => onUpdate(active,{scanOnShortcut:value})} />
        <Switch label={t("Grayscale")} checked={region.grayscale} onChange={(value) => onUpdate(active,{grayscale:value})} />
      </div>
      <details className="border-t border-ink/15 pt-3"><summary className="cursor-pointer text-sm font-medium text-ink">{t("Fine-tune Region") + " "}{active+1}</summary>
        <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">{(['x','y','width','height'] as const).map((field) => <label key={field} className="flex min-w-0 flex-col gap-1 text-xs text-ink"><span className="capitalize">{t(field)} (%)</span><input type="number" min={0} max={100} step={0.1} value={Math.round(region[field]*1000)/10} onChange={(e) => onUpdate(active,{[field]:Number(e.currentTarget.value)/100})} className={`w-full ${fieldClass}`} /></label>)}</div>
        <button type="button" disabled={regions.length<=1} onClick={() => { cancel(); onRemove(active); setSelected(Math.max(0,active-1)); }} className={`mt-3 ${resetButtonClass}`}>{t("Remove Region") + " "}{active+1}</button>
      </details>
    </>}
  </section>;
}
