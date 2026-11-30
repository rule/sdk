# SDK Architecture: Paginated List Endpoints

## Status

Accepted.

## Context

The SDK contains a `client` package (`packages/client`, npm name `@rule/client`) that wraps the public API. Some public API endpoints return list-like resources and support pagination. Some of these endpoints also support additional query behavior such as filters, sorting, search, includes, or field selection.

The SDK needs to expose these endpoints in a way that is:

- faithful to the public API;
- easy to use for common cases;
- flexible enough for UI pagination, scripts, exports, sync jobs, and tests;
- consistent across SDK resources;
- safe for large datasets.

This document defines the canonical SDK design for paginated list endpoints.

---

## Core Decision

Every paginated list endpoint should expose a low-level one-page method as the primitive, and optional higher-level helpers built on top of it.

Canonical method family:

```ts
listX()          // fetch exactly one API page
iterateX()       // auto-paginate and yield individual items
iterateXPages()  // auto-paginate and yield whole pages
listAllX()       // auto-paginate and collect all items into one array
```

The primitive method must mirror the public API pagination model. If the public API uses `page` and `per_page`, the SDK should expose `page` and `pageSize`, not cursor-based params.

The helper methods must be implemented on top of the primitive method.

---

## Scenarios Covered

### 1. User wants one specific page

Use the primitive `listX()` method.

This is the correct API for UI tables, manual pagination, "Load more" flows, infinite scroll, debugging, and retrying a specific page.

Example:

```ts
const page = await client.subscribers.listCustomFieldData(subscriberId, {
  pagination: {
    page: 2,
    pageSize: 100,
  },
  filters: {
    groupNames: ['Booking'],
  },
});
```

Meaning:

> Fetch exactly one API page.

This method performs one HTTP request.

---

### 2. User wants to process all matching records one by one

Use the item iterator `iterateX()`.

Example:

```ts
for await (const record of client.subscribers.iterateCustomFieldData(subscriberId, {
  pagination: {
    pageSize: 100,
  },
  filters: {
    groupNames: ['Booking'],
  },
})) {
  console.log(record);
}
```

Meaning:

> Automatically request pages internally and yield individual records one by one.

This is auto-pagination. It is similar in spirit to Stripe-style auto-pagination.

The SDK should:

1. request page 1 using the configured `pageSize`;
2. yield the records from that page one by one;
3. request page 2 when page 1 is exhausted;
4. continue until there are no more records.

`pagination.pageSize` means the internal batch size per API request.

It does **not** mean "only iterate over this many records total."

If `pagination.page` is provided, the iterator starts from that page and continues with following pages.

Example:

```ts
for await (const record of client.subscribers.iterateCustomFieldData(subscriberId, {
  pagination: {
    page: 3,
    pageSize: 100,
  },
})) {
  // starts from page 3, then continues with page 4, page 5, etc.
}
```

---

### 3. User wants automatic pagination, but page-by-page

Use the page iterator `iterateXPages()`.

Example:

```ts
for await (const page of client.subscribers.iterateCustomFieldDataPages(subscriberId, {
  pagination: {
    pageSize: 100,
  },
  filters: {
    groupNames: ['Booking'],
  },
})) {
  console.log(page.data);
  console.log(page.meta);
}
```

Meaning:

> Automatically request pages internally and yield each full page response.

This is useful for batching, logging page metadata, rate-aware processing, and writing page-sized chunks to storage.

---

### 4. User wants everything as a single array

Use the eager helper `listAllX()`.

Example:

```ts
const records = await client.subscribers.listAllCustomFieldData(subscriberId, {
  pagination: {
    pageSize: 100,
  },
  filters: {
    groupNames: ['Booking'],
  },
  maxItems: 1000,
});
```

Meaning:

> Automatically request pages internally and collect matching records into one array.

This method is convenient for tests, small datasets, quick scripts, and simple integrations.

It should be documented as memory-using. Prefer `iterateX()` for large datasets.

The `maxItems` option is recommended to prevent accidental unbounded memory usage.

---

## Public Params Shape

Use nested params as the canonical SDK shape.

Preferred:

```ts
await client.resource.listSomething({
  pagination: {
    page: 1,
    pageSize: 100,
  },
  filters: {
    status: 'active',
  },
  sort: {
    field: 'createdAt',
    direction: 'desc',
  },
});
```

