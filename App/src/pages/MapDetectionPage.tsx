import { Link } from 'react-router-dom';
import { useDetection } from '../lib/DetectionContext';
import { formatAccelerator } from '../lib/Shortcut';
import { headingClass, primaryButtonClass, secondaryButtonClass, panelClass } from '../lib/Styles';

export default function MapDetectionPage() {
  const { settings, scanning, status, candidate, lastTexts, lastMatch, scanDuration, previews, error, scanNow } = useDetection();
  return <main className="mx-auto w-full max-w-[1440px] px-5 py-7 text-left sm:px-8">
    <header className="mb-6 flex flex-wrap items-start justify-between gap-4">
      <div><h1 className={headingClass}>Detection</h1><p className="mt-1 text-sm text-ink/75">See what the detector reads from your game.</p></div>
      <div className="flex flex-wrap gap-2"><Link to="/settings?tab=detect" className={secondaryButtonClass}>Edit scan regions</Link><button type="button" disabled={scanning} onClick={() => void scanNow()} className={`${primaryButtonClass} disabled:opacity-60`}>{scanning ? 'Scanning...' : 'Scan now'}</button></div>
    </header>
    <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[280px_minmax(0,1fr)]">
      <section aria-label="Detection status" className={`flex flex-col gap-4 p-5 ${panelClass}`}>
        <h2 className="font-display text-xl">Last result</h2>
        <div><p className="text-xs text-ink/70">Matched map</p><p className="mt-1 font-semibold">{lastMatch ?? 'No map selected'}</p></div>
        <div><p className="text-xs text-ink/70">Status</p><p className="mt-1 capitalize">{status}{candidate ? `: ${candidate}` : ''}</p></div>
        {scanDuration !== null && <p className="text-sm tabular-nums text-ink/75">Last scan: {Math.round(scanDuration)} ms</p>}
        {error && <p role="alert" className="text-sm text-blood">{error}</p>}
        <p className="border-t border-ink/15 pt-4 text-xs leading-relaxed text-ink/70">Press {formatAccelerator(settings.scanShortcut)} to scan while the game is focused. If the wrong text appears, adjust the scan regions in Settings.</p>
      </section>
      <section aria-labelledby="scan-previews-heading" className="min-w-0">
        <h2 id="scan-previews-heading" className="mb-3 font-display text-xl">Scan previews</h2>
        {previews.length > 0 ? <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">{previews.map((preview,index) => <div key={index} className={`flex min-w-0 flex-col gap-3 p-4 ${panelClass}`}>
          <h3 className="text-sm font-semibold">Region {index+1}</h3>
          <img src={preview} alt={`Scan region ${index+1} preview`} className="h-auto max-w-full rounded bg-fog-deep" />
          <p className="break-words font-mono text-xs leading-relaxed text-ink/80">{lastTexts[index] || 'No text read in this region.'}</p>
        </div>)}</div> : <div className="rounded border border-dashed border-ink/25 px-6 py-12 text-center text-sm text-ink/75">Open the game and run a scan to see the captured areas and recognized text.</div>}
      </section>
    </div>
  </main>;
}
