const HOLIDAY_MODE_KEY = "oms_holiday_mode_v1";

/**
 * Controls seasonal Christmas/winter visuals on /oms and /oms/rewards.
 * Defaults to false and can be toggled from the Admin Dashboard without code edits.
 */
export function getOmsHolidayEnabled(): boolean {
  if (typeof window === "undefined") return false;
  const raw = window.localStorage.getItem(HOLIDAY_MODE_KEY);
  return raw === "true";
}

export function setOmsHolidayEnabled(enabled: boolean): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(HOLIDAY_MODE_KEY, String(enabled));
}
