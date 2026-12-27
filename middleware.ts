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
    '/vs/:path*',
  ],
};

const EXCLUDED_NEGOTIATION_PREFIXES = [
  '/api/',
  '/assets/',
  '/images/',
  '/_next/',
  '/.well-known/',
];

const FILE_EXTENSION_RE = /\.[a-z0-9]{1,8}$/i;

function prefersMarkdown(acceptHeader: string): boolean {
  if (!acceptHeader) return false;
  let mdQuality = -1;
  let htmlQuality = -1;

  for (const part of acceptHeader.split(',')) {
    const [rawType, ...params] = part.trim().toLowerCase().split(';');
    const mediaType = rawType.trim();
    if (mediaType !== 'text/markdown' && mediaType !== 'text/html') continue;

    let q = 1;
    for (const param of params) {
      const [key, val] = param.trim().split('=');
      if (key === 'q' && val !== undefined) {
        const parsed = Number.parseFloat(val);
        if (Number.isFinite(parsed)) {
          q = Math.max(0, Math.min(1, parsed));
        } else {
          q = 0;
        }
      }
    }

    if (mediaType === 'text/markdown' && q > mdQuality) mdQuality = q;
    if (mediaType === 'text/html' && q > htmlQuality) htmlQuality = q;
  }

  return mdQuality > 0 && mdQuality >= htmlQuality;
}

function resolveMarkdownTwinPath(pathname: string): string | null {
  const clean =
    pathname.length > 1 && pathname.endsWith('/')
      ? pathname.slice(0, -1)
      : pathname || '/';

  if (clean === '/') return '/index.md';
  if (isPrivateDisallowedPath(clean)) return null;

  const lower = clean.toLowerCase();
  if (EXCLUDED_NEGOTIATION_PREFIXES.some((prefix) => lower.startsWith(prefix))) {
    return null;
  }
  const lastSegment = clean.slice(clean.lastIndexOf('/') + 1);
  if (FILE_EXTENSION_RE.test(lastSegment)) return null;

  return `${clean}.md`;
}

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

  // RFC-friendly Accept: text/markdown content negotiation for AI crawlers/agents
  if (request.method === 'GET' || request.method === 'HEAD') {
    const accept = request.headers.get('accept') || '';
    if (prefersMarkdown(accept)) {
      const mdTwinPath = resolveMarkdownTwinPath(pathname);
      if (mdTwinPath) {
        const mdUrl = new URL(mdTwinPath, request.url);
        const upstream = await fetch(mdUrl, {
          method: request.method === 'HEAD' ? 'HEAD' : 'GET',
        });
        const upstreamType = (upstream.headers.get('content-type') || '').toLowerCase();
        if (upstream.ok && !upstreamType.includes('text/html')) {
          const headers = {
            'Content-Type': 'text/markdown; charset=utf-8',
            'Vary': 'Accept',
            'Link': LINK_HEADER,
            'Content-Signal': CONTENT_SIGNAL_POLICY,
            'Cache-Control': 'public, max-age=0, s-maxage=3600, stale-while-revalidate=86400',
            'X-Content-Type-Options': 'nosniff',
          };
          if (request.method === 'HEAD') {
            return new Response(null, { status: 200, headers });
          }
          const body = await upstream.text();
          return new Response(body, { status: 200, headers });
        }
      }
    }
  }

  return undefined;
}
