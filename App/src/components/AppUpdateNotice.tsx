import { useAppUpdate } from '../lib/AppUpdateContext';
import { secondaryButtonClass } from '../lib/Styles';
import Switch from './Switch';

export function AppUpdateBanner() {
  const update = useAppUpdate();
  if (!update.notification) return null;
  return <div role="status" className="mx-5 mt-5 flex flex-wrap items-center gap-3 rounded border border-blood/30 bg-bone px-4 py-3 text-sm text-ink sm:mx-8">
    <p className="min-w-0 flex-1"><strong>Version {update.info?.latestVersion} is available.</strong> Update when you finish playing.</p>
    <button type="button" onClick={() => void update.openRelease()} className="font-semibold text-blood underline underline-offset-4 hover:text-blood-dark">View release</button>
    <button type="button" onClick={update.dismiss} aria-label="Dismiss update notification" className="rounded p-2 text-ink/70 hover:bg-ink/10">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" /></svg>
    </button>
  </div>;
}
export function AppUpdateSettings() {
  const update = useAppUpdate();
  return <section aria-labelledby="app-updates-heading" className="flex flex-col gap-3 border-t border-ink/15 pt-5">
    <div className="flex items-baseline justify-between gap-3"><h2 id="app-updates-heading" className="font-display text-xl">App updates</h2><span className="text-sm text-ink/70">v{update.currentVersion}</span></div>
    <Switch checked={update.enabled} onChange={update.setEnabled} label="Check on launch" />
    <p className="text-sm text-ink/75" aria-live="polite">{update.checking ? 'Checking GitHub...' : update.info?.updateAvailable ? `Version ${update.info.latestVersion} is available.` : update.info ? 'You are up to date.' : 'Check for a newer app version.'}</p>
    {update.error && <p role="alert" className="text-sm text-blood">{update.error}</p>}
    <div className="flex flex-wrap gap-2">
      <button type="button" disabled={update.checking} onClick={() => void update.check(true)} className={`${secondaryButtonClass} text-sm disabled:opacity-50`}>{update.checking ? 'Checking...' : 'Check now'}</button>
      {update.info?.updateAvailable && <button type="button" onClick={() => void update.openRelease()} className="rounded px-2 text-sm font-semibold text-blood underline underline-offset-4">View release</button>}
    </div>
    <p className="text-xs leading-relaxed text-ink/70">Notifies only. You choose when to install.</p>
  </section>;
}
