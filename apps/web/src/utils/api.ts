import type { BlogPost, PostsListResponse } from '@blog/shared';

export type PostsApiErrorCode =
  | 'HTTP_ERROR'
  | 'NETWORK_ERROR'
  | 'INVALID_RESPONSE';

export class PostsApiError extends Error {
  readonly status: number;
  readonly code: PostsApiErrorCode;

  constructor(message: string, status: number, code: PostsApiErrorCode) {
    super(message);
    this.name = 'PostsApiError';
    this.status = status;
    this.code = code;
  }
}

export interface PostsCacheStorage {
  readonly length: number;
  key(index: number): string | null;
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface PostsApiOptions {
  baseUrl?: string;
  fetchImpl?: typeof fetch;
  storage?: PostsCacheStorage | null;
  ttlMs?: number;
  now?: () => number;
  timeoutMs?: number;
}

export interface ListPostsOptions {
  forceRefresh?: boolean;
}

export interface PostsApi {
  list(options?: ListPostsOptions): Promise<PostsListResponse>;
  getBySlug(slug: string): Promise<BlogPost | null>;
  subscribe(listener: () => void): () => void;
  invalidate(): void;
}

interface CacheEntry<T> {
  storedAt: number;
  data: T;
}

const CACHE_PREFIX = 'ggm:posts:v1';
const LIST_KEY = `${CACHE_PREFIX}:list`;
const DEFAULT_TTL_MS = 60 * 60 * 1000;

function postKey(slug: string): string {
  return `${CACHE_PREFIX}:post:${slug}`;
}

function resolveDefaultStorage(): PostsCacheStorage | null {
  try {
    if (typeof window === 'undefined') {
      return null;
    }

    const storage = window.localStorage;
    const probeKey = `${CACHE_PREFIX}:probe`;
    storage.setItem(probeKey, '1');
    storage.removeItem(probeKey);
    return storage;
  } catch {
    return null;
  }
}

export function createPostsApi(options: PostsApiOptions = {}): PostsApi {
  const baseUrl = (options.baseUrl ?? '/api/posts').replace(/\/+$/, '');
  const fetchImpl = options.fetchImpl ?? fetch;
  const ttlMs = options.ttlMs ?? DEFAULT_TTL_MS;
  const now = options.now ?? Date.now;
  const timeoutMs = options.timeoutMs ?? 0;
  const storage =
    options.storage === undefined ? resolveDefaultStorage() : options.storage;

  const memory = new Map<string, CacheEntry<unknown>>();
  const inflight = new Map<string, Promise<unknown>>();
  const listeners = new Set<() => void>();

  function notify(): void {
    for (const listener of listeners) {
      try {
        listener();
      } catch {
        // A broken subscriber must not affect cache updates or other consumers.
      }
    }
  }

  function removeFromStorage(key: string): void {
    if (!storage) return;
    try {
      storage.removeItem(key);
    } catch {
      // Storage can be unavailable (private mode/quota); memory still works.
    }
  }

  function readEntry<T>(key: string): CacheEntry<T> | null {
    const inMemory = memory.get(key) as CacheEntry<T> | undefined;
    if (inMemory) {
      return inMemory;
    }

    if (!storage) {
      return null;
    }

    let raw: string | null;
    try {
      raw = storage.getItem(key);
    } catch {
      return null;
    }

    if (!raw) {
      return null;
    }

    try {
      const parsed = JSON.parse(raw) as CacheEntry<T>;
      if (
        !parsed ||
        typeof parsed !== 'object' ||
        typeof parsed.storedAt !== 'number' ||
        !('data' in parsed)
      ) {
        removeFromStorage(key);
        return null;
      }

      memory.set(key, parsed);
      return parsed;
    } catch {
      removeFromStorage(key);
      return null;
    }
  }

  function writeEntry<T>(key: string, data: T): void {
    const entry: CacheEntry<T> = { storedAt: now(), data };
    memory.set(key, entry);

    if (!storage) {
      return;
    }

    try {
      storage.setItem(key, JSON.stringify(entry));
    } catch {
      // Quota/security failures fall back to memory-only for this session.
    }
  }

  function removeEntry(key: string): void {
    memory.delete(key);
    removeFromStorage(key);
  }

  async function requestJson(
    url: string,
  ): Promise<{ response: Response; body: unknown }> {
    let response: Response;

    try {
      response = await fetchImpl(url, {
        headers: { Accept: 'application/json' },
        ...(timeoutMs > 0 ? { signal: AbortSignal.timeout(timeoutMs) } : {}),
      });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Network request failed';
      throw new PostsApiError(message, 0, 'NETWORK_ERROR');
    }

    if (response.status === 404) {
      return { response, body: null };
    }

    if (!response.ok) {
      throw new PostsApiError(
        `HTTP ${response.status}`,
        response.status,
        'HTTP_ERROR',
      );
    }

    try {
      return { response, body: await response.json() };
    } catch {
      throw new PostsApiError(
        'Invalid JSON response',
        response.status,
        'INVALID_RESPONSE',
      );
    }
  }

  async function refreshList(): Promise<PostsListResponse> {
    const existing = inflight.get(LIST_KEY);
    if (existing) {
      return existing as Promise<PostsListResponse>;
    }

    const task = (async () => {
      const { body } = await requestJson(baseUrl);
      const payload = body as Partial<PostsListResponse> | null;
      if (!payload || !Array.isArray(payload.posts)) {
        throw new PostsApiError(
          'Invalid posts response',
          200,
          'INVALID_RESPONSE',
        );
      }

      const data: PostsListResponse = { posts: payload.posts as BlogPost[] };
      writeEntry(LIST_KEY, data);
      notify();
      return data;
    })();

    inflight.set(LIST_KEY, task);

    try {
      return await task;
    } finally {
      if (inflight.get(LIST_KEY) === task) {
        inflight.delete(LIST_KEY);
      }
    }
  }

  async function refreshPost(
    slug: string,
    key: string,
  ): Promise<BlogPost | null> {
    const existing = inflight.get(key);
    if (existing) {
      return existing as Promise<BlogPost | null>;
    }

    const task = (async () => {
      const { response, body } = await requestJson(
        `${baseUrl}?slug=${encodeURIComponent(slug)}`,
      );

      if (response.status === 404) {
        removeEntry(key);
        notify();
        return null;
      }

      const post = body as Partial<BlogPost> | null;
      if (!post || typeof post.slug !== 'string') {
        throw new PostsApiError(
          'Invalid post response',
          response.status,
          'INVALID_RESPONSE',
        );
      }

      writeEntry(key, post);
      notify();
      return post as BlogPost;
    })();

    inflight.set(key, task);

    try {
      return await task;
    } finally {
      if (inflight.get(key) === task) {
        inflight.delete(key);
      }
    }
  }

  async function list(
    listOptions: ListPostsOptions = {},
  ): Promise<PostsListResponse> {
    if (listOptions.forceRefresh) {
      try {
        return await refreshList();
      } catch (error) {
        const fallback = readEntry<PostsListResponse>(LIST_KEY);
        if (fallback) {
          return fallback.data;
        }
        throw error;
      }
    }

    const cached = readEntry<PostsListResponse>(LIST_KEY);
    if (!cached) {
      return refreshList();
    }

    if (now() - cached.storedAt < ttlMs) {
      return cached.data;
    }

    void refreshList().catch(() => cached.data);
    return cached.data;
  }

  async function getBySlug(slug: string): Promise<BlogPost | null> {
    const trimmed = slug.trim();
    if (!trimmed) {
      return null;
    }

    const key = postKey(trimmed);
    const cached = readEntry<BlogPost>(key);
    if (!cached) {
      return refreshPost(trimmed, key);
    }

    if (now() - cached.storedAt < ttlMs) {
      return cached.data;
    }

    void refreshPost(trimmed, key).catch(() => cached.data);
    return cached.data;
  }

  function subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }

  function invalidate(): void {
    memory.clear();

    if (storage) {
      try {
        const keys: string[] = [];
        for (let index = 0; index < storage.length; index += 1) {
          const key = storage.key(index);
          if (key?.startsWith(CACHE_PREFIX)) {
            keys.push(key);
          }
        }
        for (const key of keys) {
          storage.removeItem(key);
        }
      } catch {
        // Ignore storage failures; the in-memory cache is already cleared.
      }
    }

    notify();
  }

  return { list, getBySlug, subscribe, invalidate };
}

export const postsApi = createPostsApi();
