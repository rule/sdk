# Integration Test Coverage Strategy — `@rule/client`

## Scope

- **Target package**: `packages/client` (published as `@rule/client`) — all 14 namespace clients exposed by `RuleClient` (`account`, `subscribers`, `tags`, `automations`, `messages`, `templates`, `dynamicSets`, `campaigns`, `brandStyles`, `apiKeys`, `exports`, `analytics`, `recipients`, `customField`)
- **Test location**: `tests/integration/src/client/` (subdirectory of the existing integration suite, Nx project `integration`)
- **Out of scope**: vendor packages (each vendor package, e.g. `packages/vendor-bookzen/tests/`, has its own unit tests), deprecated flat-API aliases (covered by unit tests in `packages/client/src/`)

---

## File Organisation

The previous one-file-per-namespace suite was removed in commit `0ebb9304` ("remove all existing spec files, keep setup infrastructure") and is being rebuilt. Current files are named `{channel}-{namespace}.integration.spec.ts`, plus shared helpers:

```
tests/integration/src/
  setup.ts           — loads .env from the workspace root (Vitest setupFiles)
  helpers/
    client.ts        — shared RuleClient factory
    test-data.ts     — test identifier generators (unique prefix + timestamp)
  client/
    sms-templates.integration.spec.ts
    sms-messages.integration.spec.ts
    sms-campaigns.integration.spec.ts
    sms-automations.integration.spec.ts
    email-rcraw.integration.spec.ts      — rc-raw HTML XML → API → fetch round-trip
```

---

## Current Coverage

Methods asserted on by the current spec files (methods called only in `beforeAll`/`afterAll` setup or cleanup are listed separately):

| Namespace | Asserted | Setup/cleanup only | Not exercised |
|-----------|----------|--------------------|---------------|
| `templates` | `createSmsTemplate`, `updateSmsTemplate`, `get`, `listTemplates`, `listAllTemplates`, `delete`, `createEmailTemplate` (rc-raw) | — | `updateEmailTemplate`, `render` |
| `messages` | `createSmsCampaignMessage`, `createSmsAutomationMessage`, `updateSmsCampaignMessage`, `updateSmsAutomationMessage`, `get`, `listCampaignMessages`, `listAutomationMessages`, `delete` | — | `createEmailCampaignMessage`, `createEmailAutomationMessage`, `updateEmailCampaignMessage`, `updateEmailAutomationMessage` |
| `campaigns` | `createSmsCampaign`, `setSmsCampaign`, `updateSmsCampaign`, `get`, `listAllCampaigns`, `delete`, `createDefaultSmsCampaign`, `listCampaigns` (401 test only) | — | `createEmailCampaign`, `setEmailCampaign`, `updateEmailCampaign`, `createDefaultEmailCampaign`, `renameCampaign`, `setCampaignSendoutType`, `setCampaignTags`, `setCampaignSegments`, `setCampaignSubscribers`, `copy`, `schedule` |
| `automations` | `createSmsAutomation`, `setSmsAutomation`, `updateSmsAutomation`, `get`, `listAllAutomations`, `delete`, `listAutomations` (401 test only) | `createDefaultSmsMessage` | `createEmailAutomation`, `setEmailAutomation`, `updateEmailAutomation` |
| `subscribers` | — | `create`, `sync`, `addSubscriberTag`, `deleteByEmail` | everything else |
| `tags` | — | `getByName`, `deleteById` | everything else |
| `dynamicSets` | — | `delete` | `create`, `get`, `update`, `listDynamicSets` |
| `customField` | — | `createGroups` | `listGroups`, `listAllGroups`, `getGroupById`, `getGroupByName` |
| `account`, `analytics`, `apiKeys`, `brandStyles`, `exports`, `recipients` | — | — | all methods |

---

## Client Instantiation

Use a shared factory so all tests share the same construction pattern:

