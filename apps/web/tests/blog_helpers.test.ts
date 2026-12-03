import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { extractSlugFromLocation, formatPostDate } from '../src/utils/blog_helpers.ts';

describe('blog_helpers', () => {
  it('extracts slug from query parameter before pathname', () => {
    const pathname = '/blog/post';
    const search = '?slug=my-article';

    const result = extractSlugFromLocation(pathname, search);

    assert.equal(result, 'my-article');
  });

  it('extracts and decodes slug from /blog/<slug> pathname', () => {
    const pathname = '/blog/como-come%C3%A7ar/';
    const search = '';

    const result = extractSlugFromLocation(pathname, search);

    assert.equal(result, 'como-começar');
  });

  it('returns empty string for /blog/post without query slug', () => {
    const pathname = '/blog/post';
    const search = '';

    const result = extractSlugFromLocation(pathname, search);

    assert.equal(result, '');
  });

  it('formats null or invalid dates safely in formatPostDate', () => {
    const nullInput = null;
    const invalidInput = 'invalid-date';

    const nullResult = formatPostDate(nullInput);
    const invalidResult = formatPostDate(invalidInput);

    assert.equal(nullResult, 'Sem data');
    assert.equal(invalidResult, 'invalid-date');
  });
});
