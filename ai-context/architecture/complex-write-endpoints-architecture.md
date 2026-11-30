# SDK Architecture: Complex Write Endpoints

## Status

Accepted. Implemented for subscriber custom field data in `SubscribersClient` (`packages/client/src/resources/subscribers/subscribers.client.ts`); see [Example: Custom Field Data](#example-custom-field-data). No other endpoint family currently follows the full raw + upsert/update helper pattern.

## Context

The SDK contains a `client` package that wraps the public API. Some public API write endpoints are powerful but difficult to use directly because they expose low-level API mechanics.

These endpoints may require callers to provide:

- deeply nested payloads;
- repeated flags;
- low-level operation controls;
- domain-specific metadata;
- arrays of objects where a simple map would be easier to read;
- API-shaped structures that are flexible but easy to misuse.

The SDK should preserve full access to the raw API capability, but it should not force application developers to use raw API-shaped payloads for common workflows.

A representative example is writing custom field data for a subscriber.

Raw API-shaped usage may look like this:

```ts
await client.subscribers.writeCustomFieldData(subscriberId, {
  groups: [
    {
      group: 'Purchases',
      createIfNotExists: true,
      historical: true,
      values: [
        { field: 'OrderRef', createIfNotExists: true, value: 'ORD-9921' },
        { field: 'Total', createIfNotExists: true, value: '149.00' },
      ],
    },
  ],
});
```

This is flexible, but it is not the most user-friendly SDK surface.

The caller has to remember:

- which flags are needed for the desired operation;
- which flags must be repeated at multiple levels;
- which fields are domain metadata;
- how to structure the raw nested payload;
- which values are required for safe behavior.

This creates unnecessary room for mistakes.

---

## Core Decision

For complex write endpoints, the SDK should expose a layered API:

1. **Raw primitive method**  
   A low-level method that accepts the full API-shaped payload.

2. **Intent-based ergonomic helpers**  
   Higher-level methods that encode common operation semantics in the method name.

3. **Simplified input shapes**  
   Helper methods should accept input optimized for application developers, not necessarily the raw API payload shape.

4. **Internal payload builders**  
   The SDK should convert ergonomic input into the raw API-shaped payload internally.

The user should choose by **intent**, not by manually setting low-level flags.

---

## General Pattern

For a complex write capability named `X`, use this shape:

```ts
setX()      // raw, advanced, API-shaped payload
upsertX()   // create if missing, otherwise update
updateX()   // update existing only
```

If the domain has important variants, expose separate intent-based methods for those variants instead of requiring users to pass flags.

Example:

```ts
setX()
upsertX()
updateX()
upsertSpecialX()
updateSpecialX()
```

The exact method names should reflect the domain, but the architectural idea is stable:

> Use method names to encode common write semantics.

---

## Method Categories

### Raw Primitive Method

The raw primitive method accepts the explicit API-shaped payload.

It should be used when the caller needs full control.

Recommended naming:

```ts
setX()
```

Use `setX()` when the operation can create, update, replace, or otherwise write data depending on the payload flags.

Avoid naming the raw method `createX()` if the payload can also update existing entities. `create` suggests a narrower operation than the method actually supports.

`writeX()` is an acceptable alternative to `setX()`. The custom field data implementation uses `writeCustomFieldData()` as its raw primitive. Note that `set` already has a different meaning in some other namespaces (see "Naming collisions with `setX()` / `updateX()`" below).

Example:

```ts
await client.resource.setX(id, rawPayload);
```

The raw primitive is the only method that should directly call the transport layer.

---

### Upsert Helper

The upsert helper is an ergonomic method for the common "create if missing, otherwise update" workflow.

Recommended naming:

```ts
upsertX()
```

Semantics:

> Create missing target entities or definitions if needed, then write the values.

The caller should not need to pass flags like:

```ts
createIfNotExists: true
```

The method name already implies that behavior.

---

### Update Helper

The update helper is an ergonomic method for "update existing only" workflows.

Recommended naming:

```ts
updateX()
```

Semantics:

> Update existing target entities or definitions only. Missing entities are ignored, skipped, or handled according to the documented SDK contract.

The caller should not need to pass flags like:

```ts
createIfNotExists: false
```

The method name already implies that behavior.

---

## Domain Variants Should Be Methods, Not Flags

If a write endpoint has an important domain distinction, prefer separate methods over generic option flags when the distinction is central to user intent.

Avoid this for common workflows:

```ts
await client.resource.upsertX(id, data, {
  specialMode: true,
});
```

Prefer this when the distinction is domain-significant:

```ts
await client.resource.upsertSpecialX(id, data);
```

This makes call sites easier to understand and harder to misuse.

### Example

For custom field data, `historical` is not just an operational option. It changes the domain meaning of the data.

Therefore this is less desirable for common usage:

```ts
await client.subscribers.upsertCustomFieldData(subscriberId, data, {
  historical: true,
});
```

Prefer:

```ts
await client.subscribers.upsertHistoricalCustomFieldData(subscriberId, data);
```

The user chooses the correct method by domain intent.

---

## Avoid Redundant `defaults` Objects

Avoid ergonomic helper APIs like this:

```ts
await client.resource.upsertX(id, data, {
  defaults: {
    createIfNotExists: true,
    specialMode: true,
  },
});
```

This reintroduces the complexity the helper was meant to hide.

If the method name is `upsertX()`, creation of missing entities should already be implied.

If the method name is `updateX()`, missing entities should not be created.

If the method name includes a domain variant, such as `upsertSpecialX()`, that variant should already be implied.

The SDK should encode common intent in method names, not force users to remember low-level flags.

---

## Simplified Input Shapes

Ergonomic helpers do not need to accept the same shape as the raw method.

Type names follow `interface-naming-convention.md`: the raw method's argument is an `XPayload` (request-body shape), the helpers' ergonomic argument an `XInput` (converted into the payload), and the return value an `XResult`.

The raw method should accept the API-shaped payload.

The helpers should accept the most natural application-level shape.

For many write endpoints, this means using records/maps instead of arrays of objects.

Example of a raw shape:

```ts
{
  groups: [
    {
      group: 'Purchases',
      values: [
        { field: 'OrderRef', value: 'ORD-9921' },
        { field: 'Total', value: '149.00' },
      ],
    },
  ],
}
```

Example of an ergonomic shape:

```ts
{
  Purchases: {
    OrderRef: 'ORD-9921',
    Total: '149.00',
  },
}
```

The ergonomic shape should optimize for:

- readability;
- low repetition;
- fewer flags;
- fewer nested arrays;
- fewer places to make mistakes;
- clear application-level intent.

---

## Input Shape Tradeoffs

A simplified record-based input cannot represent all possible raw API cases.

For example, a record shape cannot represent duplicate group names or duplicate field names:

```ts
{
  Purchases: {
    OrderRef: 'ORD-9921',
  },
}
```

This is acceptable if duplicates are not meaningful in the ergonomic SDK model.

The raw primitive method remains available for edge cases that require the full API shape.

Rule:

> Ergonomic helpers should cover common safe use cases. The raw primitive should preserve full expressive power.

---

## Implementation Rule

All ergonomic helpers must delegate to the raw primitive method.

Correct:

```ts
async upsertX(id: number, data: XInput): Promise<XWriteResult> {
  return this.setX(id, buildXPayload(data, {
    createIfNotExists: true,
  }));
}
```

Incorrect:

```ts
async upsertX(id: number, data: XInput): Promise<XWriteResult> {
  return this.transport.post(...);
}
```

This keeps these concerns centralized:

- transport calls;
- endpoint paths;
- raw payload shape;
- response mapping;
- error handling;
- future API compatibility fixes.

---

## Internal Payload Builders

Use internal payload builders to convert ergonomic input into raw payloads.

Example pattern:

```ts
interface BuildXPayloadOptions {
  createIfNotExists: boolean;
  mode?: string;
}

function buildXPayload(
  data: XInput,
  options: BuildXPayloadOptions
): SetXPayload {
  // Convert ergonomic input into raw API-shaped payload.
}
```

Helpers then become thin wrappers:

```ts
async upsertX(id: number, data: XInput): Promise<XWriteResult> {
  return this.setX(
    id,
    buildXPayload(data, {
      createIfNotExists: true,
    })
  );
}
```

```ts
async updateX(id: number, data: XInput): Promise<XWriteResult> {
  return this.setX(
    id,
    buildXPayload(data, {
      createIfNotExists: false,
    })
  );
}
```

---

## Public API Design Rules

### 1. Keep the raw method

Do not remove the raw method just because helpers exist.

Advanced users may need the exact API-shaped payload.

### 2. Make common operations obvious

A common operation should be visible from the method name.

Good:

```ts
upsertX()
updateX()
upsertHistoricalX()
updateHistoricalX()
```

Less good:

```ts
setX({ createIfNotExists: true, historical: true })
```

### 3. Avoid making users repeat low-level flags

If a flag is always required for a common helper, hide it inside the helper.

### 4. Do not over-generalize too early

Avoid one highly configurable helper that can do everything.

A few clear helpers are better than one ambiguous method with many options.

### 5. Preserve full control through the primitive

If a user needs behavior not supported by ergonomic helpers, they should use `setX()`.

### 6. Document missing-entity behavior

For update helpers, explicitly document what happens when a referenced entity does not exist.

Examples:

```ts
/**
 * Missing fields are ignored.
 */
```

or:

```ts
/**
 * Missing fields cause the API request to fail.
 */
```

Do not leave this behavior implicit.

---

# Example: Custom Field Data

The following custom field data methods are an example of the generic pattern.

## Canonical Method Family

```ts
writeCustomFieldData()                  // raw, advanced
upsertCustomFieldData()                 // non-historical: update or create if missing
updateCustomFieldData()                 // non-historical: update existing only
upsertHistoricalCustomFieldData()       // historical: update or create if missing
updateHistoricalCustomFieldData()       // historical: update existing only
```

All five methods live on `SubscribersClient` in `packages/client/src/resources/subscribers/subscribers.client.ts`; their types live in `packages/client/src/resources/subscribers/subscribers.types.ts`. Unit tests are in `packages/client/src/resources/subscribers/subscribers.client.test.ts`.

A separate method, `patchCustomFieldData(subscriberId, payload: PatchCustomFieldDataPayload)`, updates field values in one existing data record (located by `dataId` or group + field + value) via `PUT /custom-field-data/{subscriberId}`. It is its own raw primitive for a different endpoint and is not part of this helper family.

---

## `writeCustomFieldData()`

Raw, advanced method.

Accepts the explicit API-shaped payload (`WriteCustomFieldDataPayload`, whose `groups` are `CustomFieldGroupEntry[]` containing `CustomFieldEntry[]` values).

Example:

```ts
await client.subscribers.writeCustomFieldData(subscriberId, {
  groups: [
    {
      group: 'Purchases',
      createIfNotExists: true,
      historical: true,
      values: [
        { field: 'OrderRef', createIfNotExists: true, value: 'ORD-9921' },
        { field: 'Total', createIfNotExists: true, value: '149.00' },
      ],
    },
  ],
});
```

Recommended documentation:

```ts
/**
 * Write custom field data using the raw API-shaped payload.
 *
 * This is the advanced method for callers who need full control over
 * group creation, field creation, historical behavior, and values.
 */
```

This is the only method in the family that calls the transport layer. It maps the camelCase public payload to the snake_case wire body (`createIfNotExists` → `create_if_not_exists`, omitting unset flags) via the internal `mapCustomFieldGroupEntryToWire()` / `mapCustomFieldEntryToWire()` helpers, then sends `POST /custom-field-data/{subscriberId}`:

```ts
async writeCustomFieldData(
  subscriberId: number,
  payload: WriteCustomFieldDataPayload
): Promise<CustomFieldDataWriteResult> {
  await this.transport.fetchRaw('POST', `/custom-field-data/${subscriberId}`, {
    body: JSON.stringify({ groups: payload.groups.map(mapCustomFieldGroupEntryToWire) }),
  });

  return { success: true };
}
```

The private `_writeSyncFields()` step of `sync()` also delegates to `writeCustomFieldData()` rather than calling the transport itself.

---

## `upsertCustomFieldData()`

Ergonomic helper for non-historical custom field data.

Semantics:

> Update existing non-historical custom fields, or create missing groups/fields if they do not exist yet.

Example:

```ts
await client.subscribers.upsertCustomFieldData(subscriberId, {
  Profile: {
    FirstName: 'Astrid',
    Language: 'sv',
  },
});
```

Recommended documentation:

```ts
/**
 * Upsert non-historical custom field data for a subscriber.
 *
 * Missing groups and fields are created automatically.
 */
```

---

## `updateCustomFieldData()`

Ergonomic helper for non-historical custom field data.

Semantics:

> Update existing non-historical custom fields only. Missing groups or fields are ignored.

Example:

```ts
await client.subscribers.updateCustomFieldData(subscriberId, {
  Profile: {
    FirstName: 'Astrid',
    Language: 'sv',
  },
});
```

Recommended documentation:

```ts
/**
 * Update existing non-historical custom field data for a subscriber.
 *
 * Missing groups and fields are ignored.
 */
```

---

## `upsertHistoricalCustomFieldData()`

Ergonomic helper for historical custom field data.

Semantics:

> Update existing historical custom fields, or create missing groups/fields if they do not exist yet.

Example:

```ts
await client.subscribers.upsertHistoricalCustomFieldData(subscriberId, {
  Purchases: {
    OrderRef: 'ORD-9921',
    Total: '149.00',
  },
});
```

Recommended documentation:

```ts
/**
 * Upsert historical custom field data for a subscriber.
 *
 * Missing historical groups and fields are created automatically.
 */
```

---

## `updateHistoricalCustomFieldData()`

Ergonomic helper for historical custom field data.

Semantics:

> Update existing historical custom fields only. Missing groups or fields are ignored.

Example:

```ts
await client.subscribers.updateHistoricalCustomFieldData(subscriberId, {
  Purchases: {
    OrderRef: 'ORD-9921',
    Total: '149.00',
  },
});
```

Recommended documentation:

```ts
/**
 * Update existing historical custom field data for a subscriber.
 *
 * Missing historical groups and fields are ignored.
 */
```

---

## Example Types

Defined in `packages/client/src/resources/subscribers/subscribers.types.ts`:

```ts
/** Input for the ergonomic custom field data write helpers. */
export type CustomFieldValue = string | number | boolean | null | Date;

/** Ergonomic write input: a two-level record of group names → field names → values. */
export type CustomFieldDataInput = Record<string, Record<string, CustomFieldValue>>;

/** Return type for custom field data write methods. */
export type CustomFieldDataWriteResult = RuleApiResponse;
```

The first record key is the group name.

The second record key is the field name.

Example:

```ts
{
  Purchases: {
    OrderRef: 'ORD-9921',
    Total: '149.00',
  }
}
```

---

## Example Payload Builder

The builder is a module-private function in `subscribers.client.ts` (not exported):

```ts
interface BuildCustomFieldDataPayloadOptions {
  historical: boolean;
  createIfNotExists: boolean;
}

function buildCustomFieldDataPayload(
  data: CustomFieldDataInput,
  options: BuildCustomFieldDataPayloadOptions
): WriteCustomFieldDataPayload {
  return {
    groups: Object.entries(data).map(([group, values]) => ({
      group,
      historical: options.historical,
      createIfNotExists: options.createIfNotExists,
      values: Object.entries(values).map(([field, value]) => ({
        field,
        value: value instanceof Date ? value.toISOString() : String(value ?? ''),
        createIfNotExists: options.createIfNotExists,
      })),
    })),
  };
}
```

Note the value coercion: `Date` values become ISO-8601 strings, `null` becomes `''`, and numbers/booleans are stringified. Callers that need a date-only value (`YYYY-MM-DD`) should pass a pre-formatted string (e.g. via `formatDateForRule()`).

Example helper implementation:

```ts
async upsertHistoricalCustomFieldData(
  subscriberId: number,
  data: CustomFieldDataInput
): Promise<CustomFieldDataWriteResult> {
  return this.writeCustomFieldData(
    subscriberId,
    buildCustomFieldDataPayload(data, { historical: true, createIfNotExists: true })
  );
}
```

---

## Naming collisions with `setX()` / `updateX()`

The `campaigns` and `automations` clients use `set`/`update` with different semantics from this pattern, and do not follow it:

- `setEmailCampaign()`, `setSmsCampaign()`, `setEmailAutomation()`, `setSmsAutomation()` — full replacement of the resource (`PUT`), falling back to create (`POST`) on 404.
- `updateEmailCampaign()`, `updateSmsCampaign()`, `updateEmailAutomation()`, `updateSmsAutomation()` — partial update: fetch the existing record, merge the given fields, `PUT` the merged body; throws 404 if the resource does not exist. The email variants call the transport directly rather than delegating to `setX()`; the SMS variants delegate to their email counterparts.
- `renameCampaign()`, `setCampaignSendoutType()`, `setCampaignTags()`, `setCampaignSegments()`, `setCampaignSubscribers()` — single-field convenience wrappers that delegate to `updateEmailCampaign()`.

Here `update` means "merge into an existing resource", not "update existing nested definitions without creating missing ones". When applying this pattern to a new endpoint, check the namespace for existing `set`/`update` meanings and pick raw-primitive naming (`setX()` vs `writeX()`) that does not clash.

---

## Final Guideline

For complex write endpoints, the SDK should not force users to pass low-level flags for common operations.

Use this model:

```ts
setX()             // raw, advanced, API-shaped payload
upsertX()          // create missing definitions/entities and write values
updateX()          // update existing definitions/entities only
upsertSpecialX()   // domain-specific upsert variant
updateSpecialX()   // domain-specific update variant
```

The custom field data methods are one concrete example:

```ts
writeCustomFieldData()
upsertCustomFieldData()
updateCustomFieldData()
upsertHistoricalCustomFieldData()
updateHistoricalCustomFieldData()
```

This design gives users:

- full low-level control when needed;
- simple ergonomic helpers for common use cases;
- clear operation semantics through method names;
- fewer repeated flags at call sites;
- fewer raw nested payloads in application code;
- centralized mapping logic inside the SDK.
