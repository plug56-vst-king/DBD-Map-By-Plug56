import { useEffect, useRef, useState } from 'react';
import { useDetection } from '../lib/DetectionContext';
import { useLanguage } from '../lib/Language';
import { formatAccelerator } from '../lib/Shortcut';
import { fieldClass, primaryButtonClass } from '../lib/Styles';

const KEY = 'usage-guide-v6';
function firstTime() {
  try { return localStorage.getItem(KEY) !== 'done'; } catch { return true; }
}

export default function WelcomeGuide() {
  const { t, language, setLanguage } = useLanguage();
  const { settings } = useDetection();
  const [open, setOpen] = useState(firstTime);
  const done = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const show = () => setOpen(true);
    window.addEventListener('open-usage-guide', show);
    return () => window.removeEventListener('open-usage-guide', show);
  }, []);
  useEffect(() => { if (open) done.current?.focus(); }, [open]);
  function finish() {
    try { localStorage.setItem(KEY, 'done'); } catch { /* session only */ }
    setOpen(false);
  }
  if (!open) return null;
  return <div className="fixed inset-0 z-[70] flex items-center justify-center overflow-y-auto bg-black/75 p-4">
    <section role="dialog" aria-modal="true" aria-labelledby="welcome-title" className="my-auto w-full max-w-lg rounded border border-ink/20 bg-bone p-6 text-ink shadow-xl sm:p-8">
      <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div><h1 id="welcome-title" className="text-xl font-bold">{t('Quick start')}</h1><p className="mt-1 text-sm text-ink/75">DBD Map By Plug56</p></div>
        <label className="flex items-center gap-2 text-sm">{t('Language')}<select value={language} onChange={(event) => setLanguage(event.currentTarget.value === 'th' ? 'th' : 'en')} className={fieldClass}><option value="en">English</option><option value="th">ไทย</option></select></label>
      </div>
      <div role="note" className="mb-5 flex items-start gap-3 rounded border-2 border-blood bg-blood/10 p-3 text-sm leading-relaxed text-ink">
        <span aria-hidden className="text-lg leading-none">⚠️</span>
        <p><strong className="text-blood">{t('Windowed Fullscreen only:')}</strong> {t('Set the game display mode to Windowed Fullscreen (borderless). Exclusive Fullscreen and Windowed cannot be captured, so no map will appear.')}</p>
      </div>
      <div role="note" className="mb-4 flex items-start gap-3 rounded border border-ink/25 bg-ink/5 p-3 text-sm leading-relaxed text-ink">
        <span aria-hidden className="text-lg leading-none">🌐</span>
        <p><strong className="text-ink">{t('English game text only:')}</strong> {t('Map names are read in English. If the game is set to Thai, the app will not detect the map — change the in-game text language to English.')}</p>
      </div>
      <h2 className="mt-5 text-sm font-semibold uppercase tracking-wide text-ink/75">{t('How to use')}</h2>
      <ol className="mt-2 list-decimal space-y-2 pl-5 text-sm leading-relaxed">
        <li>{t('Open the game and app, then wait for automatic map detection.')}</li>
        <li>{t('After the match, close the map and wait for the next match:')} <strong>{formatAccelerator(settings.closeShortcut)}</strong></li>
      </ol>
      <h2 className="mt-5 text-sm font-semibold uppercase tracking-wide text-ink/75">{t('If the map does not appear')}</h2>
      <ol className="mt-2 list-decimal space-y-2 pl-5 text-sm leading-relaxed">
        <li>{t('Hold Tab for a few seconds so the app can read the map name.')}</li>
        <li>{t('Still not detected? Open Settings → Detect and adjust the scan regions.')}</li>
      </ol>
      <p className="mt-5 text-xs text-ink/70">{t('You can reopen this guide from How to use in the left menu.')}</p>
      <button ref={done} type="button" onClick={finish} className={`mt-5 w-full ${primaryButtonClass}`}>{t('Got it')}</button>
    </section>
  </div>;
}
