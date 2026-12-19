/**
 * Builds an API endpoint URL.
 * Defaults to same-origin relative paths (recommended for single-service Cloud Run hosting),
 * and optionally prepends VITE_API_BASE_URL when frontend and backend are deployed on separate origins.
 */
export function apiUrl(path: string): string {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const env = (typeof import.meta !== 'undefined' && (import.meta as { env?: Record<string, string | undefined> }).env) || {};
  const rawBase = (env.VITE_API_BASE_URL || '').trim().replace(/\/+$/, '');
  if (!rawBase) {
    return normalizedPath;
  }
  return `${rawBase}${normalizedPath}`;
}
