import { useEffect, useState } from 'react';
import { postsApi } from '../../../utils/api';
import { toBlogPostDataList } from '../../../utils/post_adapter';
import type { BlogPostData } from '../types';

export type PostsLoadStatus = 'loading' | 'ready' | 'error';

export interface UsePostsResult {
  posts: BlogPostData[];
  status: PostsLoadStatus;
}

export function usePosts(): UsePostsResult {
  const [posts, setPosts] = useState<BlogPostData[]>([]);
  const [status, setStatus] = useState<PostsLoadStatus>('loading');

  useEffect(() => {
    let cancelled = false;

    const load = async (): Promise<void> => {
      try {
        const data = await postsApi.list();
        if (cancelled) return;
        setPosts(toBlogPostDataList(data.posts));
        setStatus('ready');
      } catch {
        if (cancelled) return;
        setPosts([]);
        setStatus('error');
      }
    };

    void load();

    const unsubscribe = postsApi.subscribe(() => {
      void load();
    });

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, []);

  return { posts, status };
}
