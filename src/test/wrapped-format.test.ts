import { describe, expect, it } from "vitest";
import {
  comparisonSentence,
  compactNumber,
  formatDateRange,
  formatLongDate,
  formatNumber,
  ordinal,
  shareText,
} from "@/lib/wrapped/format";
import { SHARE_THEMES, accentForArchetype, shareTheme } from "@/lib/wrapped/theme";

describe("wrapped formatting", () => {
  it("formats whole numbers with separators and guards bad values", () => {
    expect(formatNumber(12345)).toBe("12,345");
    expect(formatNumber(0)).toBe("0");
    expect(formatNumber(null)).toBe("0");
    expect(formatNumber(Number.NaN)).toBe("0");
  });

  it("compacts large numbers for card chips", () => {
    expect(compactNumber(999)).toBe("999");
    expect(compactNumber(1500)).toBe("1.5k");
    expect(compactNumber(12000)).toBe("12k");
    expect(compactNumber(2400000)).toBe("2.4m");
    expect(compactNumber(undefined)).toBe("0");
  });

  it("keeps dates in UTC so a year never shifts by timezone", () => {
    expect(formatLongDate("2026-01-01")).toBe("Jan 1, 2026");
    expect(formatDateRange("2026-03-01", "2026-03-08")).toBe("Mar 1 – Mar 8");
    expect(formatLongDate(null)).toBe("");
    expect(formatLongDate("not-a-date")).toBe("");
  });

  it("builds ordinal labels", () => {
    expect(ordinal(1)).toBe("1st");
    expect(ordinal(2)).toBe("2nd");
    expect(ordinal(3)).toBe("3rd");
    expect(ordinal(4)).toBe("4th");
    expect(ordinal(11)).toBe("11th");
    expect(ordinal(12)).toBe("12th");
    expect(ordinal(13)).toBe("13th");
    expect(ordinal(21)).toBe("21st");
  });

  it("writes a share line that includes the public link", () => {
    const text = shareText("Ada", 2026, 1200, "https://evergreeners.dev/w/ada-2026-abc");
    expect(text).toContain("Ada's 2026");
    expect(text).toContain("1,200 contributions");
    expect(text).toContain("https://evergreeners.dev/w/ada-2026-abc");
  });
});

describe("wrapped year comparison", () => {
  const base = { year: 2026 };

  it("treats a missing previous year as a fresh chapter", () => {
    expect(comparisonSentence({
      ...base,
      comparison: { direction: "new", previousTotal: null, deltaPercent: null },
    })).toBe("2026 was a fresh chapter.");
  });

  it("handles a first active year after a quiet one", () => {
    expect(comparisonSentence({
      ...base,
      headline: { totalContributions: 120 },
      comparison: { direction: "new", previousTotal: 0, deltaPercent: null },
    })).toBe("You went from a quiet 2025 to a year in motion.");
  });

  it("does not shame two quiet years in a row", () => {
    expect(comparisonSentence({
      ...base,
      headline: { totalContributions: 0 },
      comparison: { direction: "flat", previousTotal: 0, deltaPercent: null },
    })).toContain("Rest is part of the practice");
  });

  it("celebrates growth and respects a quieter year", () => {
    expect(comparisonSentence({
      ...base,
      comparison: { direction: "up", previousTotal: 100, deltaPercent: 42 },
    })).toContain("42% more than 2025");

    expect(comparisonSentence({
      ...base,
      comparison: { direction: "down", previousTotal: 100, deltaPercent: -18 },
    })).toContain("18% less than 2025");
  });

  it("describes a flat year honestly", () => {
    expect(comparisonSentence({
      ...base,
      comparison: { direction: "flat", previousTotal: 100, deltaPercent: 0 },
    })).toContain("held the line");
  });
});

describe("wrapped theming", () => {
  it("offers three share themes and falls back to Forest", () => {
    expect(SHARE_THEMES.map((theme) => theme.id)).toEqual(["forest", "midnight", "sunrise"]);
    expect(shareTheme("midnight").id).toBe("midnight");
    expect(shareTheme("unknown").id).toBe("forest");
  });

  it("maps archetypes to accents with a safe default", () => {
    expect(accentForArchetype("streak_keeper").primary).toBe("#fb923c");
    expect(accentForArchetype(undefined).primary).toBe("#22c55e");
    expect(accentForArchetype("not-real").primary).toBe("#22c55e");
  });
});
