/**
 * Parse a timestamp from the API. The backend sends UTC datetimes without a zone
 * suffix ("2026-12-15T07:22:52"), which JavaScript would read as local time. Treat
 * zone-less datetimes as UTC; date-only strings and zoned values pass through unchanged.
 */
export function serverDate(value: string | number | Date): Date {
  if (typeof value === "string" && /T\d{2}:\d{2}/.test(value) && !/(Z|[+-]\d{2}:?\d{2})$/i.test(value)) {
    return new Date(value + "Z");
  }
  return new Date(value);
}
