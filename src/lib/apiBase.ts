/**
 * Resolves the Earth Cash API origin for frontend fetch calls.
 * - Uses VITE_API_BASE_URL when explicitly provided at build time.
 * - On static GitHub Pages hosts (*.github.io), automatically routes /api/v1/*
 *   requests to the live Express backend at https://earth-ramp-hub.ai.studio.
 * - Otherwise uses same-origin ('') so local dev, Docker, and hosted builds work seamlessly.
 */
export const LIVE_API_ORIGIN = 'https://earth-ramp-hub.ai.studio';

export function getApiOrigin(): string {
  const envOrigin = (import.meta.env?.VITE_API_BASE_URL as string | undefined)?.trim();
  if (envOrigin) {
    return envOrigin.replace(/\/+$/, '').replace(/\/api\/v1$/, '');
  }
  if (
    typeof window !== 'undefined' &&
    (window.location.hostname.endsWith('.github.io') ||
      window.location.hostname === 'earthchain.xyz' ||
      window.location.hostname.endsWith('.earthchain.xyz'))
  ) {
    return LIVE_API_ORIGIN;
  }
  return '';
}

export function apiUrl(path: string): string {
  if (/^https?:\/\//i.test(path)) return path;
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  return `${getApiOrigin()}${normalizedPath}`;
}
