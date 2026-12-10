# `<rc-loop>`

Repeating section driven by a data feed. Renders its child `<rc-section>` once per item in the feed. Supports news feeds, remote content URLs, custom fields, and XML documents (including RSS and Atom feeds).

## Attributes

| Attribute | Default | Constraint | Example | Description |
|-----------|---------|------------|---------|-------------|
| `loop-type` | — | String | `news-feed` | Data source type for the loop (e.g. `news-feed`, `remote-content`, `custom-field`, `xml-doc`). |
| `loop-value` | — | String | `https://example.com/news.json` | Source of the loop data. `news-feed`: URL of a JSON document `{ "urls": [...] }` listing article URLs. `remote-content`: URL. `custom-field`: custom-field ID. `xml-doc`: URL of an XML document. |
| `loop-path` | — | String | `rss.channel.item` | Required when `loop-type` is `xml-doc`, and rejected for every other loop type. Non-empty, dot-separated path to the repeated node, starting at the XML root element name. |
| `loop-max-iterations` | — | Positive integer | `5` | Maximum number of items to render. Prevents runaway loops on large feeds. |

## Source types

### `news-feed`

`loop-value` is a URL that returns JSON of the form `{ "urls": ["https://…/article-1", …] }`. For each article URL, Rule reads the page's Open Graph tags, and the `loop-value` atom's key names an Open Graph tag (`title`, `image`, …). RSS and Atom feeds are **not** accepted here — use `xml-doc`.

### `xml-doc`

`loop-value` is the URL of an XML document and `loop-path` points to the repeated node. The document is parsed and wrapped under its root element name, so an RSS 2.0 feed's items are at `rss.channel.item`. Item fields are then addressed by the `loop-value` atom's key (for example `title` or `link`). Other XML formats (including Atom, typically `feed.entry`) follow the same rule, but only RSS 2.0 has been checked against sample feeds.

```xml
<rc-loop loop-type="xml-doc" loop-value="https://example.com/rss.xml" loop-path="rss.channel.item" loop-max-iterations="5">
  <rc-section>...</rc-section>
</rc-loop>
```

::: warning
- XML attributes are exposed under `@attributes` (for example an RSS `<enclosure url="…">` is reachable through its `@attributes`).
- Namespaced elements such as `<media:content>` or `<content:encoded>` are most likely not exposed, so images that a feed supplies only through them cannot be used.
- A path that matches a single node yields an object rather than a list, so test with a feed that has more than one item.

These behaviours come from the Rule backend's XML parsing, not from the SDK.
:::

## Building an XML loop

```json
{
  "tagName": "rc-loop",
  "attributes": {
    "loop-type": "xml-doc",
    "loop-value": "https://example.com/rss.xml",
    "loop-path": "rss.channel.item",
    "loop-max-iterations": "5"
  },
  "children": [
    { "tagName": "rc-section", "children": [] }
  ]
}
```

```typescript
import { createLoopElement, createSectionElement } from '@rule/rcml';

createLoopElement({
  attrs: {
    'loop-type': 'xml-doc',
    'loop-value': 'https://example.com/rss.xml',
    'loop-path': 'rss.channel.item',
    'loop-max-iterations': '5',
  },
  children: [createSectionElement({ children: [] })],
})
```

`createLoopElement` and the template validator both reject an `xml-doc` loop without `loop-path`, an empty `loop-path`, and `loop-path` on any other loop type.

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