Avoid flat params for complex list endpoints:

```ts
await client.resource.listSomething({
  page: 1,
  pageSize: 100,
  status: 'active',
  sortBy: 'createdAt',
  sortDirection: 'desc',
});
```

Nested params are more verbose, but they are easier to understand and easier to standardize across the SDK.

They also avoid naming collisions as endpoints grow to support pagination, filters, search, sorting, includes, expansions, and field selection.

---

## Canonical Param Groups

Use these top-level groups where applicable:

```ts
{
  pagination?: {},
  filters?: {},
  sort?: {},
  search?: {},
  include?: [],
  fields?: [],
}
```

Not every endpoint needs every group. Only expose the groups supported by the endpoint.

Current state: only `pagination` and `filters` are used by implemented endpoints. No endpoint exposes `sort`, `search`, `include`, or top-level `fields` yet. Two existing endpoints put search-like / field-selection options under `filters` instead:

- `automations.listAutomations()` — full-text name search is `filters.query` (`ListAutomationsParams` in `packages/client/src/resources/automations/automations.types.ts`).
- `subscribers.listCustomFieldDataByGroup()` — field narrowing is `filters.fields` (maps to `fields[]`; `CustomFieldDataByGroupFilters` in `packages/client/src/resources/subscribers/subscribers.types.ts`).

### Pagination

For page-based API endpoints (defined in `packages/client/src/shared.types.ts` and used by every page-based namespace except `customField`, which takes flat `{ page, limit }`). Note the JSDoc's "maps to `per_page`" is only true for v3 endpoints — v2 endpoints (`tags.listTags`, `subscribers.listSubscribersByTagIds`) send `pageSize` as `limit`; see the wire column in [Current Implementations](#current-implementations):

```ts
export interface PagePaginationParams {
  /**
   * Page number to fetch.
   *
   * For iterator helpers, this is the page to start from.
   */
  page?: number;

  /**
   * Number of records per page.
   *
   * Maps to the API's `per_page` query parameter.
   */
  pageSize?: number;
}
```

### Filters

Filters should be endpoint-specific. Name the type `XFilters` and the enclosing method argument `XParams` (see `interface-naming-convention.md`).

Example:

```ts
export interface CustomFieldDataFilters {
  /**
   * Filter records by custom field group IDs.
   *
   * Maps to `groups_id[]`.
   */
  groupIds?: number[];

  /**
   * Filter records by custom field group names.
   *
   * Maps to `groups_name[]`.
   */
  groupNames?: string[];
}
```

### Endpoint Params

Example:

```ts
export interface ListCustomFieldDataParams {
  pagination?: PagePaginationParams;
  filters?: CustomFieldDataFilters;
}
```

---

## Result Shape

The SDK result should be normalized, but it should not invent metadata that the API does not provide.

For the custom field data endpoint (`packages/client/src/resources/subscribers/subscribers.types.ts`):

```ts
/** Result from custom field data list endpoints. */
export interface CustomFieldDataListResult {
  data: CustomFieldData[];
  meta?: { page: number; pageSize: number };
}
```

The result does not carry the wire `success` flag. Each item is the public `CustomFieldData` entity (camelCase); the wire item type is the internal `CustomFieldDataRecordWire`, and the wire envelope is `CustomFieldDataListResponseWire`.

