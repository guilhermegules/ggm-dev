export interface BlogPost {
  id: string;
  title: string;
  slug: string;
  summary: string;
  publishedAt: string | null;
  tags: string[];
  content?: string;
}

export interface PostsListResponse {
  posts: BlogPost[];
}

export interface ApiErrorResponse {
  error: string;
  message: string;
}
