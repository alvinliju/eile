// Base URL for the zero-knowledge Rust sync & partner server.
// Empty string uses same-origin paths (local Vite proxy or single-host Caddy).
// Set VITE_API_BASE=https://your-api-host for GitHub Pages or Capacitor mobile builds.
export const API_BASE = (import.meta.env.VITE_API_BASE ?? '').trim().replace(/\/+$/, '')

export function apiUrl(path: string): string {
  return API_BASE ? `${API_BASE}${path}` : path
}
