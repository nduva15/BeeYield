export const config = {
  matcher: '/',
};

const LINK_HEADER =
  '<https://www.beeyield.com/llms.txt>; rel="describedby"; type="text/plain", ' +
  '<https://www.beeyield.com/llms-full.txt>; rel="alternate"; type="text/plain", ' +
  '<https://www.beeyield.com/index.md>; rel="alternate"; type="text/markdown", ' +
  '<https://www.beeyield.com/.well-known/mcp/server-card.json>; rel="service-desc"; type="application/json"';

export default async function middleware(request: Request): Promise<Response | undefined> {
  const accept = (request.headers.get('accept') || '').toLowerCase();
  if (!accept.includes('text/markdown')) {
    return undefined;
  }

  const mdUrl = new URL('/index.md', request.url);
  const upstream = await fetch(mdUrl);
  if (!upstream.ok) {
    return undefined;
  }

  const body = await upstream.text();
  return new Response(body, {
    status: 200,
    headers: {
      'Content-Type': 'text/markdown; charset=utf-8',
      'Vary': 'Accept',
      'Link': LINK_HEADER,
      'Cache-Control': 'public, max-age=0, s-maxage=3600, stale-while-revalidate=86400',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
