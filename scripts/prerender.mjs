/**
 * Post-build prerender: serves ./dist, renders public routes in headless
 * Chromium (puppeteer) and writes the resulting HTML to dist/<route>/index.html
 * so crawlers see real content. Never fails the build: on any error the
 * regular SPA output in dist/ is left untouched.
 *
 * The process is always force-exited with code 0 (and has a hard global
 * deadline) so a failed Chromium launch or a hung page can never keep the
 * local HTTP server alive and stall the Vercel build.
 */
import http from 'node:http';
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DIST = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist');
const BLOG_POSTS_PATH = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'src', 'data', 'blogPosts.ts');
const STATIC_ROUTES = [
    '/', '/about', '/team', '/careers', '/impact', '/esg', '/technology', '/whatsapp',
    '/pollination-services', '/precision-pollination', '/partners',
    '/in-land-pollination', '/crops-we-pollinate', '/pollination-request', '/honey', '/shop', '/blogs',
    '/contact', '/traceability', '/diseases', '/media', '/panda-miti', '/privacy', '/terms',
    // Programmatic SEO Hubs (PRD_SEO_02)
    '/crops/mangoes', '/crops/avocados', '/crops/citrus', '/crops/sunflower', '/crops/maize',
    '/crops/beans', '/crops/tomatoes', '/crops/onions', '/crops/sisal', '/crops/vegetables',
    '/diseases/varroa-destructor', '/diseases/american-foulbrood', '/diseases/european-foulbrood',
    '/diseases/chalkbrood', '/diseases/stonebrood', '/diseases/nosema-ceranae',
    '/diseases/small-hive-beetle', '/diseases/wax-moth', '/diseases/deformed-wing-virus', '/diseases/sacbrood-virus',
];

