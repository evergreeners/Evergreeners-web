function getDefaultServiceWorker(): ServiceWorkerContainer | undefined {
  try {
    return typeof navigator !== "undefined" ? navigator.serviceWorker : undefined;
  } catch (error) {
    console.warn("[PWA] Service worker API unavailable:", error);
    return undefined;
  }
}

/**
 * Reloads the tab once when an updated PWA Service Worker takes control over an
 * already-controlled page, so returning visitors don't stay stuck on stale routes
 * after a deployment. First-time visitors (no prior controller) are never reloaded.
 */
export function setupPwaAutoRefresh(
  sw: ServiceWorkerContainer | undefined = getDefaultServiceWorker(),
  onReload: () => void = () => window.location.reload()
): () => void {
  if (!sw) return () => {};

  try {
    const hadController = Boolean(sw.controller);
    let refreshing = false;

    const handleControllerChange = () => {
      if (!hadController || refreshing) return;
      refreshing = true;
      onReload();
    };

    sw.addEventListener("controllerchange", handleControllerChange);

    const handleVisibilityChange = () => {
      if (typeof document !== "undefined" && document.visibilityState === "visible") {
        sw.getRegistration?.()
          .then((reg) => reg?.update())
          .catch((error) => {
            console.debug("[PWA] Service worker update check failed:", error);
          });
      }
    };

    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", handleVisibilityChange);
    }

    return () => {
      sw.removeEventListener("controllerchange", handleControllerChange);
      if (typeof document !== "undefined") {
        document.removeEventListener("visibilitychange", handleVisibilityChange);
      }
    };
  } catch (error) {
    console.warn("[PWA] Auto-refresh setup failed:", error);
    return () => {};
  }
}
