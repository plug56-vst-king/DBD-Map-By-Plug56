export interface AppUpdateInfo { currentVersion: string; latestVersion: string; updateAvailable: boolean; releaseUrl: string }
export interface CachedAppUpdate { fetchedAt: number; info: AppUpdateInfo }
export const UPDATE_CACHE_KEY = 'app-update-cache';
export const UPDATE_ENABLED_KEY = 'app-update-enabled';
export const UPDATE_DISMISSED_KEY = 'app-update-dismissed';
export const RELEASE_PAGE = 'https://github.com/plug56-vst-king/DBD-Map-By-Plug56/releases/latest';
export function cachedUpdate(value: unknown, current: string, now = Date.now()): AppUpdateInfo | null {
  if (!value || typeof value !== 'object') return null;
  const cache = value as CachedAppUpdate;
  if (!Number.isFinite(cache.fetchedAt) || cache.fetchedAt > now || now - cache.fetchedAt > 6 * 60 * 60 * 1000) return null;
  const info = cache.info;
  if (!info || info.currentVersion !== current || !/^\d+\.\d+\.\d+$/.test(info.latestVersion) || typeof info.updateAvailable !== 'boolean' || info.releaseUrl !== RELEASE_PAGE) return null;
  return info;
}
