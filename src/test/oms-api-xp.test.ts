import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { getSession } = vi.hoisted(() => ({ getSession: vi.fn() }));

vi.mock("@/lib/auth-client", () => ({
  authClient: { getSession },
}));

vi.mock("@/lib/api-config", () => ({
  getApiUrl: (path: string) => `http://test-api${path}`,
}));

import { omsApi } from "@/lib/omsApi";

describe("omsApi.getMyXp", () => {
  beforeEach(() => {
    getSession.mockReset();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("calls GET /api/oms/me/xp with the session token and returns the ledger", async () => {
    getSession.mockResolvedValue({ data: { session: { token: "session-token" } } });
    const payload = {
      balance: 240,
      entries: [
        {
          id: 1,
          userId: "user-1",
          seasonId: 1,
          amount: 40,
          reason: "battle_finish",
          battleId: 10,
          episodeId: null,
          redemptionId: null,
          idempotencyKey: "battle:10:finish:user-1",
          createdAt: "2026-01-02T12:00:00.000Z",
        },
      ],
    };
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => payload,
    });
    vi.stubGlobal("fetch", fetchMock);

    const result = await omsApi.getMyXp();

    expect(fetchMock).toHaveBeenCalledWith(
      "http://test-api/api/oms/me/xp",
      expect.objectContaining({
        credentials: "include",
        headers: expect.objectContaining({
          Authorization: "Bearer session-token",
        }),
      })
    );
    expect(result).toEqual(payload);
  });
});
