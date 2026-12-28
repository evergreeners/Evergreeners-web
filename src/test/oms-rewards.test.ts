import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { getSession } = vi.hoisted(() => ({ getSession: vi.fn() }));

vi.mock("@/lib/auth-client", () => ({
  authClient: { getSession },
}));

vi.mock("@/lib/api-config", () => ({
  getApiUrl: (path: string) => `http://test-api${path}`,
}));

import { omsApi } from "@/lib/omsApi";

describe("omsApi rewards & redemptions", () => {
  beforeEach(() => {
    getSession.mockReset();
    getSession.mockResolvedValue({ data: { session: { token: "admin-token" } } });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("creates a reward item via POST /api/oms/rewards", async () => {
    const item = {
      id: "oms-stand-1",
      name: "Desk Stand",
      description: "Foldable aluminum stand",
      category: "mid" as const,
      categoryLabel: "Mid-Level Reward",
      pointsCost: 500,
      availability: "available" as const,
      image: "/images/oms-rewards/oms-laptop-stand.webp",
      featured: false,
      spec: "Aluminum",
      sortOrder: 0,
    };
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 201,
      json: async () => ({ item }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const res = await omsApi.createReward({
      name: item.name,
      description: item.description,
      category: item.category,
      pointsCost: item.pointsCost,
      image: item.image,
      spec: item.spec,
    });

    expect(fetchMock).toHaveBeenCalledWith(
      "http://test-api/api/oms/rewards",
      expect.objectContaining({
        method: "POST",
        credentials: "include",
        headers: expect.objectContaining({
          Authorization: "Bearer admin-token",
          "Content-Type": "application/json",
        }),
      })
    );
    expect(res.item).toEqual(item);
  });

  it("updates a reward item via PATCH /api/oms/rewards/:id", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ item: { id: "oms-hoodie", pointsCost: 1000, availability: "limited" } }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const res = await omsApi.updateReward("oms-hoodie", {
      pointsCost: 1000,
      availability: "limited",
    });

    expect(fetchMock).toHaveBeenCalledWith(
      "http://test-api/api/oms/rewards/oms-hoodie",
      expect.objectContaining({
        method: "PATCH",
        body: JSON.stringify({ pointsCost: 1000, availability: "limited" }),
      })
    );
    expect(res.item.pointsCost).toBe(1000);
  });

  it("deletes a reward item via DELETE /api/oms/rewards/:id", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ ok: true, id: "oms-stand-1" }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const res = await omsApi.deleteReward("oms-stand-1");

    expect(fetchMock).toHaveBeenCalledWith(
      "http://test-api/api/oms/rewards/oms-stand-1",
      expect.objectContaining({ method: "DELETE" })
    );
    expect(res).toEqual({ ok: true, id: "oms-stand-1" });
  });

  it("requests a redemption with optional note and reviews via admin endpoint", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 201,
        json: async () => ({ redemption: { id: 7, status: "pending", xpCost: 1500 } }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ redemption: { id: 7, status: "approved", xpCost: 1500 } }),
      });
    vi.stubGlobal("fetch", fetchMock);

    const requested = await omsApi.redeemReward("oms-hoodie", "Size L");
    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      "http://test-api/api/oms/rewards/redeem",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ rewardId: "oms-hoodie", note: "Size L" }),
      })
    );
    expect(requested.redemption.status).toBe("pending");

    await omsApi.reviewRedemption(7, "approve");
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      "http://test-api/api/oms/redemptions/7",
      expect.objectContaining({
        method: "PATCH",
        body: JSON.stringify({ action: "approve" }),
      })
    );
  });
});
