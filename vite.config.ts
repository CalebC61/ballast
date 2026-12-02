import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

/**
 * GitHub Pages serves the site at /ballast/. A relative base keeps those asset
 * URLs working. The native app is the WebView root, so `vite build --mode app`
 * must not pick up a /ballast/ prefix either.
 */
export function assetBase(mode: string) {
  return mode === 'app' ? './' : './';
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => ({
  base: assetBase(mode),
  plugins: [react()],
  test: { exclude: ['e2e/**', 'node_modules/**', 'dist/**', 'android/**'] },
}))
