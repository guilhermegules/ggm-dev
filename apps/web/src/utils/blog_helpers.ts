export function extractSlugFromLocation(pathname: string, search: string): string {
  const querySlug = new URLSearchParams(search).get('slug')?.trim();
  if (querySlug) {
    return querySlug;
  }

  const segments = pathname.replace(/^\/+|\/+$/g, '').split('/');
  if (segments[0] === 'blog' && segments[1] && segments[1] !== 'post') {
    return decodeURIComponent(segments[1]);
  }

  return '';
}

export function formatPostDate(isoDate: string | null): string {
  if (!isoDate) {
    return 'Sem data';
  }

  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) {
    return isoDate;
  }

  return parsed.toLocaleDateString('pt-BR', {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
  });
}
