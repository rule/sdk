# Docs Authoring Conventions — VitePress pages

Page-level writing rules for the docs under `packages/*/docs/` (synced into the VitePress site) and `apps/docs/src/`. Site structure, build and deployment are described in `vitepress-docs-architecture.md`; this document covers how individual pages are written.

---

## 1. Heading style

### H2 headings appear in the right sticky sidebar nav

VitePress renders H2 headings as "on this page" navigation entries in the right sidebar. Write them so they read well as a standalone table of contents.

### Keep H2 headings short and concept-focused

Target: 2–5 words. The heading should describe what the section is about, not which method to call.

✅ Good:
- `## Trigger once`
- `## Force a new pass`
- `## Cancel and restart`
- `## Quick reference`
- `## Subscriber identifiers`
- `## Next steps`

❌ Avoid:
- `` ## `triggerTagAutomation()` — fire once, idempotent ``
- `` ## `forceTagAutomation()` — always start a new pass ``
- `## How to use the reset method`

### Do not start H2s with a backtick method name

Method names belong in the prose and code examples, not in headings. A heading that begins with a backtick identifier (e.g. `` `myMethod()` ``) is a signal that the heading is describing implementation rather than concept.

### H3 headings are exempt

H3 and deeper headings are not shown in the right sidebar. They may be more descriptive and may reference method names when clarifying a subsection.

---

## 2. Cross-references vs inline examples

### Rule

When a doc page describes a capability that requires using a **different** namespace client (e.g. `client.dynamicSets`, `client.messages`, `client.campaigns`) to complete a workflow step, **do not inline a code example for that other client**. Instead:

1. Describe the dependency in prose.
2. Link to the authoritative page for that capability.

### Why

Inlining examples for other namespaces duplicates content across pages. When an API changes, every inline copy must be updated. Using cross-references keeps each namespace documented in exactly one place and makes it impossible for copies to drift.

### Applied pattern

✅ Correct — describe and link, no inline example for the other client:

````markdown
Before deleting, remove any dynamic sets that reference the template first.
See [Dynamic Sets](./dynamic-sets) for how to manage them.

```typescript
await client.templates.delete(templateId);
```
````

❌ Avoid — the page about templates inlines `client.dynamicSets` code:

````markdown
```typescript
// Clean up the dynamic set first
await client.dynamicSets.delete(dynamicSetId);

// Then delete the template
await client.templates.delete(templateId);
```
````

### What counts as "another namespace"

Any method call on a client other than the one the page is about. Examples of boundaries:

- `email-templates.md` → owns `client.templates.*`; cross-references `client.dynamicSets.*`, `client.messages.*`
- `email-messages.md` → owns `client.messages.*`; cross-references `client.templates.*`, `client.dynamicSets.*`
- `dynamic-sets.md` → owns `client.dynamicSets.*`; cross-references `client.templates.*`, `client.messages.*`

### Exceptions

Multi-step "getting started" flows (e.g. the three-layer creation sequence in `email-messages.md`) may show the full chain once as an orientation example. Once the user understands the chain, individual capability pages should not repeat other namespace code.

---

## 3. SMS Concepts pages

### Rule

SMS Concepts pages (`packages/rcml/docs/sms/concepts/template.md`, `content.md`, `unsubscription.md`) show users the three paths they actually use:

1. **XML** — write or generate the XML form
2. **JSON** — write or generate the JSON form
3. **Programmatic** — assemble with the `sms` builder namespace

Each page should have a section (H2) for each applicable path, each with a concrete, matching example.

### Do not put on Concepts pages

- TypeScript `interface` / `type` definitions
- Field tables derived from an interface
- Implementation-level details (internal markers, wire-format notes)

### Where type definitions live

- `SmsDocument` → `packages/rcml/docs/sms/rcml/rc-sms.md`
- `SmsContentJson` / `SmsTopLevelNode` → `packages/rcml/docs/sms/content/nodes/sms.md`
- `SmsMessageNode` → `packages/rcml/docs/sms/content/nodes/message.md`
- `SmsLinkNode` → `packages/rcml/docs/sms/content/nodes/link.md`
- `SmsPlaceholderNode` → `packages/rcml/docs/sms/content/nodes/placeholder.md`

Link to these reference pages from Concepts prose rather than repeating the definitions inline.
