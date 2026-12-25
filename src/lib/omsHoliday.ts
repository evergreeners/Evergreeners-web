const HOLIDAY_MODE_KEY = "oms_holiday_mode_v1";

/**
 * Controls seasonal Christmas/winter visuals on /oms and /oms/rewards.
 * Defaults to true and can be toggled from the Admin Dashboard without code edits.
 */
export function getOmsHolidayEnabled(): boolean {
  if (typeof window === "undefined") return true;
  const raw = window.localStorage.getItem(HOLIDAY_MODE_KEY);
  return raw === null ? true : raw === "true";
}

export function setOmsHolidayEnabled(enabled: boolean): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(HOLIDAY_MODE_KEY, String(enabled));
}
