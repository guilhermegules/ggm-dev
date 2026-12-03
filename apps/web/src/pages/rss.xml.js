import rss from '@astrojs/rss';
import { SITE_TITLE, SITE_DESCRIPTION } from '../consts';
import { createPostsApi } from '../utils/api';

const API_BASE_URL =
  import.meta.env.API_BASE_URL ||
  'https://southamerica-east1-ggm-dev-blog.cloudfunctions.net/getPosts';

export async function GET(context) {
  let posts = [];

  try {
    const api = createPostsApi({
      baseUrl: API_BASE_URL,
      storage: null,
      ttlMs: 0,
      timeoutMs: 3000,
    });
    const data = await api.list({ forceRefresh: true });
    posts = data.posts;
  } catch (error) {
    console.warn(`[rss] Unable to load posts from getPosts: ${String(error)}`);
  }

  return rss({
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
    site: context.site,
    items: posts.map((post) => ({
      title: post.title,
      description: post.summary,
      link: `/blog/${encodeURIComponent(post.slug)}/`,
      ...(post.publishedAt ? { pubDate: new Date(post.publishedAt) } : {}),
    })),
  });
}
