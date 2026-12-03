# Bulk Create Subscribers

Create up to 1000 subscribers in a single request via Rule.io's v2
`POST /subscribers` "create multiple" endpoint. Use this when initially
loading subscribers from another system, importing a CSV, or otherwise
adding many addresses at once. For one-off creates, use the single
[`create()`](./managing-subscribers#creating-a-subscriber) method instead.

Rule.io processes every batch **asynchronously**. Once the request passes
validation, Rule.io queues the batch and responds right away, before any
subscriber is created. The response is only an acknowledgement. It doesn't
return the created subscribers or report how many were created, updated
or skipped. There is no completion callback for this endpoint.

## Quick start

```typescript
const result = await client.subscribers.bulkCreateSubscribers({
  subscribers: [
    { email: 'jane@example.com' },
    { email: 'john@example.com', phoneNumber: '+46701234567' },
  ],
  tags: ['newsletter'],
});

console.log(result.success); // true
```

`tags` is required and must contain at least one tag (see
[Tagging the whole batch](#tagging-the-whole-batch)). Each entry needs
at minimum `email` or `phoneNumber`. Both may be supplied
on the same entry — Rule.io matches against either when
`updateOnDuplicate` is set. On accounts with custom identifiers enabled,
each entry needs a `customIdentifier` instead — see
[Custom identifiers](#custom-identifiers).

*→ [`BulkCreateSubscribersPayload`](/api/client/src/interfaces/BulkCreateSubscribersPayload) ·
[`BulkCreateSubscribersResult`](/api/client/src/interfaces/BulkCreateSubscribersResult)*

## Tagging the whole batch

The `tags` field applies to every subscriber in the batch and must contain
at least one tag — the API rejects a request without tags, so the SDK
throws `RuleClientError` for an empty array before sending anything.
Numeric IDs and string names may be mixed:

```typescript
await client.subscribers.bulkCreateSubscribers({
  subscribers: [
    { email: 'a@example.com' },
    { email: 'b@example.com' },
  ],
  tags: ['newsletter', 'launch-2026', 42],
});
```

Tags consisting only of digits are interpreted as IDs. Use string names
for new tags you want auto-created. To find existing tag IDs, see
[Tags](./tags).

## Updating existing subscribers

By default, entries that match an existing subscriber are skipped — no
error is returned. Set `updateOnDuplicate: true` to upsert instead —
existing subscribers are matched by email or phone and their fields are
updated:

```typescript
await client.subscribers.bulkCreateSubscribers({
  subscribers: [
    { email: 'jane@example.com', fields: [{ key: 'Profile.Status', value: 'returning' }] },
  ],
  tags: ['returning'],
  updateOnDuplicate: true,
});
```

## Custom identifiers

If your account has custom identifiers enabled, every entry must carry a
`customIdentifier`. On these accounts `email` and `phoneNumber` become
optional:

```typescript
await client.subscribers.bulkCreateSubscribers({
  subscribers: [
    { customIdentifier: 'ext-user-1', email: 'jane@example.com' },
    { customIdentifier: 'ext-user-2' },
  ],
  tags: ['imported'],
});
```

Rule.io checks each entry on its own. An entry that fails validation, for
example one without `customIdentifier` on a custom-identifier account, is
skipped without an error, and the call still returns `success: true`. On
accounts without custom identifiers, `customIdentifier` is ignored.

## Per-subscriber custom fields

Each entry can carry an array of `{ key, value, type }` objects. The
`key` follows `Group.Field` notation; the `value` shape depends on
`type`:

| `type` | `value` shape | Example |
|--------|---------------|---------|
| `'text'` (default) | string | `'Jane'` |
| `'date'` | `'YYYY-MM-DD'` string | `'2026-03-20'` |
| `'datetime'` | `'YYYY-MM-DD HH:MM:SS'` string | `'2026-03-20 12:00:00'` |
| `'time'` | `'HH:MM:SS'` string | `'09:30:00'` |
| `'multiple'` | string array | `['Item1', 'Item2']` |
| `'json'` | JSON-encoded string | `'{"k":"v"}'` |

```typescript
await client.subscribers.bulkCreateSubscribers({
  subscribers: [
    {
      email: 'jane@example.com',
      phoneNumber: '+46123456789',
      fields: [
        { key: 'Group.FirstName', value: 'Jane',                       type: 'text' },
        { key: 'Group.Items',     value: ['Item1', 'Item2'],            type: 'multiple' },
        { key: 'Group.Created',   value: '2026-03-20 12:00:00',         type: 'datetime' },
      ],
    },
  ],
  tags: ['imported'],
});
```

A custom-field group's combined value data must be under 65 KiB. For the
broader custom-field model — group definitions, allowed types, schema
validation — see [Custom Field Schema](./custom-fields-schema).

## Per-subscriber language

Top-level `language` sets the default for the batch. An entry can override
it with its own `language`. Entries with neither get the account's default
language:

```typescript
await client.subscribers.bulkCreateSubscribers({
  language: 'en',  // batch default
  subscribers: [
    { email: 'a@example.com' },              // language: 'en'
    { email: 'b@example.com', language: 'sv' }, // overrides to 'sv'
  ],
  tags: ['imported'],
});
```

## Automations and async behaviour

Rule.io applies two safeguards to large batches:

- If the batch has **fewer than 20 entries**, automations attached to the
  applied tags fire normally.
- If the batch has 20 or more entries, automations are skipped by default.
  Pass `syncSubscribers: true` to force them; pass `false` to disable
  them entirely.
- With `syncSubscribers: true`, a batch can hold at most **100 entries**.
  Larger batches are rejected with `400 Bad Request`.

```typescript
// Force automations for every entry — at most 100 entries per call
await client.subscribers.bulkCreateSubscribers({
  subscribers: largeList,
  tags: ['welcome'],
  syncSubscribers: true,
});

// Suppress automations entirely
await client.subscribers.bulkCreateSubscribers({
  subscribers: largeList,
  tags: ['imported'],
  syncSubscribers: false,
});
```

The `automation` flag is a separate control, applied to subscribers
matched by `updateOnDuplicate`. See the Rule.io API documentation for
exact `'reset'` vs `'force'` semantics:

```typescript
await client.subscribers.bulkCreateSubscribers({
  subscribers: returningList,
  tags: ['returning'],
  updateOnDuplicate: true,
  automation: 'reset',
});
```

## Errors

The API validates the request as a whole before processing any entry.
Only these request-level problems produce an error:

| Status | Meaning |
|--------|---------|
| `400 Bad Request` | More than 1000 subscribers were submitted, or more than 100 with `syncSubscribers: true`. |
| `404 Not Found` | A numeric tag ID in `tags` does not exist. |

Errors throw `RuleApiError`. An empty `tags` array is caught by the SDK
before the request is sent and throws `RuleClientError` instead. See [Error Handling](./error-handling) for
the full pattern.

Problems with individual entries do **not** produce an error. Each entry
is checked on its own, and an entry is skipped without an error when it:

- has an invalid shape (bad email or phone, reserved characters in a field
  `key`, and so on), or is missing a required identifier;
- matches an existing subscriber and `updateOnDuplicate` is not set.

The call still resolves with `success: true`. To confirm which entries
landed, look the subscribers up afterwards — see
[Managing Subscribers](./managing-subscribers). Because the batch is
processed in the background, a lookup made right after the call may not
find subscribers yet that will appear shortly. Allow for a short delay,
or retry, before treating an entry as skipped.

## Limits

- **1000 subscribers per call.** Larger batches are rejected with 400.
- **100 subscribers per call** when `syncSubscribers: true`. Larger
  batches are rejected with 400.
- **65 KiB per custom-field group** for combined field-value data.
- **Phone numbers** should include country code (e.g. `+46…`). Numbers
  without a country code are parsed as Swedish.

## Next steps

- Single-subscriber writes: [Managing Subscribers](./managing-subscribers)
- One-shot upsert with field/tag side effects: [Syncing Subscribers](./syncing-subscribers)
- Tag management: [Tags](./tags)
- Other background operations, with completion callbacks: [Asynchronous Operations](./async-operations)
