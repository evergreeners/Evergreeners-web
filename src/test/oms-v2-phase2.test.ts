import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { getSession } = vi.hoisted(() => ({ getSession: vi.fn() }));

vi.mock("@/lib/auth-client", () => ({
  authClient: { getSession },
}));

vi.mock("@/lib/api-config", () => ({
  getApiUrl: (path: string) => `http://test-api${path}`,
}));

import { omsApi, resetOmsAuthTokenCache, setOmsAuthToken } from "@/lib/omsApi";
import { getFocusLabel, getMatchTierLabel, getSubNicheLabel } from "@/lib/omsNiches";

describe("omsNiches helpers", () => {
  it("resolves human-readable Focus, Sub-Niche, and match tier labels", () => {
    expect(getFocusLabel("tech_innovation")).toBe("Tech & Innovation");
    expect(getSubNicheLabel("backend_systems")).toBe("Backend & Systems");
    expect(getMatchTierLabel("sub_niche")).toBe("Exact Sub-Niche");
    expect(getMatchTierLabel("focus")).toBe("Shared Focus");
    expect(getMatchTierLabel("manual_override")).toBe("Admin Override");
  });
});

describe("omsApi v2 niche & draw preview methods", () => {
  beforeEach(() => {
    resetOmsAuthTokenCache();
    setOmsAuthToken("admin-token");
    getSession.mockReset();
  });

  afterEach(() => {
    resetOmsAuthTokenCache();
    vi.unstubAllGlobals();
  });

  it("saves ranked #1-#3 niches via PUT /api/oms/seasons/:id/my-niches", async () => {
    const choices = [
      { focusId: "tech_innovation", subNicheId: "backend_systems", priority: 1 as const },
      { focusId: "business_entrepreneurship", subNicheId: "startups_strategy", priority: 2 as const },
    ];
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ ok: true, choices }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const res = await omsApi.saveMyNiches(4, choices);

    expect(fetchMock).toHaveBeenCalledWith(
      "http://test-api/api/oms/seasons/4/my-niches",
      expect.objectContaining({
        method: "PUT",
        body: JSON.stringify({ choices }),
      })
    );
    expect(res.ok).toBe(true);
    expect(res.choices).toEqual(choices);
  });

  it("calls draw preview and season lock with allowManualOverrides option", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          ok: true,
          stats: { totalBattles: 12, subNicheMatches: 12, focusMatches: 0, manualOverrides: 0 },
          warnings: [],
          memberSummaries: [],
          battles: [],
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ ok: true, pairingsCreated: 12 }),
      });
    vi.stubGlobal("fetch", fetchMock);

    await omsApi.previewV2Draw(4, { allowManualOverrides: false });
    await omsApi.lockSeason(4, { allowManualOverrides: true });

    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      "http://test-api/api/oms/seasons/4/draw-preview",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ allowManualOverrides: false }),
      })
    );
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      "http://test-api/api/oms/seasons/4/lock",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ allowManualOverrides: true }),
      })
    );
  });
});
