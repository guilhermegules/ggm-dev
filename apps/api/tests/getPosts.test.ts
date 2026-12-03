import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { PageObjectResponse } from '@notionhq/client/build/src/api-endpoints';
import {
  PostService,
  handleGetPostsRequest,
  type HttpResponseLike,
  type NotionPostGateway,
} from '../src/post_service.js';

interface MockResponseState extends HttpResponseLike {
  statusCode: number;
  headers: Record<string, string>;
  body: unknown;
}

function createMockResponse(): MockResponseState {
  const state: MockResponseState = {
    statusCode: 0,
    headers: {},
    body: undefined,
    set(header: string, value: string) {
      state.headers[header] = value;
      return state;
    },
    status(code: number) {
      state.statusCode = code;
      return {
        json(body: unknown) {
          state.body = body;
          return state;
        },
      };
    },
  };
  return state;
}

function createMockPage(
  id: string,
  title: string,
  slug: string,
  summary: string,
  publishedAt: string | null,
  tags: string[],
): PageObjectResponse {
  return {
    object: 'page',
    id,
    created_time: '2026-01-01T00:00:00.000Z',
    last_edited_time: '2026-01-01T00:00:00.000Z',
    created_by: { object: 'user', id: 'u1' },
    last_edited_by: { object: 'user', id: 'u1' },
    cover: null,
    icon: null,
    parent: { type: 'database_id', database_id: 'db1' },
    archived: false,
    in_trash: false,
    url: `https://www.notion.so/${id}`,
    public_url: null,
    properties: {
      Name: {
        id: 'title',
        type: 'title',
        title: [
          {
            type: 'text',
            text: { content: title, link: null },
            annotations: {
              bold: false,
              italic: false,
              strikethrough: false,
              underline: false,
              code: false,
              color: 'default',
            },
            plain_text: title,
            href: null,
          },
        ],
      },
      Slug: {
        id: 'slug',
        type: 'rich_text',
        rich_text: [
          {
            type: 'text',
            text: { content: slug, link: null },
            annotations: {
              bold: false,
              italic: false,
              strikethrough: false,
              underline: false,
              code: false,
              color: 'default',
            },
            plain_text: slug,
            href: null,
          },
        ],
      },
      Summary: {
        id: 'summary',
        type: 'rich_text',
        rich_text: [
          {
            type: 'text',
            text: { content: summary, link: null },
            annotations: {
              bold: false,
              italic: false,
              strikethrough: false,
              underline: false,
              code: false,
              color: 'default',
            },
            plain_text: summary,
            href: null,
          },
        ],
      },
      PublishedAt: {
        id: 'publishedAt',
        type: 'date',
        date: publishedAt ? { start: publishedAt, end: null, time_zone: null } : null,
      },
      Tags: {
        id: 'tags',
        type: 'multi_select',
        multi_select: tags.map((name, index) => ({
          id: `tag-${index}`,
          name,
          color: 'default',
        })),
      },
    },
  };
}

