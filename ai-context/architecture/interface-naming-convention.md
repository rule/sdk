# Interface Naming Convention — `@rule/client`

## Why this matters

The `@rule/client` package has a wire-format normalization layer: public SDK types carry camelCase properties and developer-facing semantics, while `@internal` types mirror the Rule.io HTTP API's snake_case wire format. Without a naming convention that tracks this two-tier architecture, it's impossible to tell at a glance whether a type is part of the public surface or an internal implementation detail — and HTTP-idiomatic suffixes (`Request`, `Response`, `Params`) end up on types consumers are expected to construct, which is misleading.

This document defines the suffix rules for both tiers, so the structural role and visibility of every type is unambiguous from its name alone.

---

## Tier 1 — Public SDK types

All exported types that SDK consumers see. Properties use **camelCase**.

| Suffix | Role | Example |
|--------|------|---------|
| *(none)* | Entity / value object | `Subscriber`, `Tag`, `Segment`, `CustomFieldGroupData` |
| `ListItem` | Entity variant from a list endpoint when shape diverges from the single-item entity and cannot be normalized | `SubscriberListItem` |
| `Identifier` | Discriminated union for resource identification | `SubscriberIdentifier` |
| `Payload` | Request-body input to an SDK method (create, update, sync operations), in the shape the SDK sends | `CreateSubscriberPayload`, `SubscriberSyncPayload`, `BulkTagsPayload` |
| `Input` | Ergonomic method input that the SDK converts into a `Payload` before sending (coercing values, reshaping structure) | `CustomFieldDataInput` → `WriteCustomFieldDataPayload` |
| `Params` | Query-string / filter input to an SDK method (list, paginate, search operations) | `ListSubscribersByTagIdsParams`, `ListCustomFieldDataParams` |
| `Filters` | The nested `filters` group inside a list method's `Params` (see `paginated-list-endpoints-architecture.md`) | `CustomFieldDataFilters`, `CustomFieldDataByGroupFilters` |
| `Options` | Behaviour flags for an SDK method that are neither request body nor query string (they change what the method does) | `AddSubscriberTagOptions`, `SuppressOptions`, `FindTemplateOwnerOptions` |
| `Config` | Configuration for constructing the client or transport, or for a multi-step orchestration method | `RuleClientConfig`, `TransportConfig`, `CreateCampaignEmailConfig` |
| `Result` | Structured return value from an SDK method | `ListSubscribersByTagIdsResult`, `CustomFieldDataListResult` |
| `Entry` | One element within an array in any SDK type (input or output context) | `CustomFieldGroupEntry` (in a payload), `CustomFieldValueEntry` (in an entity) |
| `Record` | Index-signature map type: `{ [key: string]: Value }` | `CustomFieldGroupDataRecord` |

**`Payload` vs `Params`**: Use `Payload` when the type maps to a request body (the method creates or mutates a resource). Use `Params` when the type maps to query-string arguments (the method filters, paginates, or searches). The variable name a caller naturally writes (`body` vs `params`) is a reliable guide.

**`Payload` vs `Input`**: Use `Payload` when the type already has the request body's structure and the SDK only renames keys to snake_case. Use `Input` for a friendlier shape that the SDK has to restructure or coerce first — e.g. `CustomFieldDataInput` (group → field → value map, accepting `Date`/`boolean`/`null`) becomes a `WriteCustomFieldDataPayload` (arrays of group and field entries with string values). An `Input` type normally sits next to the raw `Payload` it is converted into.

**`Params` vs `Filters`**: `Filters` is never a method argument on its own — it is the type of the `filters` property of a `Params` type, next to `pagination`.

**`Options` vs `Config`**: `Options` adjusts a single method call (`{ syncSegments: true }`); `Config` sets up an object or a multi-step workflow. Resolved variants with every default applied are prefixed `Resolved` (`ResolvedClientConfig`, `ResolvedRateLimitOptions`).

**`Params` at both tiers**: `Params` also appears on Tier 2 internal wire types. The tiers never collide because Tier 2 types are `@internal` and never exported, and their properties are snake_case vs the camelCase of Tier 1 types.

**`Result` replaces `Response` at the public tier.** Types returned from SDK methods carry `Result`, never `Response`.

---

## Tier 2 — Internal wire-format types

All `@internal` types that mirror the Rule.io HTTP API format. Never exported. Properties use **snake_case** matching the wire format.

| Suffix | Role | Example |
|--------|------|---------|
| `Wire` | Entity-shaped wire type corresponding to a public entity | `SubscriberV3Wire`, `SubscriberListWire` |
| `Body` | HTTP request body wire type | `CreateSubscriberBody` |
| `Params` | HTTP query-string parameter wire type | `ListSubscribersByTagIdsParams` |
| `Response` | HTTP response envelope wire type | `GetSubscriberResponse`, `SubscribersListResponse` |
| `V2` / `V3` | API version discriminator — appended before the role suffix when two versions of the same type coexist | `SubscriberV2Wire`, `SubscriberV3Wire` |

Version suffix placement: `{Domain}{V2|V3}{Wire|Body|Params|Response}`.

