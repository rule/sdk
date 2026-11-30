/**
 * URL query-string serializer used by every namespace client.
 *
 * Accepts a flat record of scalar values or arrays of scalars. Array values
 * emit one entry per element (e.g. `{ ids: [1, 2] }` → `?ids=1&ids=2`), and
 * `undefined` / `null` entries are dropped so callers can pass partial
 * parameter bags without filtering first.
 */

/** Scalar query-param value. */
export type QueryParamValue = string | number | boolean | null | undefined;

/** Query-param bag accepted by {@link buildQueryString}. */
export type QueryParamValues = Record<string, QueryParamValue | QueryParamValue[]>;

export function buildQueryString(params: QueryParamValues): string {
  const pairs: string[] = [];

  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null) continue;

    if (Array.isArray(v)) {
      for (const item of v) {
        if (item !== undefined && item !== null) {
          pairs.push(`${encodeURIComponent(k)}=${encodeURIComponent(String(item))}`);
        }
      }
    } else {
      pairs.push(`${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`);
    }
  }

  return pairs.length === 0 ? '' : `?${pairs.join('&')}`;
}

/**
 * Extract the page number from a v2 `meta.next` URL
 * (e.g. `https://app.rule.io/api/v2/customizations?page=2&limit=100`).
 *
 * Returns `null` when the URL is absent, malformed, or carries no positive
 * integer `page` parameter — callers treat that as "no more pages".
 */
export function parseNextPage(nextUrl: string | null | undefined): number | null {
  if (!nextUrl) return null;

  try {
    const pageStr = new URL(nextUrl).searchParams.get('page');

    if (!pageStr) return null;
    const page = Number.parseInt(pageStr, 10);

    return Number.isFinite(page) && page > 0 ? page : null;
  } catch {
    return null;
  }
}