```typescript
// tests/integration/src/helpers/client.ts
import { RuleClient } from '@rule/client';

export function createTestClient(): RuleClient {
  const apiKey = process.env['RULE_API_KEY'];
  if (!apiKey) throw new Error('RULE_API_KEY is required for integration tests');
  return new RuleClient({ apiKey });
}
```

---

## Test Data Naming Convention

Every resource created during a test run must carry the `[test-integration]` prefix so it can be identified as a test artifact and safely purged:

```
[test-integration] <descriptor>-<timestamp>
```

Examples:
- `[test-integration] tags-1747234800000`
- `test-integration+subscriber-1747234800000@example.com`

The timestamp (`Date.now()`) ensures uniqueness across concurrent runs.

Centralise generators in `helpers/test-data.ts`:

```typescript
export const ts = Date.now();
export const testName  = (label: string) => `[test-integration] ${label}-${ts}`;
export const testEmail = (label: string) => `test-integration+${label}-${ts}@example.com`;
```

---

## Cleanup Strategy — `afterAll` per Suite

Every `describe` block that creates resources **must** collect created IDs/identifiers and delete them in `afterAll`:

```typescript
describe('TemplatesClient — SMS', () => {
  const client = createTestClient();
  const createdIds: number[] = [];

  afterAll(async () => {
    await Promise.allSettled(createdIds.map((id) => client.templates.delete(id)));
  });

  it('creates an SMS template', async () => {
    const name = testName('sms-tmpl-create');
    const result = await client.templates.createSmsTemplate({ name, content: minimalSmsDoc });
    createdIds.push(result.id);
    expect(result.name).toBe(name);
  });
});
```

Rules:
- Use `Promise.allSettled` (never `Promise.all`) so one cleanup failure does not block others.
- Never assert in `afterAll` — a resource already deleted or never created is fine.
- Nested `describe` blocks share the parent's cleanup array via closure.
- When a suite creates dependent resources, delete children before parents (dynamic sets → messages → templates → campaigns/automations), each in its own `allSettled` call.
- Guard cleanup of `beforeAll`-created resources (e.g. `tagId ? [client.tags.deleteById(tagId)] : []`) so a failed `beforeAll` does not cause cleanup errors.

---

## Coverage Requirements per Namespace

For every namespace that supports the operation, the following must have an integration test:

| Check | Test requirement |
|-------|-----------------|
| `create` | Assert returned object has correct shape and name |
| `get` / `getById` / `getByName` | Assert round-trip matches created resource |
| `list` | Assert the created item appears in results |
| `update` / `updateById` / `updateByName` | Assert mutation is persisted (re-fetch and compare) |
| `delete` / `deleteById` / `deleteByName` | Assert subsequent `get` returns `null` |
| 404 → `null` | Call `get` with a non-existent ID (e.g. `999_999_999`) and assert `null` |

---

## Error Handling Tests

Place these in a dedicated `describe('error handling')` block within the relevant file (the current SMS spec files each have one) or in a top-level `auth-errors.integration.spec.ts` (does not exist yet):

- **401 → `RuleApiError`**: Instantiate a client with an invalid API key; any API call must throw `RuleApiError` with `isAuthError() === true`. Covered in `sms-templates`, `sms-messages`, `sms-campaigns`, `sms-automations`.
- **404 → `null`**: Already captured in the per-namespace table above.
- **400/422 → `RuleApiError`**: Where the API returns validation errors for malformed input, assert `RuleApiError.isValidationError() === true` and that `validationErrors` is populated. Not covered yet.

---

## Namespace-Specific Notes

### `subscribers`
- `SubscriberIdentifier` is `{ email } | { phoneNumber } | { id } | { customIdentifier }`. Test both `email` and `customIdentifier` paths for `deleteByEmail` / `deleteByCustomIdentifier`, `addSubscriberTag`, `removeSubscriberTag`.
- Test `sync()` to verify the composite path (create/resolve subscriber, write custom field data, assign tags in one call).
- `bulkAddSubscriberTags` / `bulkRemoveSubscriberTags` (and their deprecated aliases `bulkAddTags` / `bulkRemoveTags`) are async dispatchers — assert response shape only; do not poll for completion.
- Suppression lives on this namespace (`suppressSubscribers`, `unsuppressSubscribers` and the per-channel `suppress*` / `unsuppress*` variants); there is no separate suppressions client.

