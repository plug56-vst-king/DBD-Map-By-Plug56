import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { invoke } from '@tauri-apps/api/core';
import packageJson from '../../package.json';
import { cachedUpdate, UPDATE_CACHE_KEY, UPDATE_ENABLED_KEY, UPDATE_DISMISSED_KEY, type AppUpdateInfo } from './AppUpdate';

function read(key: string) { try { return localStorage.getItem(key); } catch { return null; } }
function write(key: string, value: string) { try { localStorage.setItem(key, value); } catch { /* Preferences can still work for this session. */ } }
function getCached() {
  try { return cachedUpdate(JSON.parse(read(UPDATE_CACHE_KEY) ?? 'null'), packageJson.version); } catch { return null; }
}
let pending: Promise<AppUpdateInfo> | null = null;
function requestUpdate() {
  if (!pending) pending = invoke<AppUpdateInfo>('check_app_update').then((info) => {
    write(UPDATE_CACHE_KEY, JSON.stringify({ fetchedAt: Date.now(), info }));
    return info;
  }).finally(() => { pending = null; });
  return pending;
}
interface UpdateValue {
  currentVersion: string;
  enabled: boolean;
  info: AppUpdateInfo | null;
  checking: boolean;
  error: string | null;
  notification: boolean;
  setEnabled: (enabled: boolean) => void;
  check: (force?: boolean) => Promise<void>;
  dismiss: () => void;
  openRelease: () => Promise<void>;
}
const UpdateContext = createContext<UpdateValue | null>(null);
export function AppUpdateProvider({ children }: { children: ReactNode }) {
  const [enabled, setEnabledState] = useState(() => read(UPDATE_ENABLED_KEY) !== 'false');
  const [info, setInfo] = useState<AppUpdateInfo | null>(getCached);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dismissed, setDismissed] = useState(() => read(UPDATE_DISMISSED_KEY));
  const mounted = useRef(false);
  async function check(force = false) {
    const cache = !force ? getCached() : null;
    if (cache) { setInfo(cache); return; }
    setChecking(true); setError(null);
    try { const result = await requestUpdate(); if (mounted.current) setInfo(result); }
    catch { if (mounted.current) setError('Could not check for app updates. Check your connection and try again.'); }
    finally { if (mounted.current) setChecking(false); }
  }
  useEffect(() => {
    mounted.current = true;
    if (enabled) void check();
    return () => { mounted.current = false; };
  }, [enabled]);
  function setEnabled(value: boolean) { write(UPDATE_ENABLED_KEY, String(value)); setEnabledState(value); }
  function dismiss() { if (info) { write(UPDATE_DISMISSED_KEY, info.latestVersion); setDismissed(info.latestVersion); } }
  async function openRelease() {
    try { await invoke('open_app_release'); }
    catch { if (mounted.current) setError('Could not open GitHub. Try the release link on the project page.'); }
  }
  return <UpdateContext.Provider value={{ currentVersion: packageJson.version, enabled, info, checking, error,
    notification: enabled && !!info?.updateAvailable && dismissed !== info.latestVersion,
    setEnabled, check, dismiss, openRelease }}>{children}</UpdateContext.Provider>;
}
export function useAppUpdate() {
  const value = useContext(UpdateContext);
  if (!value) throw new Error('useAppUpdate needs AppUpdateProvider');
  return value;
}
