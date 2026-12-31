import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { OmsV2AnnouncementModal } from "@/components/oms/OmsV2AnnouncementModal";

describe("OmsV2AnnouncementModal (season-invite gating)", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("navigates via onPickNiches when tapping Pick My Niches on the final card", async () => {
    const onPickNiches = vi.fn();
    render(
      <OmsV2AnnouncementModal
        userId="u-invited"
        eligible
        seasonId={1}
        seasonName="Season 1"
        onPickNiches={onPickNiches}
      />
    );

    // Advance through the 5 cards to reach Pick My Niches
    for (let i = 0; i < 4; i++) {
      fireEvent.click(screen.getByRole("button", { name: /Next Card/i }));
    }

    const pickBtn = await screen.findByRole("button", { name: /Pick My Niches/i });
    fireEvent.click(pickBtn);

    await waitFor(() => {
      expect(onPickNiches).toHaveBeenCalledTimes(1);
    });
  });

  it("does not auto-open when eligible is false (no season invite)", () => {
    render(
      <OmsV2AnnouncementModal
        userId="u-member"
        eligible={false}
        seasonId={1}
        seasonName="Season 1"
      />
    );
    expect(
      screen.queryByText(/Welcome to the new Open Minds Society\./i)
    ).not.toBeInTheDocument();
  });

  it("auto-opens once per user and seasonId when invited to a season", () => {
    const first = render(
      <OmsV2AnnouncementModal
        userId="u-invited"
        eligible
        seasonId={1}
        seasonName="Season 1"
      />
    );
    expect(
      screen.getByText(/Welcome to the new Open Minds Society\./i)
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Skip/i }));
    first.unmount();

    // Same season invite should stay dismissed
    const repeat = render(
      <OmsV2AnnouncementModal
        userId="u-invited"
        eligible
        seasonId={1}
        seasonName="Season 1"
      />
    );
    expect(
      screen.queryByText(/Welcome to the new Open Minds Society\./i)
    ).not.toBeInTheDocument();
    repeat.unmount();

    // A new season invite (seasonId=2) opens the flash cards again
    render(
      <OmsV2AnnouncementModal
        userId="u-invited"
        eligible
        seasonId={2}
        seasonName="Season 2"
      />
    );
    expect(
      screen.getByText(/Welcome to the new Open Minds Society\./i)
    ).toBeInTheDocument();
  });
});
