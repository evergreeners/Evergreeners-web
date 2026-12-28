import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { getSession } = vi.hoisted(() => ({ getSession: vi.fn() }));

vi.mock("@/lib/auth-client", () => ({
  authClient: { getSession },
}));

vi.mock("@/lib/api-config", () => ({
  getApiUrl: (path: string) => `http://test-api${path}`,
}));

import { omsApi } from "@/lib/omsApi";
import { getMemberInviteStatusMap } from "@/lib/omsInviteStatus";

describe("getMemberInviteStatusMap", () => {
  it("marks active pending and accepted invites as already invited and ignores expired/revoked invites", () => {
    const now = new Date("2026-12-28T12:00:00.000Z");
    const statusMap = getMemberInviteStatusMap(
      [
        { userId: "u-pending", status: "pending", expiresAt: "2027-01-10T00:00:00.000Z" },
        { userId: "u-expired", status: "pending", expiresAt: "2026-12-20T00:00:00.000Z" },
        { userId: "u-revoked", status: "revoked", expiresAt: "2027-01-10T00:00:00.000Z" },
        { userId: "u-accepted", status: "pending", expiresAt: "2027-01-10T00:00:00.000Z" },
        { userId: "u-accepted", status: "accepted", expiresAt: "2026-12-01T00:00:00.000Z" },
      ],
      now
    );

    expect(statusMap.get("u-pending")).toBe("pending");
    expect(statusMap.get("u-accepted")).toBe("accepted");
    expect(statusMap.get("u-expired")).toBeUndefined();
    expect(statusMap.get("u-revoked")).toBeUndefined();
  });
});

describe("omsApi.createBulkInvites", () => {
  beforeEach(() => {
    getSession.mockReset();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("posts selected userIds to /api/oms/invites/bulk with the session token", async () => {
    getSession.mockResolvedValue({ data: { session: { token: "admin-token" } } });
    const responsePayload = {
      ok: true,
      sent: [
        {
          userId: "u1",
          userName: "Alice",
          email: "alice@evergreeners.dev",
          inviteId: 10,
          emailSent: true,
        },
      ],
      skipped: [{ userId: "u2", userName: "Bob", reason: "already_invited" as const }],
    };
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 201,
      json: async () => responsePayload,
    });
    vi.stubGlobal("fetch", fetchMock);

    const res = await omsApi.createBulkInvites({ userIds: ["u1", "u2"], seasonId: 3 });

    expect(fetchMock).toHaveBeenCalledWith(
      "http://test-api/api/oms/invites/bulk",
      expect.objectContaining({
        method: "POST",
        credentials: "include",
        headers: expect.objectContaining({
          Authorization: "Bearer admin-token",
          "Content-Type": "application/json",
        }),
        body: JSON.stringify({ userIds: ["u1", "u2"], seasonId: 3 }),
      })
    );
    expect(res).toEqual(responsePayload);
  });
});
