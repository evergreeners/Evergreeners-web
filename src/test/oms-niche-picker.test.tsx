import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { OmsNichePickerCard } from "@/components/oms/OmsNichePickerCard";
import { OMS_FOCUS_CATALOGUE, OMS_MAX_NICHE_PRIORITIES } from "@/lib/omsNiches";

const { mockSaveMyNiches } = vi.hoisted(() => ({
  mockSaveMyNiches: vi.fn(),
}));

vi.mock("@/lib/omsApi", () => ({
  omsApi: {
    saveMyNiches: (...args: unknown[]) => mockSaveMyNiches(...args),
  },
}));

vi.mock("sonner", () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

describe("OmsNichePickerCard", () => {
  beforeEach(() => {
    mockSaveMyNiches.mockReset();
    mockSaveMyNiches.mockImplementation(async (_seasonId: number, choices: unknown[]) => ({
      ok: true,
      choices,
    }));
  });

  it("renders checkboxes and supports Select All across all sub-niches", async () => {
    render(
      <OmsNichePickerCard
        seasonId={1}
        seasonName="Season 1"
        locked={false}
        initialChoices={[]}
        focusCatalogue={OMS_FOCUS_CATALOGUE}
      />
    );

    const checkboxes = screen.getAllByRole("checkbox");
    expect(checkboxes.length).toBe(OMS_MAX_NICHE_PRIORITIES);

    fireEvent.click(screen.getByRole("button", { name: "Select All" }));
    expect(screen.getByText(`${OMS_MAX_NICHE_PRIORITIES}/${OMS_MAX_NICHE_PRIORITIES} selected`)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: new RegExp(`Save Priorities \\(${OMS_MAX_NICHE_PRIORITIES}\\)`) }));

    await waitFor(() => {
      expect(mockSaveMyNiches).toHaveBeenCalledTimes(1);
    });
    const [, sentChoices] = mockSaveMyNiches.mock.calls[0];
    expect(sentChoices).toHaveLength(OMS_MAX_NICHE_PRIORITIES);
    expect(sentChoices[0].priority).toBe(1);
    expect(sentChoices[sentChoices.length - 1].priority).toBe(OMS_MAX_NICHE_PRIORITIES);
  });

  it("assigns priorities in tick order and compacts when unticking", () => {
    render(
      <OmsNichePickerCard
        seasonId={1}
        seasonName="Season 1"
        locked={false}
        initialChoices={[]}
        focusCatalogue={OMS_FOCUS_CATALOGUE}
      />
    );

    const backend = screen.getByRole("checkbox", { name: /Backend & Systems/i });
    const security = screen.getByRole("checkbox", { name: /Security/i });
    fireEvent.click(backend);
    fireEvent.click(security);

    expect(backend).toHaveAttribute("aria-checked", "true");
    expect(security).toHaveAttribute("aria-checked", "true");
    expect(backend.textContent).toContain("#1");
    expect(security.textContent).toContain("#2");

    fireEvent.click(backend);
    expect(backend).toHaveAttribute("aria-checked", "false");
    expect(security.textContent).toContain("#1");
  });

  it("keeps unsaved ticks across same-value rerenders and shows saved recurring summary after save", async () => {
    const initial = [
      { focusId: "tech_innovation", subNicheId: "backend_systems", priority: 1 },
    ];
    const { rerender } = render(
      <OmsNichePickerCard
        seasonId={1}
        seasonName="Season 1"
        locked={false}
        initialChoices={initial}
        focusCatalogue={OMS_FOCUS_CATALOGUE}
      />
    );

    expect(screen.getByText(/Saved Priorities \(1\)/i)).toBeInTheDocument();

    const security = screen.getByRole("checkbox", { name: /Security/i });
    fireEvent.click(security);
    expect(security).toHaveAttribute("aria-checked", "true");
    expect(screen.getByText("Unsaved changes")).toBeInTheDocument();

    // Re-render with a fresh array reference containing the exact same saved choices
    rerender(
      <OmsNichePickerCard
        seasonId={1}
        seasonName="Season 1"
        locked={false}
        initialChoices={[
          { focusId: "tech_innovation", subNicheId: "backend_systems", priority: 1 },
        ]}
        focusCatalogue={OMS_FOCUS_CATALOGUE}
      />
    );
    expect(security).toHaveAttribute("aria-checked", "true");

    fireEvent.click(screen.getByRole("button", { name: /Save Priorities \(2\)/i }));
    await waitFor(() => {
      expect(screen.getByText(/Saved Priorities \(2\)/i)).toBeInTheDocument();
    });
    expect(screen.queryByText("Unsaved changes")).not.toBeInTheDocument();
  });
});