async function resolveAllRoutes() {
    if (process.env.PRERENDER_ROUTES) {
        return process.env.PRERENDER_ROUTES.split(',').map((r) => r.trim()).filter(Boolean);
    }
    const routes = [...STATIC_ROUTES];
    try {
        const raw = await fs.readFile(BLOG_POSTS_PATH, 'utf8');
        const matches = raw.matchAll(/slug:\s*["']([a-z0-9-]+)["']/g);
        const seen = new Set(routes);
        for (const m of matches) {
            const blogRoute = `/blogs/${m[1]}`;
            if (!seen.has(blogRoute)) {
                seen.add(blogRoute);
                routes.push(blogRoute);
            }
        }
    } catch (e) {
        console.warn('[prerender] could not read blog slugs, using static routes only:', e.message);
    }
    return routes;
}
const MIME = {
    '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
    '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.svg': 'image/svg+xml',
    '.webp': 'image/webp', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.woff': 'font/woff',
};
const GLOBAL_DEADLINE_MS = 5 * 60 * 1000;
const LAUNCH_TIMEOUT_MS = 30000;
const STRICT = process.env.PRERENDER_STRICT === '1' || process.argv.includes('--strict');

// Hard stop: whatever happens, never block the build for more than the deadline.
const deadline = setTimeout(() => {
    console.warn('[prerender] global deadline reached, keeping output written so far.');
    process.exit(STRICT ? 1 : 0);
}, GLOBAL_DEADLINE_MS);
deadline.unref();

function findSystemChromium() {
    const candidates =
        process.platform === 'win32'
            ? [
                'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
                'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
                'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
                'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
            ]
            : process.platform === 'darwin'
                ? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome']
                : ['/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/google-chrome'];
    return candidates.find((p) => existsSync(p));
}

async function launchBrowser(puppeteer) {
    if (process.platform === 'linux' && (process.env.VERCEL || process.env.AWS_EXECUTION_ENV)) {
        const chromium = (await import('@sparticuz/chromium')).default;
        chromium.setGraphicsMode = false;
        return puppeteer.launch({
            args: [...chromium.args, '--disable-dev-shm-usage'],
            executablePath: await chromium.executablePath(),
            headless: 'shell',
            timeout: LAUNCH_TIMEOUT_MS,
        });
    }

    const launchOpts = {
        headless: true,
        timeout: LAUNCH_TIMEOUT_MS,
        args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
    };
    try {
        return await puppeteer.launch(launchOpts);
    } catch (err) {
        const systemExe = findSystemChromium();
        if (!systemExe) throw err;
        return puppeteer.launch({ ...launchOpts, executablePath: systemExe });
    }
}

/**
 * Minify HTML string safely without corrupting <script>, <style>, <pre>, <code>, or <textarea>.
 */
function minifyHtmlString(html) {
    const preserved = [];
    const masked = html.replace(/<(script|style|pre|code|textarea)\b[^>]*>[\s\S]*?<\/\1>/gi, (match, tag) => {
        let content = match;
        if (tag.toLowerCase() === 'script' && /type=["']application\/ld\+json["']/i.test(match)) {
            content = match.replace(/(<script\b[^>]*>)([\s\S]*?)(<\/script>)/i, (_, open, body, close) => {
                try {
                    return open + JSON.stringify(JSON.parse(body)) + close;
                } catch {
                    return match;
                }
            });
        }
        const key = `\u0000KEEP_${preserved.length}\u0000`;
        preserved.push(content);
        return key;
    });

    const compact = masked
        .replace(/<!--[\s\S]*?-->/g, '')
        .replace(/>\s+</g, '><')
        .replace(/\s{2,}/g, ' ')
        .trim();

    return compact.replace(/\u0000KEEP_(\d+)\u0000/g, (_, idx) => preserved[Number(idx)]);
}

async function main() {
    // Always preserve a non-indexable SPA shell as dist/app.html
    // (used by vercel.json for private/auth/dashboard routes and catch-all fallback so
    // unknown or private URLs are never indexed as soft-404 homepage duplicates).
    const shell = await fs.readFile(path.join(DIST, 'index.html'));
    const appShellHtml = shell
        .toString('utf8')
        .replace(/<meta\s+name=["']robots["'][^>]*>/i, '<meta name="robots" content="noindex, nofollow" />')
        .replace(/<link\s+rel=["']canonical["'][^>]*>/i, '');
    await fs.writeFile(path.join(DIST, 'app.html'), appShellHtml, 'utf8');

    if (process.env.SKIP_PRERENDER === '1' || process.env.VERCEL_ENV === 'preview') {
        console.log(`[prerender] Skipping (${process.env.VERCEL_ENV === 'preview' ? 'Vercel preview' : 'SKIP_PRERENDER=1'}).`);
        return;
    }

    let puppeteer;
    try {
        puppeteer = (await import('puppeteer')).default;
    } catch {
        if (STRICT) {
            console.error('[prerender] STRICT mode failed: puppeteer is not available.');
            process.exitCode = 1;
            return;
        }
        console.warn('[prerender] puppeteer not available, skipping.');
        return;
    }

    // Always serve the original SPA shell, even after pages are written.

    const server = http.createServer(async (req, res) => {
        const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
        const file = path.join(DIST, urlPath);
        try {
            if (!file.startsWith(DIST)) throw new Error('outside dist');
            const stat = await fs.stat(file);
            if (!stat.isFile()) throw new Error('not a file');
            res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
            res.end(await fs.readFile(file));
        } catch {
            res.writeHead(200, { 'Content-Type': 'text/html' });
            res.end(shell);
        }
    });

    let browser;
    try {
        await new Promise((r) => server.listen(0, '127.0.0.1', r));
        const base = `http://127.0.0.1:${server.address().port}`;

        browser = await launchBrowser(puppeteer);

        const routes = await resolveAllRoutes();
        const concurrency = Math.max(1, Math.min(8, Number(process.env.PRERENDER_CONCURRENCY) || 4));
        let nextIdx = 0;
        let ok = 0;

        async function prerenderRoute(route) {
            const page = await browser.newPage();
            try {
                await page.setRequestInterception(true);
                page.on('request', (req) => {
                    const url = req.url();
                    if (url.startsWith(base) || url.startsWith('data:') || url.startsWith('blob:')) {
                        req.continue();
                    } else {
                        req.abort('blockedbyclient');
                    }
                });
                await page.goto(base + route, { waitUntil: 'domcontentloaded', timeout: 20000 });
                // Wait until the splash is gone, SEO tags are updated, and the app has rendered real content.
                await page.waitForFunction(
                    () =>
                        !document.getElementById('splash') &&
                        document.documentElement.getAttribute('data-seo-ready') === '1' &&
                        document.body.innerText.trim().split(/\s+/).length > 50,
                    { timeout: 20000 },
                );
                // Clean runtime-only bloat before capturing the static SEO snapshot.
                // Safe because React mounts with createRoot() (full replace) rather than hydrateRoot().
                const rawHtml = await page.evaluate(() => {
                    // 1. Remove runtime-injected library <style> blocks (e.g. Sonner's ~15KB toast CSS),
                    //    splash styles, and boot inline style (already in external index.css).
                    document.querySelectorAll('style').forEach((st) => {
                        const txt = st.textContent || '';
                        if (
                            st.id === 'splash-style' ||
                            st.id === 'beeyield-boot-style' ||
                            txt.includes('[data-sonner-toaster]') ||
                            txt.includes('data-sonner-toast')
                        ) {
                            st.remove();
                        }
                    });
                    // 1b. Remove Vite runtime-injected lazy chunk modulepreload hints (keep only build-time vendor preloads).
                    document.querySelectorAll('link[rel="modulepreload"][as="script"]').forEach((el) => el.remove());
                    // 2. Remove empty runtime notification/toast regions (React mounts them fresh)
                    document.querySelectorAll('[data-sonner-toaster], [role="region"][aria-label*="Notifications"]').forEach((el) => {
                        if (!el.textContent || !el.textContent.trim()) {
                            el.remove();
                        }
                    });
                    // 3. Remove Framer Motion initial-hidden inline styles so below-the-fold SSR content is visible
                    document.querySelectorAll('[style]').forEach((el) => {
                        const s = el.getAttribute('style') || '';
                        if (/opacity:\s*0\b/.test(s) || /translate[XY3D]+\(/.test(s) || /^will-change:/.test(s.trim())) {
                            el.removeAttribute('style');
                        }
                    });
                    // 4. Compact & deduplicate inline <svg> icons via an HTML5 <symbol>/<use> sprite.
                    //    Strips redundant HTML5 xmlns + Lucide defaults (defined once in src/index.css)
                    //    and unused per-icon lucide-* marker classes.
                    const svgs = Array.from(document.querySelectorAll('svg'));
                    const counts = new Map();
                    for (const svg of svgs) {
                        svg.removeAttribute('xmlns');
                        const cls = svg.getAttribute('class') || '';
                        if (/\blucide\b/.test(cls)) {
                            const cleanedCls = cls.replace(/\blucide-[a-z0-9-]+\b/gi, '').replace(/\s{2,}/g, ' ').trim();
                            if (cleanedCls) svg.setAttribute('class', cleanedCls);
                            if (svg.getAttribute('fill') === 'none') svg.removeAttribute('fill');
                            if (svg.getAttribute('stroke') === 'currentColor') svg.removeAttribute('stroke');
                            if (svg.getAttribute('stroke-width') === '2') svg.removeAttribute('stroke-width');
                            if (svg.getAttribute('stroke-linecap') === 'round') svg.removeAttribute('stroke-linecap');
                            if (svg.getAttribute('stroke-linejoin') === 'round') svg.removeAttribute('stroke-linejoin');
                            if (svg.getAttribute('width') === '24' && svg.getAttribute('height') === '24') {
                                svg.removeAttribute('width');
                                svg.removeAttribute('height');
                            }
                        }
                        const key = (svg.getAttribute('viewBox') || '') + '|' + svg.innerHTML;
                        counts.set(key, (counts.get(key) || 0) + 1);
                    }
                    const symbolMap = new Map();
                    const defs = [];
                    let symIdx = 0;
                    for (const svg of svgs) {
                        const vb = svg.getAttribute('viewBox') || '';
                        const inner = svg.innerHTML;
                        const key = vb + '|' + inner;
                        if ((counts.get(key) || 0) >= 2 && inner.length > 40) {
                            let id = symbolMap.get(key);
                            if (!id) {
                                id = '_i' + symIdx++;
                                symbolMap.set(key, id);
                                defs.push(`<symbol id="${id}"${vb ? ` viewBox="${vb}"` : ''}>${inner}</symbol>`);
                            }
                            svg.innerHTML = `<use href="#${id}"/>`;
                        }
                    }
                    if (defs.length > 0) {
                        const sprite = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
                        sprite.setAttribute('hidden', '');
                        sprite.setAttribute('aria-hidden', 'true');
                        sprite.innerHTML = `<defs>${defs.join('')}</defs>`;
                        document.body.prepend(sprite);
                    }
                    return '<!DOCTYPE html>' + document.documentElement.outerHTML;
                });
                const html = minifyHtmlString(rawHtml);
                const out = route === '/' ? path.join(DIST, 'index.html') : path.join(DIST, route, 'index.html');
                await fs.mkdir(path.dirname(out), { recursive: true });
                await fs.writeFile(out, html);
                ok++;
                console.log(`[prerender] ${route} (${(html.length / 1024).toFixed(1)}KB)`);
            } catch (e) {
                console.warn(`[prerender] skipped ${route}: ${e.message}`);
            } finally {
                await page.close().catch(() => { });
            }
        }

        async function worker() {
            while (nextIdx < routes.length) {
                const route = routes[nextIdx++];
                await prerenderRoute(route);
            }
        }

        await Promise.all(Array.from({ length: Math.min(concurrency, routes.length) }, () => worker()));
        console.log(`[prerender] done: ${ok}/${routes.length} routes`);
        if (STRICT && ok < routes.length) {
            console.error(`[prerender] STRICT mode failed: only ${ok}/${routes.length} routes prerendered.`);
            process.exitCode = 1;
        }
    } finally {
        if (browser) await browser.close().catch(() => { });
        server.close();
        server.closeAllConnections?.();
    }
}

main()
    .catch((e) => {
        if (STRICT) {
            console.error('[prerender] STRICT mode failed:', e.message);
            process.exitCode = 1;
        } else {
            console.warn('[prerender] failed, keeping SPA output:', e.message);
        }
    })
    .finally(() => process.exit(process.exitCode ?? 0));
