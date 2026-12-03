import type { BlogPost } from '@blog/shared';
import type { BlogPostData } from '../components/desktop/types';
import { formatPostDate } from './blog_helpers';

export function toBlogPostData(post: BlogPost): BlogPostData {
  return {
    id: post.slug,
    title: post.title,
    description: post.summary,
    pubDate: formatPostDate(post.publishedAt),
  };
}

export function toBlogPostDataList(posts: BlogPost[]): BlogPostData[] {
  return posts.map(toBlogPostData);
}
