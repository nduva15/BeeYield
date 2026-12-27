import {
  CONTENT_SIGNAL_POLICY,
  classifyAiCrawlerUserAgent,
  isPrivateDisallowedPath,
} from './packages/api-contracts/src/admin-ai-traffic';

export const config = {
  matcher: [
    '/',
    '/llms.txt',
    '/llms-full.txt',
    '/index.md',
    '/pollination-services',
    '/precision-pollination',
    '/pollination/:path*',
    '/crops-we-pollinate',
    '/crops/:path*',
    '/diseases',
    '/diseases/:path*',
    '/honey',
    '/honey/:path*',
    '/blogs',
    '/blogs/:path*',
    '/technology',
    '/traceability',
    '/shop',
    '/about',
    '/impact',
    '/esg',
    '/panda-miti',
    '/partners',
    '/media',
    '/whatsapp',
  ],
};

const LINK_HEADER =
  '<https://www.beeyield.com/llms.txt>; rel="describedby"; type="text/plain", ' +
  '<https://www.beeyield.com/llms-full.txt>; rel="alternate"; type="text/plain", ' +
  '<https://www.beeyield.com/index.md>; rel="alternate"; type="text/markdown", ' +
  '<https://www.beeyield.com/.well-known/mcp/server-card.json>; rel="service-desc"; type="application/json"';

interface EdgeExecutionContext {
  waitUntil?: (promise: Promise<unknown>) => void;
}

function recordEdgeAiTelemetry(
  request: Request,
  payload: {
    event_kind: 'crawler_hit' | 'blocked_crawler';
    path: string;
    user_agent: string;
    http_status: number;
  },
  ctx?: EdgeExecutionContext
): void {
  const collectUrl = new URL('/api/v1/ai-traffic/collect', request.url);
  const work = fetch(collectUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ...payload,
      source: 'edge_middleware',
    }),
  }).catch(() => undefined);

  if (ctx?.waitUntil) {
    ctx.waitUntil(work);
  }
}

export default async function middleware(
  request: Request,
  ctx?: EdgeExecutionContext
): Promise<Response | undefined> {
  const url = new URL(request.url);
  const pathname = url.pathname || '/';
  const userAgent = request.headers.get('user-agent') || '';
  const bot = classifyAiCrawlerUserAgent(userAgent);

  // Enforce Bytespider block at Edge with telemetry logging
  if (bot && bot.policy === 'blocked') {
    recordEdgeAiTelemetry(
      request,
      {
        event_kind: 'blocked_crawler',
        path: pathname,
        user_agent: userAgent,
        http_status: 403,
      },
      ctx
    );
    return new Response('Forbidden: crawler disallowed by BeeYield robots.txt policy.', {
      status: 403,
      headers: {
        'Content-Type': 'text/plain; charset=utf-8',
        'X-Robots-Tag': 'noindex, nofollow',
        'Cache-Control': 'public, max-age=3600',
      },
    });
  }

  // Record invited AI crawler visits to public pages without adding latency
  if (bot && bot.policy === 'allowed' && !isPrivateDisallowedPath(pathname)) {
    recordEdgeAiTelemetry(
      request,
      {
        event_kind: 'crawler_hit',
        path: pathname,
        user_agent: userAgent,
        http_status: 200,
      },
      ctx
    );
  }

  // Preserve RFC-friendly Accept: text/markdown negotiation on homepage
  if (pathname === '/') {
    const accept = (request.headers.get('accept') || '').toLowerCase();
    if (accept.includes('text/markdown')) {
      const mdUrl = new URL('/index.md', request.url);
      const upstream = await fetch(mdUrl);
      if (upstream.ok) {
        const body = await upstream.text();
        return new Response(body, {
          status: 200,
          headers: {
            'Content-Type': 'text/markdown; charset=utf-8',
            'Vary': 'Accept',
            'Link': LINK_HEADER,
            'Content-Signal': CONTENT_SIGNAL_POLICY,
            'Cache-Control': 'public, max-age=0, s-maxage=3600, stale-while-revalidate=86400',
            'X-Content-Type-Options': 'nosniff',
          },
        });
      }
    }
  }

  return undefined;
}