Note: most other paginated endpoints currently return a bare array (`Promise<T[]>`) from `listX()` because their API responses carry no useful page metadata — see [Current Implementations](#current-implementations).

Use `pageSize` in SDK-facing models, even if the public API wire response uses `per_page`.

Recommended mapping:

```ts
meta: wire.meta
  ? {
      page: wire.meta.page,
      pageSize: wire.meta.per_page,
    }
  : undefined
```

The SDK should return `data: []` when the API omits data, instead of returning `undefined`.

---

## Canonical Example: Custom Field Data

Implemented on `SubscribersClient` in `packages/client/src/resources/subscribers/subscribers.client.ts` (snippets below match the code, with `@example` blocks omitted).

### Primitive Method

```ts
/**
 * Get one page of custom field data records for a subscriber.
 *
 * @param subscriberId - The subscriber's numeric ID.
 * @param params - Optional pagination and group filters.
 */
async listCustomFieldData(
  subscriberId: number,
  params?: ListCustomFieldDataParams
): Promise<CustomFieldDataListResult> {
  const qs = params
    ? buildQueryString({
        page: params.pagination?.page,
        per_page: params.pagination?.pageSize,
        'groups_id[]': params.filters?.groupIds,
        'groups_name[]': params.filters?.groupNames,
      })
    : '';

  const wire = await this.transport.get<CustomFieldDataListResponseWire>(
    `/custom-field-data/${subscriberId}${qs}`
  );

  return {
    data: wire.data?.map(mapCustomFieldDataRecord) ?? [],
    meta: wire.meta ? { page: wire.meta.page, pageSize: wire.meta.per_page } : undefined,
  };
}
```

Important: the JSDoc must not say "Get all custom field data records" for this method. It fetches exactly one page.

Correct:

```ts
/**
 * Get one page of custom field data records for a subscriber.
 */
```

Incorrect:

```ts
/**
 * Get all custom field data records for a subscriber.
 */
```

---

## Page Iterator

```ts
/**
 * Iterate through pages of custom field data records for a subscriber.
 *
 * Automatically requests additional pages as needed and yields each full page
 * response. `pagination.page` controls the starting page.
 * `pagination.pageSize` controls the number of records fetched per request.
 *
 * @param subscriberId - The subscriber's numeric ID.
 * @param params - Optional pagination and filtering options.
 */
async *iterateCustomFieldDataPages(
  subscriberId: number,
  params: ListCustomFieldDataParams = {}
): AsyncIterable<CustomFieldDataListResult> {
  const pageSize = params.pagination?.pageSize ?? 100;
  let page = params.pagination?.page ?? 1;
  let hasMore = true;

  while (hasMore) {
    const result = await this.listCustomFieldData(subscriberId, {
      ...params,
      pagination: { ...params.pagination, page, pageSize },
    });

    yield result;

    hasMore = result.data.length >= pageSize;
    page += 1;
  }
}
```

The iterator always resolves a concrete `pageSize` (falling back to a per-endpoint default) and sends it explicitly, so the stop check compares against a known value. If the endpoint documents a maximum page size, cap `pageSize` at it (as `customField.iterateGroupsPages()` does with 100): an API that silently clamps a larger request returns "short" pages, and the length check below would stop after the first page. The other namespaces do not cap today.

The stop condition is based on `result.data.length < pageSize` (an empty page also stops) when the API does not return `total`, `totalPages`, `hasMore`, or `nextPage`.

If the API exposes stronger pagination metadata, prefer that metadata over inference. `iterateSubscribersByTagIdsPages()` already does this: it follows the `nextPage` derived from the v2 response's `meta.next` URL and stops when it is `null`.

---

## Item Iterator

```ts
/**
 * Iterate through all custom field data records for a subscriber.
 *
 * Automatically requests additional pages as needed and yields individual
 * records one by one. `pagination.page` controls the starting page.
 * `pagination.pageSize` controls the number of records fetched per request.
 *
 * @param subscriberId - The subscriber's numeric ID.
 * @param params - Optional pagination and filtering options.
 */
async *iterateCustomFieldData(
  subscriberId: number,
  params: ListCustomFieldDataParams = {}
): AsyncIterable<CustomFieldData> {
  for await (const page of this.iterateCustomFieldDataPages(subscriberId, params)) {
    yield* page.data;
  }
}
```

This method is the recommended API for scripts, sync jobs, exports, and large datasets where users want to process records lazily.

---

## Eager List-All Helper

```ts
/** Params for `listAllCustomFieldData`. */
export interface ListAllCustomFieldDataParams extends ListCustomFieldDataParams {
  /** Maximum number of records to collect before stopping. Prevents unbounded memory usage. */
  maxItems?: number;
}
```

```ts
/**
 * Get all custom field data records for a subscriber as a single array.
 *
 * Prefer `iterateCustomFieldData()` for large datasets.
 *
 * @param subscriberId - The subscriber's numeric ID.
 * @param params - Optional pagination, filtering options, and max item limit.
 */
async listAllCustomFieldData(
  subscriberId: number,
  params: ListAllCustomFieldDataParams = {}
): Promise<CustomFieldData[]> {
  const maxItems = params.maxItems ?? Infinity;
  const records: CustomFieldData[] = [];

  for await (const record of this.iterateCustomFieldData(subscriberId, params)) {
    records.push(record);

    if (records.length >= maxItems) {
      break;
    }
  }

  return records;
}
```

`maxItems` is an SDK helper control, not a public API query parameter.

Keep it outside `pagination` unless the SDK later introduces a broader `options` group for SDK-only behavior.

Current state: `maxItems` is only implemented on the subscribers namespace (`listAllCustomFieldData`, `listAllCustomFieldDataByGroup`, `listAllSubscribersByTagIds`). The `listAllX()` helpers in tags, templates, campaigns, automations, recipients and customField take the plain `ListXParams` type and have no `maxItems` cap.

---

## Naming Rules

Use consistent names across resources.

### Primitive One-Page Method

Use:

```ts
listX()
```

Example:

```ts
listCustomFieldData()
```

Avoid:

```ts
getCustomFieldDataPage()
fetchPaginatedCustomFieldData()
getAllCustomFieldData()
```

The `listX()` name should mean "fetch one list page".

### Item Iterator

Use:

```ts
iterateX()
```

Example:

```ts
iterateCustomFieldData()
```

This method auto-paginates and yields individual records.

### Page Iterator

Use:

```ts
iterateXPages()
```

Example:

```ts
iterateCustomFieldDataPages()
```

This method auto-paginates and yields full page responses.

### Eager List-All Helper

Use:

```ts
listAllX()
```

Example:

```ts
listAllCustomFieldData()
```

This method auto-paginates and collects records into a single array.

---

## Documentation Rules

Every paginated endpoint must document the difference between the primitive method and the helpers.

### Primitive Method Documentation

Must say:

```ts
/**
 * Get one page of ...
 */
```

Must not say:

```ts
/**
 * Get all ...
 */
```

"Fetch one page of ..." is equivalent and is the wording most namespaces use (tags, templates, campaigns, automations, recipients, customField); the subscribers namespace uses "Get one page of ...".

### Iterator Method Documentation

Must say that it automatically requests additional pages.

Recommended wording:

```ts
/**
 * Iterate through all matching records.
 *
 * Automatically requests additional pages as needed.
 * `pagination.page` controls the starting page.
 * `pagination.pageSize` controls the number of records fetched per request.
 */
```

### List-All Method Documentation

Must warn that it collects records into memory.

Recommended wording:

```ts
/**
 * Get all matching records as a single array.
 *
 * Prefer iterateX() for large datasets.
 */
```

---

## Offset/Page-Based Pagination Caveat

Page-based pagination is easy to use, but it is not a perfect streaming mechanism.

If the underlying dataset changes while the SDK is paginating, records can be skipped or duplicated. This depends on the API sorting behavior and whether records are inserted, removed, or updated during iteration.

The SDK should not promise exactly-once traversal unless the API itself provides a stable mechanism for that.

For auto-pagination helpers, document that they iterate over matching records page-by-page according to the API's current pagination behavior.

---

## Implementation Rule

All helpers must call the primitive `listX()` method internally.

Do not duplicate transport calls across helper methods.

Correct:

```ts
async *iterateX(params) {
  const page = await this.listX(params);
}
```

Incorrect:

```ts
async *iterateX(params) {
  const wire = await this.transport.get(...);
}
```

This keeps mapping, error handling, query serialization, and future behavior centralized in one place.

There is no shared pagination utility in `packages/client/src/core`; each namespace implements its own three helpers following the snippets above. Query strings are built with `buildQueryString()` from `packages/client/src/core/query-string.ts` (except `tags.listTags()`, which builds a `URLSearchParams` directly).

---

## Current Implementations

All page-based families below follow the four-method pattern and implement the helpers on top of the primitive. Unit tests live next to each client as `packages/client/src/resources/<namespace>/<namespace>.client.test.ts`.

| Namespace | Method family (`listX` / `iterateX` / `iterateXPages` / `listAllX`) | Params type | `listX()` returns | Default `pageSize` in iterators | Wire pagination params |
|-----------|-----------------------------------|-------------|-------------------|------------------------|------------------------|
| `subscribers` | `listCustomFieldData(subscriberId, …)` family | `ListCustomFieldDataParams` (`pagination`, `filters.groupIds`, `filters.groupNames`) | `CustomFieldDataListResult` (`{ data, meta? }`) | 100 | `page`, `per_page` |
| `subscribers` | `listCustomFieldDataByGroup(subscriberId, group, …)` family | `ListCustomFieldDataByGroupParams` (`pagination`, `filters.fields`) | `CustomFieldDataListResult` | 100 | `page`, `per_page` |
| `subscribers` | `listSubscribersByTagIds(…)` family | `ListSubscribersByTagIdsParams` (`tagIds` required, `pagination`) | `ListSubscribersByTagIdsResult` (`{ subscribers, matched, scanned, nextPage }`) | none (API default) | `page`, `limit` (v2) |
| `tags` | `listTags` family | `ListTagsParams` (`pagination`) | `Tag[]` | 100 | `page`, `limit` (v2) |
| `templates` | `listTemplates` family | `ListTemplatesParams` (`pagination`) | `Template[]` | 15 | `page`, `per_page` |
| `campaigns` | `listCampaigns` family | `ListCampaignsParams` (`pagination`, `filters.messageType`) | `Campaign[]` | 15 | `page`, `per_page` |
| `automations` | `listAutomations` family | `ListAutomationsParams` (`pagination`, `filters.active`, `filters.messageType`, `filters.query`) | `Automation[]` | 10 | `page`, `per_page` |
| `recipients` | `listSegments`, `listTags`, `listSubscribers` families | `ListRecipientsParams` (`pagination`) | `RecipientSegment[]` / `RecipientTag[]` / `RecipientSubscriber[]` | 15 | `page`, `per_page` |
| `customField` | `listGroups` family | `ListCustomFieldGroupsParams` (flat `{ page, limit }`) | `CustomFieldGroup[]` | 100 (`limit`, capped at 100) | `page`, `limit` (v2) |

For array-returning primitives, `iterateXPages()` yields `T[]` per page rather than a `{ data, meta }` object.

Known deviations from this document:

- **`subscribers.listSubscribersByTagIds()`** — the tag-intersection filter is applied client-side to each raw page of `/subscribers` (v2), so a page can contain fewer than `pageSize` matches. The page iterator therefore stops on `nextPage === null` rather than on page length.
- **`customField.listGroups()`** — uses flat `{ page, limit }` params instead of the canonical nested `pagination` group (kept flat for backward compatibility; `page` was added in PR #196). `iterateGroupsPages()` calls `listGroups()` with an explicit `limit` (default 100, capped at the API maximum of 100), starts at `params.page ?? 1`, and ends on a short page like the other namespaces; it ignores the v2 `meta.next` URL. Because the endpoint's `page` support has not been verified against a live account with more than 100 groups, it also skips groups it has already yielded (by `id`) and stops when a non-empty page brings no new groups — so it terminates even if the API ignores `page` or repeats the last page for out-of-range pages. (Before PR #196 it re-requested page 1 indefinitely once the first page was full.)
- **`automations.listAutomations()`** — name search lives under `filters.query`, not a `search` group.

Token-paginated (no helpers): **`exports.statistics(params)`** takes `nextPageToken` (wire `next_page_token`) and returns `ExportStatisticsResult` (`{ data, nextPageToken? }`); callers loop while `nextPageToken` is set. It does not follow the four-method pattern — there are no `iterateStatistics` / `listAllStatistics` helpers.

List methods that are **not** paginated (one request, full array, no helpers): `dynamicSets.listDynamicSets(messageId)`, `messages.listCampaignMessages(campaignId)`, `messages.listAutomationMessages(automationId)`, `apiKeys.list()`, `brandStyles.list()`, `exports.dispatchers(params)`, `exports.subscribers(params)`.

---

## Final Guideline

For every paginated list endpoint:

1. expose `listX()` as the primitive one-page method;
2. accept nested params such as `pagination`, `filters`, `sort`, and `search`;
3. expose `iterateX()` when auto-pagination over individual records is useful;
4. expose `iterateXPages()` when page-level auto-pagination is useful;
5. expose `listAllX()` only as an eager convenience helper;
6. implement all helpers on top of `listX()`;
7. document clearly that `pageSize` is a per-request batch size, not a total limit;
8. document that `page` in iterator helpers means starting page;
9. avoid promising exactly-once traversal for mutable page-based datasets.
