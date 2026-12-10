# `<rc-loop>`

Repeating section driven by a data feed. Renders its child `<rc-section>` once per item in the feed. Supports news feeds, remote content URLs, custom fields, and XML documents (including RSS and Atom feeds).

## Attributes

| Attribute | Default | Constraint | Example | Description |
|-----------|---------|------------|---------|-------------|
| `loop-type` | — | String | `news-feed` | Data source type for the loop (e.g. `news-feed`, `remote-content`, `custom-field`, `xml-doc`). |
| `loop-value` | — | String | `https://example.com/news.json` | Source of the loop data. `news-feed`: URL of a JSON document `{ "urls": [...] }` listing article URLs. `remote-content`: URL. `custom-field`: custom-field ID. `xml-doc`: URL of an XML document. |
| `loop-path` | — | String | `rss.channel.item` | `xml-doc` only. Dot-separated path to the repeated node, starting at the XML root element name. |
| `loop-max-iterations` | — | Positive integer | `5` | Maximum number of items to render. Prevents runaway loops on large feeds. |

## Source types

### `news-feed`

`loop-value` is a URL that returns JSON of the form `{ "urls": ["https://…/article-1", …] }`. For each article URL, Rule reads the page's Open Graph tags, and the `loop-value` atom's key names an Open Graph tag (`title`, `image`, …). RSS and Atom feeds are **not** accepted here — use `xml-doc`.

### `xml-doc`

`loop-value` is the URL of an XML document and `loop-path` points to the repeated node. The document is parsed and wrapped under its root element name, so an RSS feed's items are at `rss.channel.item` and an Atom feed's entries at `feed.entry`. Item fields are then addressed by the `loop-value` atom's key (for example `title` or `link`).

```xml
<rc-loop loop-type="xml-doc" loop-value="https://example.com/rss.xml" loop-path="rss.channel.item" loop-max-iterations="5">
  <rc-section>...</rc-section>
</rc-loop>
```

::: warning
XML attributes are exposed under `@attributes`, and a path that matches a single node yields an object rather than a list. Test with a feed that has more than one item.
:::

## Children

| Element | Description |
|---------|-------------|
| [`<rc-section>`](../layout/rc-section.md) | The layout row rendered once per feed item. |

## Parents

- [`<rc-body>`](../../root/rc-body.md)
- [`<rc-column>`](../layout/rc-column.md)

## JSON

```json
{
  "tagName": "rc-loop",
  "attributes": {
    "loop-type": "news-feed",
    "loop-value": "https://example.com/news.json",
    "loop-max-iterations": "5"
  },
  "children": [
    { "tagName": "rc-section", "children": [] }
  ]
}
```

## XML

```xml
<rc-loop loop-type="news-feed" loop-value="https://example.com/news.json" loop-max-iterations="5">
  <rc-section>...</rc-section>
</rc-loop>
```

## Building

Templates can be built using factory functions from `@rule/rcml`, or the JSON structure above can be generated directly by an AI model — pass [`rcmlSpec`](/api/rcml/src/variables/rcmlSpec) as context when prompting.

```typescript
import { createLoopElement, createSectionElement } from '@rule/rcml';

createLoopElement({
  attrs: { 'loop-type': 'news-feed', 'loop-value': 'https://example.com/news.json', 'loop-max-iterations': '5' },
  children: [createSectionElement({ children: [] })],
})
```

## API Reference

- [createLoopElement](/api/rcml/src/functions/createLoopElement)
- [rcmlSpec](/api/rcml/src/variables/rcmlSpec)
