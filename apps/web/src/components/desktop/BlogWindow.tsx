import { useState } from 'react';
import type { BlogPostData } from './types';
import type { PostsLoadStatus } from './hooks/usePosts';

interface BlogWindowProps {
  posts: BlogPostData[];
  status: PostsLoadStatus;
  onOpenPost: (post: BlogPostData) => void;
}

export default function BlogWindow({
  posts,
  status,
  onOpenPost,
}: BlogWindowProps) {
  const [query, setQuery] = useState('');
  const normalizedQuery = query.trim().toLowerCase();

  const visiblePosts = normalizedQuery
    ? posts.filter((post) =>
        `${post.title} ${post.description} ${post.id}`
          .toLowerCase()
          .includes(normalizedQuery),
      )
    : posts;

  return (
    <div className="flex flex-col h-full bg-[var(--cin-bg-base)] text-[var(--cin-fg-base)] overflow-hidden">
      <div className="p-3 border-b border-[var(--cin-separator)] bg-[var(--cin-bg-surface)] flex items-center justify-between gap-4 flex-shrink-0">
        <div className="flex items-center gap-2">
          <span className="text-xl">📚</span>
          <span className="text-sm font-bold">Explorador de Artigos</span>
          <span className="cin-badge">{visiblePosts.length} artigos</span>
        </div>

        <div className="cin-search-box max-w-xs w-full">
          <span className="cin-search-icon">🔍</span>
          <input
            type="text"
            className="cin-input"
            placeholder="Filtrar artigos..."
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-4 md:p-6">
        {status === 'loading' && (
          <p className="text-center py-12 text-sm text-[var(--cin-fg-dim)]">
            Carregando artigos...
          </p>
        )}

        {status === 'error' && (
          <p className="text-center py-12 text-sm text-[var(--cin-fg-dim)]">
            Não foi possível carregar os artigos.
          </p>
        )}

        {status === 'ready' && posts.length === 0 && (
          <p className="text-center py-12 text-sm text-[var(--cin-fg-dim)]">
            Nenhum artigo publicado ainda.
          </p>
        )}

        {status === 'ready' && posts.length > 0 && visiblePosts.length === 0 && (
          <p className="text-center py-12 text-sm text-[var(--cin-fg-dim)]">
            Nenhum artigo encontrado para "{query}".
          </p>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {visiblePosts.map((post) => (
            <button
              key={post.id}
              type="button"
              onClick={() => onOpenPost(post)}
              className="cin-box p-4 flex flex-col justify-between cursor-pointer hover:border-[var(--cin-accent)] transition-all hover:-translate-y-1 hover:shadow-md bg-[var(--cin-bg-surface)] rounded-lg group text-left"
            >
              <div>
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className="cin-badge">{post.pubDate}</span>
                  <span className="text-xs text-[var(--cin-fg-dim)] font-mono">
                    {post.id}
                  </span>
                </div>
                <h3 className="text-base font-bold text-[var(--cin-fg-base)] group-hover:text-[var(--cin-accent)] transition-colors line-clamp-2 mb-2">
                  {post.title}
                </h3>
                <p className="text-xs text-[var(--cin-fg-dim)] line-clamp-3 leading-relaxed m-0">
                  {post.description}
                </p>
              </div>

              <div className="mt-4 pt-3 border-t border-[var(--cin-separator)] flex items-center justify-between">
                <span className="text-xs font-bold text-[var(--cin-accent)]">
                  Abrir janela do artigo &rarr;
                </span>
                <span className="text-xs text-[var(--cin-fg-subtle)]">
                  Document Viewer
                </span>
              </div>
            </button>
          ))}
        </div>
      </div>

      <div className="cin-window-statusbar flex-shrink-0 text-xs px-3 py-1 bg-[var(--cin-bg-surface)] border-t border-[var(--cin-separator)] text-[var(--cin-fg-dim)] flex justify-between">
        <span>Total: {posts.length} artigos carregados</span>
        <span>Clique em qualquer artigo para abrir em uma janela separada</span>
      </div>
    </div>
  );
}
