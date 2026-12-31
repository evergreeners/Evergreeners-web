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
      includeAssets: ['favicon.png'],
      workbox: {
        // Ensure new deploys take control immediately and evict stale precached bundles
        cleanupOutdatedCaches: true,
        clientsClaim: true,
        skipWaiting: true,
        // Never Cache-First precache index.html so refreshes always fetch fresh chunk hashes after deploy
        globPatterns: ['manifest.webmanifest'],
        navigateFallback: null,
        runtimeCaching: [
          {
            // Always try network first for page navigations so HTML matches Vercel's live hashed assets
            urlPattern: ({ request, url }) =>
              request.mode === 'navigate' &&
              !url.pathname.startsWith('/api') &&
              !url.pathname.startsWith('/w/') &&
              !url.pathname.startsWith('/learn-git-branching'),
            handler: 'NetworkFirst',
            options: {
              cacheName: 'evergreeners-pages-v1',
              networkTimeoutSeconds: 4,
              expiration: {
                maxEntries: 10,
                maxAgeSeconds: 24 * 60 * 60,
              },
            },
          },
          {
            // Content-hashed Vite JS/CSS chunks are immutable and cached on demand per visited route
            urlPattern: ({ url }) => url.pathname.startsWith('/assets/'),
            handler: 'CacheFirst',
            options: {
              cacheName: 'evergreeners-assets-v1',
              expiration: {
                maxEntries: 80,
                maxAgeSeconds: 30 * 24 * 60 * 60,
              },
            },
          },
          {
            urlPattern: ({ url }) => url.pathname.startsWith('/images/'),
            handler: 'StaleWhileRevalidate',
            options: {
              cacheName: 'evergreeners-images-v1',
              expiration: {
                maxEntries: 40,
                maxAgeSeconds: 14 * 24 * 60 * 60,
              },
            },
          },
        ],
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
        manualChunks(id) {
          if (!id.includes("node_modules")) return;
          if (id.includes("/node_modules/three/")) return "three";
          if (id.includes("/node_modules/framer-motion/") || id.includes("/node_modules/motion-dom/") || id.includes("/node_modules/motion-utils/")) return "motion";
          if (
            id.includes("/node_modules/react/") ||
            id.includes("/node_modules/react-dom/") ||
            id.includes("/node_modules/scheduler/") ||
            id.includes("/node_modules/react-router/") ||
            id.includes("/node_modules/react-router-dom/")
          ) {
            return "react-vendor";
          }
        },
      },
    },
  },
}));
