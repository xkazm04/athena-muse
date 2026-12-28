// Stamps the daemon writes, read the way a person says them. A stamp with no zone is UTC.

const HAS_ZONE = /(?:Z|[+-]\d{2}(?::?\d{2})?)$/i;

/** Parse a stored stamp as UTC when it carries no zone, and as written when it does; `null` if unreadable. */
export function parseStamp(raw: string | null | undefined): Date | null {
  if (!raw) return null;
  const text = raw.trim();
  if (text === "") return null;
  const iso = text.replace(" ", "T");
  const dated = /^\d{4}-\d{2}-\d{2}$/.test(iso) ? `${iso}T00:00:00` : iso;
  const withZone = HAS_ZONE.test(dated.slice(10)) ? dated : `${dated}Z`;
  const at = new Date(withZone);
  return Number.isNaN(at.getTime()) ? null : at;
}
