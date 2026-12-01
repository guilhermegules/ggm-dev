import type { PageObjectResponse } from '@notionhq/client/build/src/api-endpoints';
import type { BlogPost } from '@blog/shared';

export function extractPlainText(
  prop: PageObjectResponse['properties'][string] | undefined,
  type: 'title' | 'rich_text',
): string {
  if (!prop || prop.type !== type) {
    return '';
  }

  const items = prop.type === 'title' ? prop.title : prop.rich_text;
  return items.map((item) => item.plain_text).join('');
}

export function isFullPage(
  result: PageObjectResponse | { id: string; object: string },
): result is PageObjectResponse {
  return result.object === 'page' && 'properties' in result;
}

export function mapPageToBlogPost(
  page: PageObjectResponse,
  content?: string,
): BlogPost {
  const props = page.properties;
  const post: BlogPost = {
    id: page.id,
    title: extractPlainText(props.Name, 'title'),
    slug: extractPlainText(props.Slug, 'rich_text'),
    summary: extractPlainText(props.Summary, 'rich_text'),
    publishedAt:
      props.PublishedAt?.type === 'date'
        ? (props.PublishedAt.date?.start ?? null)
        : null,
    tags:
      props.Tags?.type === 'multi_select'
        ? props.Tags.multi_select.map((t) => t.name)
        : [],
  };

  if (content !== undefined) {
    post.content = content;
  }

  return post;
}