describe('handleGetPostsRequest', () => {
  it('returns 405 METHOD_NOT_ALLOWED for non-GET requests without querying Notion', async () => {
    let gatewayCalls = 0;
    const gateway: NotionPostGateway = {
      async listPublishedPages() {
        gatewayCalls += 1;
        return [];
      },
      async findPublishedPageBySlug() {
        gatewayCalls += 1;
        return null;
      },
      async renderPageMarkdown() {
        gatewayCalls += 1;
        return '';
      },
    };
    const service = new PostService(gateway, 'db-test');
    const req = { method: 'POST', query: {} };
    const res = createMockResponse();

    await handleGetPostsRequest(req, res, service);

    assert.equal(res.statusCode, 405);
    assert.deepEqual(res.body, {
      error: 'METHOD_NOT_ALLOWED',
      message: 'Only GET requests are allowed.',
    });
    assert.equal(gatewayCalls, 0);
  });

  it('returns 200 with Cache-Control and mapped posts without fetching block children on list query', async () => {
    let renderCalls = 0;
    const pages = [
      createMockPage('p1', 'First Post', 'first-post', 'Summary 1', '2026-02-01', ['ts']),
      createMockPage('p2', 'Second Post', 'second-post', 'Summary 2', '2026-01-15', ['node']),
    ];
    const gateway: NotionPostGateway = {
      async listPublishedPages() {
        return pages;
      },
      async findPublishedPageBySlug() {
        return null;
      },
      async renderPageMarkdown() {
        renderCalls += 1;
        throw new Error('renderPageMarkdown should not be called on list query');
      },
    };
    const service = new PostService(gateway, 'db-test');
    const req = { method: 'GET', query: {} };
    const res = createMockResponse();

    await handleGetPostsRequest(req, res, service);

    assert.equal(res.statusCode, 200);
    assert.equal(
      res.headers['Cache-Control'],
      'public, max-age=300, s-maxage=600, stale-while-revalidate=86400',
    );
    const body = res.body as { posts: Array<{ slug: string; content?: string }> };
    assert.equal(body.posts.length, 2);
    assert.equal(body.posts[0].slug, 'first-post');
    assert.equal(body.posts[0].content, undefined);
    assert.equal(body.posts[1].content, undefined);
    assert.equal(renderCalls, 0);
  });

  it('returns 404 NOT_FOUND when slug query matches no published page', async () => {
    const gateway: NotionPostGateway = {
      async listPublishedPages() {
        return [];
      },
      async findPublishedPageBySlug() {
        return null;
      },
      async renderPageMarkdown() {
        return '';
      },
    };
    const service = new PostService(gateway, 'db-test');
    const req = { method: 'GET', query: { slug: 'missing-slug' } };
    const res = createMockResponse();

    await handleGetPostsRequest(req, res, service);

    assert.equal(res.statusCode, 404);
    assert.deepEqual(res.body, {
      error: 'NOT_FOUND',
      message: 'Post with slug "missing-slug" not found.',
    });
  });

  it('returns 200 with converted markdown content when slug matches a published page', async () => {
    const page = createMockPage('p1', 'Hello', 'hello', 'Intro', '2026-02-10', ['blog']);
    const gateway: NotionPostGateway = {
      async listPublishedPages() {
        return [];
      },
      async findPublishedPageBySlug() {
        return page;
      },
      async renderPageMarkdown(pageId: string) {
        assert.equal(pageId, 'p1');
        return '# Hello\n\nBody';
      },
    };
    const service = new PostService(gateway, 'db-test');
    const req = { method: 'GET', query: { slug: 'hello' } };
    const res = createMockResponse();

    await handleGetPostsRequest(req, res, service);

    assert.equal(res.statusCode, 200);
    assert.equal(
      res.headers['Cache-Control'],
      'public, max-age=300, s-maxage=600, stale-while-revalidate=86400',
    );
    const body = res.body as { slug: string; content?: string };
    assert.equal(body.slug, 'hello');
    assert.equal(body.content, '# Hello\n\nBody');
  });

  it('returns 500 INTERNAL_SERVER_ERROR when Notion gateway throws', async () => {
    const gateway: NotionPostGateway = {
      async listPublishedPages() {
        throw new Error('Notion unavailable');
      },
      async findPublishedPageBySlug() {
        return null;
      },
      async renderPageMarkdown() {
        return '';
      },
    };
    const service = new PostService(gateway, 'db-test');
    const req = { method: 'GET', query: {} };
    const res = createMockResponse();

    await handleGetPostsRequest(req, res, service);

    assert.equal(res.statusCode, 500);
    assert.deepEqual(res.body, {
      error: 'INTERNAL_SERVER_ERROR',
      message: 'Notion unavailable',
    });
  });

  it('returns 500 INTERNAL_SERVER_ERROR when database ID is missing or blank without querying Notion', async () => {
    let gatewayCalls = 0;
    const gateway: NotionPostGateway = {
      async listPublishedPages() {
        gatewayCalls += 1;
        return [];
      },
      async findPublishedPageBySlug() {
        gatewayCalls += 1;
        return null;
      },
      async renderPageMarkdown() {
        gatewayCalls += 1;
        return '';
      },
    };
    const req = { method: 'GET', query: {} };
    const res = createMockResponse();

    await handleGetPostsRequest(req, res, () => new PostService(gateway, '   '));

    assert.equal(res.statusCode, 500);
    assert.deepEqual(res.body, {
      error: 'INTERNAL_SERVER_ERROR',
      message: 'Missing required environment variable: NOTION_DATABASE_ID',
    });
    assert.equal(gatewayCalls, 0);
  });
});