**`Body`, `Request`, and `Response` are reserved for this tier.** None of these suffixes should appear on an exported type. `Params` is shared with Tier 1 (public query-string inputs also use `Params`) — see the note in Tier 1.

---

## Domain prefix rule

Name every interface after its **semantic domain**, not the resource that happens to use it.

- ✅ `CustomFieldGroupData` — domain is "custom fields"
- ❌ `SubscriberFieldGroup` — misleads: nothing subscriber-entity-specific here

The domain prefix anchors the type to the feature area it belongs to, making collisions across namespaces immediately visible.

---

## `Record` suffix — strictly index-signature maps

`Record` means `{ [key: string]: Value }` only. Value objects with named fields use the entity pattern (no suffix):

- ✅ `CustomFieldGroupDataRecord { [group: string]: CustomFieldGroupData }` — correct
- ✅ `CustomFieldGroupData { [field: string]: string | number | undefined }` — correct (inner map)
- ❌ `CustomFieldDataRecord { id: number; groupId?: number; values: ... }` — wrong; this is a named-field entity, should be `CustomFieldData`

An `Input` type may itself be an index-signature map (`CustomFieldDataInput` is `Record<string, Record<string, CustomFieldValue>>`). The `Input` role takes precedence over `Record` because it tells the reader the value is converted before sending.

---

## Plural rule

- Use **plural** only for arrays: `tags: Tag[]`, type alias `type Tags = Tag[]`.
- Use the `Record` suffix for index-signature map structures — never a bare plural noun.
  - ✅ `CustomFieldGroupDataRecord`
  - ❌ `CustomFieldGroupDatas`

---

## `Rule` prefix — grandfathered

Existing types (`RuleApiResponse`, `RuleApiError`, `RuleTag`, `RulePaginationParams`, etc.) keep the prefix. Do **not** add the `Rule` prefix to new types.

---

## Grandfathered exceptions

These exported types predate the convention and break it. They stay as they are until a deliberate (breaking) migration; do not copy their pattern:

| Type | Breaks | Convention-compliant name |
|------|--------|---------------------------|
| `ExportDispatcherRecord` | `Record` on a named-field entity | `ExportDispatcher` |
| `ExportStatisticRecord` | `Record` on a named-field entity | `ExportStatistic` |
| `ExportSubscriberRecord` | `Record` on a named-field entity | `ExportSubscriber` |

---

## Migration note

Existing types with HTTP-idiomatic suffixes on the public tier (`Request`, `Response`, `Params`, `Entity`) are grandfathered until explicitly migrated. New types must follow the two-tier convention from day one. Migration is being done incrementally, namespace by namespace — the subscriber namespace is the current target.

Renaming an exported type is a breaking change for consumers; during `0.x` it starts a new beta minor line (see `versioning-and-release.strategy.md`).

---

## Applied examples

```typescript
// ── Public tier ───────────────────────────────────────────────────────────────

// Entity (no suffix)
interface Subscriber {
  id: number;
  email: string | null;
  phone: string | null;
  customIdentifier: string | null;
  tags?: SubscriberTag[];
}

// Payload — input to create()
interface CreateSubscriberPayload {
  email?: string | null;
  phoneNumber?: string | null;
  customIdentifier?: string;
  status?: 'ACTIVE' | 'BLOCKED' | 'PENDING';
}

// Input — ergonomic input converted into WriteCustomFieldDataPayload
type CustomFieldDataInput = Record<string, Record<string, CustomFieldValue>>;

// Params — input to list() (query-string / filter args)
interface ListCustomFieldDataParams {
  pagination?: PagePaginationParams;
  filters?: CustomFieldDataFilters;
}

// Filters — the `filters` group of a Params type
interface CustomFieldDataFilters {
  groupIds?: number[];
  groupNames?: string[];
}

// Options — behaviour flags for one method call
interface AddSubscriberTagOptions {
  syncSegments?: boolean;
}

// Result — return value from a list method
interface ListSubscribersByTagIdsResult {
  subscribers: Subscriber[];
  matched: number;
  scanned: number;
  nextPage: number | null;
}

// Record — index-signature map passed as sync input
interface CustomFieldGroupDataRecord {
  [group: string]: CustomFieldGroupData;
}

// Entry — one element in a Payload array
interface CustomFieldGroupEntry {
  group: number | string;
  createIfNotExists?: boolean;
  values: CustomFieldEntry[];
}

// ── Internal wire tier ────────────────────────────────────────────────────────

/** @internal */
interface SubscriberV3Wire {
  id: number;
  email?: string | null;
  phone?: string | null;
  custom_identifier?: string | null;
  status?: string;
}

/** @internal */
interface CreateSubscriberBody {
  email?: string | null;
  phone_number?: string | null;
  custom_identifier?: string;
  status?: string;
}

/** @internal */
interface GetSubscriberResponse extends RuleApiResponse {
  subscriber: {
    id: number;
    email: string;
    phone_number?: string;
    language?: string;
    opted_in?: boolean;
    tags?: Array<{ id: number; name: string }>;
  };
}
```
