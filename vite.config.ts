import { defineConfig } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import { componentTagger } from "lovable-tagger";
import { VitePWA } from "vite-plugin-pwa";

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => ({
  server: {
    host: "::",
    port: 8080,
    proxy: {
      "/api": {
        target: "http://localhost:3000",
        changeOrigin: true,
        secure: false,
      },
      "/learn-git-branching": {
        target: "http://localhost:3000",
        changeOrigin: true,
        secure: false,
      },
      // Public Year Wrap preview page (OG HTML -> SPA redirect). The regex keeps
      // /wrapped itself on the SPA.
      "^/w/": {
        target: "http://localhost:3000",
        changeOrigin: true,
        secure: false,
      },
    },
    hmr: {
      overlay: false,
    },
  },
  plugins: [
    react(),
    mode === "development" && componentTagger(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.png', 'favicon.ico', 'robots.txt', 'icon.png'],
      workbox: {
        // Ensure new deploys take control immediately and evict stale precached bundles
        cleanupOutdatedCaches: true,
        clientsClaim: true,
        skipWaiting: true,
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
        // Exclude server-proxied routes from the Service Worker's navigation fallback
        // This ensures the browser actually hits the network for auth callbacks, OG shares, and labs
        navigateFallbackDenylist: [/^\/api/, /^\/w\//, /^\/learn-git-branching/],
        // Keep large media assets out of the upfront precache manifest
        globIgnores: ['audio/**', 'videos/**'],
      },
      manifest: {
        name: 'Evergreeners',
        short_name: 'Evergreeners',
        description: 'Turn your daily workflow into a visual legacy.',
        theme_color: '#000000',
        background_color: '#000000',
        display: 'standalone',
        orientation: 'portrait',
        icons: [
          {
            src: 'icon.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any'
          },
          {
            src: 'icon.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any'
          }
        ]
      }
    })
  ].filter(Boolean),
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          three: ["three"],
          motion: ["framer-motion"],
          charts: ["recharts"],
        },
      },
    },
  },
}));
