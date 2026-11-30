import { describe, expect, it } from 'vitest';

import { buildQueryString, parseNextPage } from './query-string.js';

describe('buildQueryString', () => {
  it('returns an empty string when every value is undefined/null', () => {
    expect(buildQueryString({})).toBe('');
    expect(buildQueryString({ a: undefined, b: null })).toBe('');
  });

  it('serializes scalars and skips nullish values', () => {
    expect(
      buildQueryString({ a: 1, b: 'x', c: true, d: null, e: undefined })
    ).toBe('?a=1&b=x&c=true');
  });

  it('emits one pair per array element', () => {
    expect(buildQueryString({ 'ids[]': [1, 2, 3] })).toBe(
      '?ids%5B%5D=1&ids%5B%5D=2&ids%5B%5D=3'
    );
  });

  it('drops nullish entries inside arrays', () => {
    expect(buildQueryString({ ids: [1, undefined, null, 2] })).toBe(
      '?ids=1&ids=2'
    );
  });

  it('encodes special characters in keys and values', () => {
    expect(buildQueryString({ 'a&b': 'c d' })).toBe('?a%26b=c%20d');
  });
});

describe('parseNextPage', () => {
  it('extracts the page number from a v2 meta.next URL', () => {
    expect(
      parseNextPage('https://app.rule.io/api/v2/customizations?page=2&limit=3&apikey=KEY')
    ).toBe(2);
  });

  it('returns null for missing, malformed or page-less URLs', () => {
    expect(parseNextPage(null)).toBeNull();
    expect(parseNextPage(undefined)).toBeNull();
    expect(parseNextPage('')).toBeNull();
    expect(parseNextPage('not a url')).toBeNull();
    expect(parseNextPage('https://app.rule.io/api/v2/customizations?limit=3')).toBeNull();
  });

  it('returns null for non-positive or non-numeric pages', () => {
    expect(parseNextPage('https://x.test/?page=0')).toBeNull();
    expect(parseNextPage('https://x.test/?page=-1')).toBeNull();
    expect(parseNextPage('https://x.test/?page=abc')).toBeNull();
  });
});
