import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { getSession, mockGetApiUrl } = vi.hoisted(() => ({
  getSession: vi.fn(),
  mockGetApiUrl: vi.fn((path: string) => `http://test-api${path}`),
}));

vi.mock("@/lib/auth-client", () => ({
  authClient: { getSession },
}));

vi.mock("@/lib/api-config", () => ({
  getApiUrl: (path: string) => mockGetApiUrl(path),
}));

import { omsApi, resetOmsAuthTokenCache, setOmsAuthToken } from "@/lib/omsApi";
import {
  clearCachedOmsIdentity,
  getCachedOmsSeasonSnapshot,
  setCachedOmsSeasonSnapshot,
} from "@/lib/omsSessionCache";

describe("omsApi auth caching & GET deduplication", () => {
  beforeEach(() => {
    resetOmsAuthTokenCache();
    getSession.mockReset();
    mockGetApiUrl.mockImplementation((path: string) => `http://test-api${path}`);
    window.sessionStorage.clear();
  });

  afterEach(() => {
    resetOmsAuthTokenCache();
    vi.unstubAllGlobals();
  });

  it("coalesces concurrent authClient.getSession() lookups and caches the token", async () => {
    getSession.mockResolvedValue({ data: { session: { token: "cached-token" } } });
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ admins: [], invites: [], balance: 0, entries: [] }),
    });
    vi.stubGlobal("fetch", fetchMock);

    await Promise.all([omsApi.getAdmins(), omsApi.getInvites()]);
    await omsApi.getMyXp();

    expect(getSession).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("uses synced session token without calling authClient.getSession()", async () => {
    setOmsAuthToken("synced-token");
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ admins: [] }),
    });
    vi.stubGlobal("fetch", fetchMock);

    await omsApi.getAdmins();

    expect(getSession).not.toHaveBeenCalled();
    expect(fetchMock).toHaveBeenCalledWith(
      "http://test-api/api/oms/admins",
      expect.objectContaining({
        headers: expect.objectContaining({
          Authorization: "Bearer synced-token",
        }),
      })
    );
  });

  it("skips auth lookup for public getHolidayMode()", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ holidayEnabled: false }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const res = await omsApi.getHolidayMode();

    expect(res).toEqual({ holidayEnabled: false });
    expect(getSession).not.toHaveBeenCalled();
  });

  it("deduplicates concurrent identical GET requests into a single fetch", async () => {
    setOmsAuthToken("synced-token");
    let resolveFetch!: (value: unknown) => void;
    const fetchMock = vi.fn().mockReturnValue(
      new Promise((resolve) => {
        resolveFetch = resolve;
      })
    );
    vi.stubGlobal("fetch", fetchMock);

    const p1 = omsApi.getAdmins();
    const p2 = omsApi.getAdmins();

    resolveFetch({
      ok: true,
      status: 200,
      json: async () => ({ admins: [{ userId: "a1" }] }),
    });

    const [r1, r2] = await Promise.all([p1, p2]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(r1).toEqual(r2);
  });

  it("skips getSession() on same-origin relative /api reads when preferCookieIfUnsynced is true", async () => {
    mockGetApiUrl.mockImplementation((path: string) => path);
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ seasons: [] }),
    });
    vi.stubGlobal("fetch", fetchMock);

    await omsApi.getSeason();

    expect(getSession).not.toHaveBeenCalled();
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/oms/season",
      expect.objectContaining({ credentials: "include" })
    );
  });

  it("caches season snapshots in sessionStorage and clears them on logout", () => {
    setCachedOmsSeasonSnapshot(1, { activeSeason: { id: 1, name: "Season 1" } });
    expect(getCachedOmsSeasonSnapshot<{ activeSeason: { id: number } }>(1)).toEqual({
      activeSeason: { id: 1, name: "Season 1" },
    });

    clearCachedOmsIdentity();
    expect(getCachedOmsSeasonSnapshot(1)).toBeNull();
  });
});
