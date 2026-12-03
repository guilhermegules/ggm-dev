import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { BlogPost } from '@blog/shared';
import {
  createPostsApi,
  PostsApiError,
  type PostsCacheStorage,
} from '../src/utils/api.ts';

const TTL = 1_000;

function createPost(slug: string, title = `Post ${slug}`): BlogPost {
  return {
    id: `id-${slug}`,
    title,
    slug,
    summary: `Summary ${slug}`,
    publishedAt: '2026-01-01T00:00:00.000Z',
    tags: ['test'],
  };
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function createStorage(): {
  storage: PostsCacheStorage;
  keys: () => string[];
} {
  const map = new Map<string, string>();

  return {
    storage: {
      get length() {
        return map.size;
      },
      key(index: number) {
        return Array.from(map.keys())[index] ?? null;
      },
      getItem(key: string) {
        return map.get(key) ?? null;
      },
      setItem(key: string, value: string) {
        map.set(key, value);
      },
      removeItem(key: string) {
        map.delete(key);
      },
    },
    keys: () => Array.from(map.keys()),
  };
}

function flush(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

describe('posts api cache', () => {
  it('fetches the list once and serves it from memory inside the TTL', async () => {
    let calls = 0;
    const api = createPostsApi({
      baseUrl: 'https://api.test/posts',
      storage: null,
      ttlMs: TTL,
      now: () => 0,
      fetchImpl: (async () => {
        calls += 1;
        return jsonResponse({ posts: [createPost('one')] });
      }) as typeof fetch,
    });

    const first = await api.list();
    const second = await api.list();

    assert.equal(calls, 1);
    assert.deepEqual(first, second);
    assert.equal(second.posts[0]?.slug, 'one');
  });

  it('persists the list to storage and hydrates a second instance', async () => {
    const { storage } = createStorage();
    let calls = 0;
    const fetchImpl = (async () => {
      calls += 1;
      return jsonResponse({ posts: [createPost('one')] });
    }) as typeof fetch;

    const first = createPostsApi({
      baseUrl: 'https://api.test/posts',
      storage,
      ttlMs: TTL,
      now: () => 0,
      fetchImpl,
    });
    await first.list();

    const second = createPostsApi({
      baseUrl: 'https://api.test/posts',
      storage,
      ttlMs: TTL,
      now: () => 0,
      fetchImpl,
    });
    const hydrated = await second.list();

    assert.equal(calls, 1);
    assert.equal(hydrated.posts[0]?.slug, 'one');
  });

  it('serves stale data immediately and refreshes once in the background', async () => {
    let clock = 0;
    let calls = 0;
    let notifications = 0;
    const api = createPostsApi({
      baseUrl: 'https://api.test/posts',
      storage: null,
      ttlMs: TTL,
      now: () => clock,
      fetchImpl: (async () => {
        calls += 1;
        return jsonResponse({
          posts: [createPost(calls === 1 ? 'old' : 'fresh')],
        });
      }) as typeof fetch,
    });

    await api.list();
    api.subscribe(() => {
      notifications += 1;
    });

    clock = TTL + 1;

    const stale = await api.list();
    await flush();
    await flush();

    const fresh = await api.list();

    assert.equal(stale.posts[0]?.slug, 'old');
    assert.equal(fresh.posts[0]?.slug, 'fresh');
    assert.equal(calls, 2);
    assert.equal(notifications, 1);
  });

  it('dedupes concurrent list requests', async () => {
    let calls = 0;
    const api = createPostsApi({
      baseUrl: 'https://api.test/posts',
      storage: null,
      ttlMs: TTL,
      now: () => 0,
      fetchImpl: (async () => {
        calls += 1;
        await flush();
        return jsonResponse({ posts: [createPost('one')] });
      }) as typeof fetch,
    });

    const results = await Promise.all([api.list(), api.list(), api.list()]);

    assert.equal(calls, 1);
    assert.equal(results.length, 3);
  });

  it('returns null for a 404 slug without caching it', async () => {
    let calls = 0;
    const api = createPostsApi({
      baseUrl: 'https://api.test/posts',
      storage: null,
      ttlMs: TTL,
      now: () => 0,
      fetchImpl: (async () => {
        calls += 1;
        return new Response('', { status: 404 });
      }) as typeof fetch,
    });

    const first = await api.getBySlug('missing');
    const second = await api.getBySlug('missing');

    assert.equal(first, null);
    assert.equal(second, null);
    assert.equal(calls, 2);
  });

  it('encodes and caches a slug response', async () => {
    const urls: string[] = [];
    const api = createPostsApi({
      baseUrl: 'https://api.test/posts',
      storage: null,
      ttlMs: TTL,
      now: () => 0,
      fetchImpl: (async (input: string | URL | Request) => {
        urls.push(String(input));
        return jsonResponse(createPost('como começar'));
      }) as typeof fetch,
    });

    const first = await api.getBySlug('como começar');
    const second = await api.getBySlug('como começar');

    assert.equal(urls.length, 1);
    assert.match(urls[0] ?? '', /slug=como%20come%C3%A7ar$/);
    assert.equal(first?.title, second?.title);
  });

  it('throws PostsApiError on a non-2xx list response', async () => {
    const api = createPostsApi({
      baseUrl: 'https://api.test/posts',
      storage: null,
      ttlMs: TTL,
      now: () => 0,
      fetchImpl: (async () => new Response('', { status: 500 })) as typeof fetch,
    });

    await assert.rejects(
      async () => api.list(),
      (error: unknown) => {
        assert.ok(error instanceof PostsApiError);
        assert.equal(error.status, 500);
        assert.equal(error.code, 'HTTP_ERROR');
        return true;
      },
    );
  });

  it('returns stale data when the background refresh fails', async () => {
    let clock = 0;
    let shouldFail = false;
    const api = createPostsApi({
      baseUrl: 'https://api.test/posts',
      storage: null,
      ttlMs: TTL,
      now: () => clock,
      fetchImpl: (async () => {
        if (shouldFail) {
          throw new Error('offline');
        }
        return jsonResponse({ posts: [createPost('cached')] });
      }) as typeof fetch,
    });

    await api.list();
    clock = TTL + 1;
    shouldFail = true;

    const stale = await api.list();
    await flush();
    await flush();

    assert.equal(stale.posts[0]?.slug, 'cached');
  });

  it('returns null for an empty slug without fetching', async () => {
    let calls = 0;
    const api = createPostsApi({
      baseUrl: 'https://api.test/posts',
      storage: null,
      ttlMs: TTL,
      now: () => 0,
      fetchImpl: (async () => {
        calls += 1;
        return jsonResponse(createPost('unused'));
      }) as typeof fetch,
    });

    const result = await api.getBySlug('   ');

    assert.equal(result, null);
    assert.equal(calls, 0);
  });

  it('invalidate clears memory and storage', async () => {
    const { storage, keys } = createStorage();
    let calls = 0;
    const api = createPostsApi({
      baseUrl: 'https://api.test/posts',
      storage,
      ttlMs: TTL,
      now: () => 0,
      fetchImpl: (async () => {
        calls += 1;
        return jsonResponse({ posts: [createPost('one')] });
      }) as typeof fetch,
    });

    await api.list();
    api.invalidate();
    assert.deepEqual(keys(), []);
    await api.list();

    assert.equal(calls, 2);
  });
});
