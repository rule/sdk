// Public packages with docs/ content to sync into the site.
// (The API reference packages are listed in typedoc.json and .vitepress/sidebar.ts.)
export const DOCS_PACKAGES = ['client', 'rcml', 'sdk'] as const;

export type DocsPackage = (typeof DOCS_PACKAGES)[number];
