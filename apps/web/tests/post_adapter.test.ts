import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { BlogPost } from '@blog/shared';
import {
  toBlogPostData,
  toBlogPostDataList,
} from '../src/utils/post_adapter.ts';

function createPost(slug: string, publishedAt: string | null): BlogPost {
  return {
    id: `id-${slug}`,
    title: `Title ${slug}`,
    slug,
    summary: `Summary ${slug}`,
    publishedAt,
    tags: [],
  };
}

describe('post adapter', () => {
  it('maps an API post into the view model using slug as id', () => {
    const result = toBlogPostData(createPost('hello', '2026-01-15T12:00:00.000Z'));

    assert.equal(result.id, 'hello');
    assert.equal(result.title, 'Title hello');
    assert.equal(result.description, 'Summary hello');
    assert.equal(result.pubDate, '15 de jan. de 2026');
  });

  it('maps a null published date to Sem data', () => {
    const result = toBlogPostData(createPost('hello', null));

    assert.equal(result.pubDate, 'Sem data');
  });

  it('maps a list preserving order', () => {
    const result = toBlogPostDataList([
      createPost('first', null),
      createPost('second', null),
    ]);

    assert.deepEqual(
      result.map((post) => post.id),
      ['first', 'second'],
    );
  });
});
