/**
 * Reloads the tab once when an updated PWA Service Worker takes control over an
 * already-controlled page, so returning visitors don't stay stuck on stale routes
 * after a deployment. First-time visitors (no prior controller) are never reloaded.
 */
export function setupPwaAutoRefresh(
  sw: ServiceWorkerContainer | undefined =
    typeof navigator !== "undefined" ? navigator.serviceWorker : undefined,
  onReload: () => void = () => window.location.reload()
): () => void {
  if (!sw) return () => {};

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
      sw.getRegistration?.().then((reg) => reg?.update()).catch(() => {});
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
}
