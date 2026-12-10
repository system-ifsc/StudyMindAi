// Launch at midnight in Brasília, independent of the visitor's time zone.
export const PLATFORM_UPDATE_AT = "2027-02-01T00:00:00-03:00";

export function platformUpdateCountdown(now: number) {
  const remaining = Math.max(0, Math.ceil((Date.parse(PLATFORM_UPDATE_AT) - now) / 1000));
  return {
    days: Math.floor(remaining / 86400),
    hours: Math.floor((remaining % 86400) / 3600),
    minutes: Math.floor((remaining % 3600) / 60),
    seconds: remaining % 60,
    reached: remaining === 0,
  };
}