### `tags`
- `TagsClient` has no `create` — tags are created implicitly by tagging a subscriber (`client.subscribers.addSubscriberTag(...)`), then looked up with `getByName`. This is how the SMS suites bootstrap trigger tags.
- Lookups are explicit: `getById(id)` / `getByName(name)` (no polymorphic `get`).
- `clearById(id)` / `clearByName(name)` — test that a tag with subscribers can be cleared (remove all associations without deleting the tag).

### `automations`
- Trigger type must be **UPPERCASE**: `"TAG"` or `"SEGMENT"` — never lowercase.
- Tests should cover `listAutomations()` with filter params (`filters: { active, messageType, query }`).

### `exports`
- `dispatchers` has a 1-day maximum date range — use `dateFrom = today - 1 day`, `dateTo = today`.
- `statistics` returns base64-encoded names for `object.type === 'message'` records; assert decoding works (`decodeNames: true` default).

### `analytics`
- `dateFrom` and `dateTo` are required.
- Test once without `objectType` (aggregate) and once with `objectType` + `objectIds` + `metrics`.

### `recipients`
- `client.recipients.listSubscribers()`, `listTags()`, `listSegments()` (plus `listAll*` variants) are list-only — no create/delete tests needed.

### `customField`
- `client.customField` manages custom field group schemas (`listGroups`, `getGroupById`, `getGroupByName`, `createGroups`). Subscriber field **values** are read and written via `client.subscribers.*CustomFieldData*` methods.

---

## Implementation Priority

Implement namespace tests in this order (highest business value first):

1. `tags` — foundational; referenced by subscribers and automations
2. `subscribers` — core platform entity
3. `automations` — depends on tags; tests full trigger lifecycle (SMS variants done; email variants outstanding)
4. `templates` → `messages` → `campaigns` — full email-send workflow (SMS variants done; email variants outstanding apart from the `createEmailTemplate` rc-raw round-trip)
5. `dynamic-sets` — used in campaign recipient targeting
6. Subscriber suppression methods — simple, high operational value
7. `exports` + `analytics` — read-heavy; may require pre-existing data
8. `api-keys` — admin self-service
9. `brand-styles` — visual assets
10. `recipients` — list-only
11. `customField` and `account` — schema management and a single read (`getSenderDetails`)

---

## Running the Tests

```bash
# Run all integration tests
npx nx run integration:test        # or: npm run test:integration

# Run a single file (filter passed to Vitest via the executor's testFiles option)
npx nx run integration:test --testFile=sms-templates
```

`RULE_API_KEY` is the only env var the tests read. `tests/integration/src/setup.ts` loads it from `.env` at the workspace root (see `.env.example`); variables already set in the environment take precedence. Files run sequentially (`fileParallelism: false` in `vitest.config.mts`) to avoid rate limits on the live test account.

CI: the regular `ci.yml` workflow excludes the `integration` project. Integration tests run only via the manually triggered `.github/workflows/integration.yml` (`workflow_dispatch`), which uses an optional `rule_api_key` input or falls back to the `RULE_API_KEY` repo secret.

---

## Key Reference Files

| File | Purpose |
|------|---------|
| `packages/client/src/client.ts` | `RuleClient` — source of truth for all namespace clients |
| `packages/client/src/errors.ts` | `RuleApiError`, `RuleClientError` — used in error assertions |
| `tests/integration/src/setup.ts` | Env loading (shared by all integration tests) |
| `tests/integration/src/helpers/` | `createTestClient`, `testName`, `testEmail` |
| `tests/integration/vitest.config.mts` | Vitest configuration |
| `tests/integration/project.json` | Nx target definition |
| `.github/workflows/integration.yml` | Manual CI workflow for integration tests |
