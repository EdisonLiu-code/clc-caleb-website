const portalOrigins = ['https://clc-dx04.pages.dev', 'https://clc-sr-portal.pages.dev'];

export function withEmbedHeaders(response, pagesOrigin) {
  const headers = new Headers(response.headers);
  const ancestors = ["'self'", ...new Set([...portalOrigins, ...[pagesOrigin].filter(Boolean)])];
  const policy = headers.get('Content-Security-Policy') || '';
  const directives = policy.split(';').map(value => value.trim())
    .filter(value => value && !/^frame-ancestors(?:\s|$)/i.test(value));
  directives.push('frame-ancestors ' + ancestors.join(' '));
  headers.set('Content-Security-Policy', directives.join('; '));
  headers.delete('X-Frame-Options');
  return new Response(response.body, {status: response.status, headers});
}

export function isPagesOrigin(origin, pagesOrigin) {
  return Boolean(origin && (origin === pagesOrigin || portalOrigins.includes(origin)));
}
