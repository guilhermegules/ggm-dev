import type { PageObjectResponse } from '@notionhq/client/build/src/api-endpoints';
import type { BlogPost, PostsListResponse } from '@blog/shared';
import { isFullPage, mapPageToBlogPost } from './notion_mapper.js';

export interface NotionPostGateway {
  listPublishedPages(
    databaseId: string,
  ): Promise<Array<PageObjectResponse | { id: string; object: string }>>;
  findPublishedPageBySlug(
    databaseId: string,
    slug: string,
  ): Promise<PageObjectResponse | null>;
  renderPageMarkdown(pageId: string): Promise<string>;
}

export interface HttpRequestLike {
  method: string;
  query: Record<string, unknown>;
}

export interface HttpResponseLike {
  set(header: string, value: string): unknown;
  status(code: number): { json(body: unknown): unknown };
}

export class PostService {
  private readonly databaseId: string;

  constructor(
    private readonly gateway: NotionPostGateway,
    databaseId: string,
  ) {
    const normalizedDatabaseId = databaseId.trim();
    if (!normalizedDatabaseId) {
      throw new Error(
        'Missing required environment variable: NOTION_DATABASE_ID',
      );
    }
    this.databaseId = normalizedDatabaseId;
  }

  async listPublishedPosts(): Promise<PostsListResponse> {
    const pages = await this.gateway.listPublishedPages(this.databaseId);
    const posts = pages
      .filter(isFullPage)
      .map((page) => mapPageToBlogPost(page));
    return { posts };
  }

  async getPublishedPostBySlug(slug: string): Promise<BlogPost | null> {
    const page = await this.gateway.findPublishedPageBySlug(
      this.databaseId,
      slug,
    );
    if (!page) {
      return null;
    }

    const content = await this.gateway.renderPageMarkdown(page.id);
    return mapPageToBlogPost(page, content);
  }
}

export async function handleGetPostsRequest(
  req: HttpRequestLike,
  res: HttpResponseLike,
  postService: PostService | (() => PostService),
): Promise<void> {
  if (req.method !== 'GET') {
    res.status(405).json({
      error: 'METHOD_NOT_ALLOWED',
      message: 'Only GET requests are allowed.',
    });
    return;
  }

  res.set(
    'Cache-Control',
    'public, max-age=300, s-maxage=600, stale-while-revalidate=86400',
  );

  try {
    const resolvedService =
      typeof postService === 'function' ? postService() : postService;
    const slugParam =
      typeof req.query.slug === 'string' ? req.query.slug.trim() : '';

    if (slugParam) {
      const post = await resolvedService.getPublishedPostBySlug(slugParam);
      if (!post) {
        res.status(404).json({
          error: 'NOT_FOUND',
          message: `Post with slug "${slugParam}" not found.`,
        });
        return;
      }

      res.status(200).json(post);
      return;
    }

    const payload = await resolvedService.listPublishedPosts();
    res.status(200).json(payload);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Unexpected Notion API error.';
    res.status(500).json({
      error: 'INTERNAL_SERVER_ERROR',
      message,
    });
  }
}
