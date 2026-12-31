import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import "./index.css";
import { setupPwaAutoRefresh } from "./lib/pwa";

try {
  setupPwaAutoRefresh();
} catch (error) {
  console.warn("[PWA] Auto-refresh setup failed:", error);
}

// Recover cleanly if a stale cached tab requests an old Vite chunk hash after a new deploy
if (typeof window !== "undefined") {
  window.addEventListener("vite:preloadError", (event) => {
    const guardKey = `vite_preload_reloaded:${window.location.pathname}`;
    try {
      const last = Number(window.sessionStorage.getItem(guardKey) || "0");
      if (Date.now() - last > 15_000) {
        window.sessionStorage.setItem(guardKey, String(Date.now()));
        event.preventDefault();
        window.location.reload();
      }
    } catch {
      event.preventDefault();
      window.location.reload();
    }
  });
}

// Hide the initial HTML loader once React has rendered actual content
const hideInitialLoader = () => {
    const loader = document.getElementById("initial-loader");
    if (loader) {
        loader.classList.add("hidden");
        // Remove from DOM after transition completes
        setTimeout(() => loader.remove(), 300);
    }
};

// Watch for when React renders actual content
const waitForContent = () => {
    const root = document.getElementById("root");
    if (!root) return;

    // Check if root has meaningful content
    const checkContent = () => {
        // If root has child elements, hide loader immediately
        // We're now confident React has rendered something
        if (root.children.length > 0) {
            hideInitialLoader();
            return true;
        }
        return false;
    };

    // Check immediately
    if (checkContent()) return;

    // Otherwise, observe for changes
    const observer = new MutationObserver(() => {
        if (checkContent()) {
            observer.disconnect();
        }
    });

    observer.observe(root, {
        childList: true,
        subtree: false, // Only watch direct children for faster detection
    });

    // Shorter fallback: hide after 1.5 seconds max
    // This prevents indefinite loading on very slow/offline networks
    setTimeout(() => {
        observer.disconnect();
        hideInitialLoader();
    }, 1500);
};

const rootElement = document.getElementById("root")!;
const root = createRoot(rootElement);
root.render(<App />);

// Start watching for content
waitForContent();

