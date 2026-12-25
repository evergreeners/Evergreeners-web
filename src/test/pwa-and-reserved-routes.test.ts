import { describe, expect, it, vi } from "vitest";
import { setupPwaAutoRefresh } from "@/lib/pwa";
import { RESERVED_USERNAMES } from "@/pages/Profile";

function createFakeServiceWorker(hasController: boolean) {
  const listeners = new Map<string, Set<EventListener>>();

  const sw = {
    controller: hasController ? ({} as ServiceWorker) : null,
    addEventListener(type: string, listener: EventListener) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type)!.add(listener);
    },
    removeEventListener(type: string, listener: EventListener) {
      listeners.get(type)?.delete(listener);
    },
    dispatch(type: string) {
      for (const listener of listeners.get(type) ?? []) {
        listener(new Event(type));
      }
    },
  };

  return sw as unknown as ServiceWorkerContainer & { dispatch: (type: string) => void };
}

describe("setupPwaAutoRefresh", () => {
  it("does not reload on first-time service worker installation", () => {
    const sw = createFakeServiceWorker(false);
    const onReload = vi.fn();

    const cleanup = setupPwaAutoRefresh(sw, onReload);
    sw.dispatch("controllerchange");

    expect(onReload).not.toHaveBeenCalled();
    cleanup();
  });

  it("reloads exactly once when replacing an existing service worker controller", () => {
    const sw = createFakeServiceWorker(true);
    const onReload = vi.fn();

    const cleanup = setupPwaAutoRefresh(sw, onReload);
    sw.dispatch("controllerchange");
    sw.dispatch("controllerchange");

    expect(onReload).toHaveBeenCalledTimes(1);
    cleanup();
  });

  it("stops listening after cleanup is called", () => {
    const sw = createFakeServiceWorker(true);
    const onReload = vi.fn();

    const cleanup = setupPwaAutoRefresh(sw, onReload);
    cleanup();
    sw.dispatch("controllerchange");

    expect(onReload).not.toHaveBeenCalled();
  });

  it("catches restricted service worker errors instead of throwing during app boot", () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const brokenSw = {
      get controller() {
        throw new Error("SecurityError: ServiceWorker disabled");
      },
    } as unknown as ServiceWorkerContainer;

    expect(() => setupPwaAutoRefresh(brokenSw, vi.fn())).not.toThrow();
    expect(warnSpy).toHaveBeenCalled();
    warnSpy.mockRestore();
  });

  it("logs failed registration update checks via console.debug without unhandled rejections", async () => {
    const debugSpy = vi.spyOn(console, "debug").mockImplementation(() => {});
    const sw = createFakeServiceWorker(true);
    (sw as unknown as { getRegistration: () => Promise<{ update: () => Promise<void> }> }).getRegistration =
      vi.fn().mockResolvedValue({
        update: vi.fn().mockRejectedValue(new Error("Offline")),
      });

    const cleanup = setupPwaAutoRefresh(sw, vi.fn());
    document.dispatchEvent(new Event("visibilitychange"));
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(debugSpy).toHaveBeenCalled();
    cleanup();
    debugSpy.mockRestore();
  });
});

describe("Profile RESERVED_USERNAMES", () => {
  it("reserves OMS and Wrapped top-level routes so /:username never fetches them", () => {
    for (const route of ["oms", "rewards", "merchandise", "wrapped", "w"]) {
      expect(RESERVED_USERNAMES.has(route)).toBe(true);
    }
  });
});
