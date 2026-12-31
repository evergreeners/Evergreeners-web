import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { OmsLogo } from "@/components/oms/OmsLogo";
import { EvergreenersLoader } from "@/components/oms/EvergreenersLoader";
import { OmsEntryOverlay } from "@/components/oms/OmsEntryOverlay";

describe("OMS adaptive logo, loader, and entry overlay", () => {
  beforeEach(() => {
    window.sessionStorage.clear();
  });

  it("renders OmsLogo with adaptive mask and full name underneath", () => {
    render(<OmsLogo showFullName />);
    const mark = screen.getByRole("img", { name: "OMS" });
    expect(mark).toBeInTheDocument();
    expect(mark.style.backgroundColor).toMatch(/currentcolor/i);
    expect(mark.style.maskImage).toMatch(/oms-logo-mask\.png|data:image\/png/i);
    expect(screen.getByText("Open Minds Society")).toBeInTheDocument();
  });

  it("renders EvergreenersLoader with OMS logo, full name, and custom label", () => {
    render(<EvergreenersLoader label="Loading OMS season" />);
    expect(screen.getByRole("status", { name: "Loading OMS season" })).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "OMS" })).toBeInTheDocument();
    expect(screen.getByText("Open Minds Society")).toBeInTheDocument();
    expect(screen.getByText("Loading OMS season")).toBeInTheDocument();
  });

  it("shows OmsEntryOverlay once per session and suppresses repeats", () => {
    const first = render(<OmsEntryOverlay />);
    expect(screen.getByRole("status", { name: "Open Minds Society" })).toBeInTheDocument();
    expect(screen.getByText("Open Minds Society")).toBeInTheDocument();
    expect(window.sessionStorage.getItem("oms_entry_overlay_seen_v1")).toBe("1");
    first.unmount();

    render(<OmsEntryOverlay />);
    expect(screen.queryByRole("status", { name: "Open Minds Society" })).not.toBeInTheDocument();
  });
});
