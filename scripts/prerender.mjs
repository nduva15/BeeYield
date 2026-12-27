/**
 * Post-build prerender: serves ./dist, renders public routes in headless
 * Chromium (puppeteer) and writes the resulting HTML to dist/<route>/index.html
 * so crawlers see real content. Never fails the build unless PRERENDER_STRICT=1
 * or --strict is set: on non-strict error the regular SPA output in dist/ is
 * left untouched.
 *
 * Dynamically resolves all routes from canonical STATIC_ROUTES + HTTP 200
 * crawler aliases (/verify, /pollination-solutions, excluding 308 redirects
 * /tools and /our-story) + blogPosts.ts + all 4 pSEO datasets (cropsPseo.ts,
 * diseasesPseo.ts, countiesPseo.ts, honeyFloralPseo.ts).
 */
import http from 'node:http';
import fs from 'node:fs/promises';
import { existsSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');

// Canonical static routes + HTTP 200 crawler alias (/verify).
// 301/308-redirect paths (/pollination-solutions, /tools, /ourstory, /our-story,
// /pandamiti, /commitment, /sdg, /learn) are intentionally excluded.
const STATIC_ROUTES = [
    '/', '/about', '/team', '/careers', '/impact', '/esg', '/technology', '/whatsapp',
    '/pollination-services', '/precision-pollination', '/partners',
    '/in-land-pollination', '/crops-we-pollinate', '/pollination-request', '/honey', '/shop', '/blogs',
    '/contact', '/traceability', '/verify', '/diseases', '/media', '/panda-miti', '/privacy', '/terms',
    '/is-beeyield-legit', '/is-precision-pollination-worth-it', '/does-pesticide-spraying-kill-rented-bees',
    '/is-beeyield-honey-pure-or-adulterated', '/is-bee-health-ai-accurate', '/is-it-safe-to-share-farm-data',
    '/cancel-and-refunds', '/security-and-data', '/reviews', '/status', '/research/methodology',
    '/do-bees-increase-mango-yield', '/how-many-hives-per-acre-do-i-need',
    '/are-rented-bees-dangerous-to-workers', '/how-much-does-precision-pollination-cost',
    '/how-to-tell-if-honey-is-pure-in-kenya', '/is-raw-honey-safe-for-babies',
    '/does-beekeeping-work-in-dry-areas', '/is-beeyield-ceba-ai-free',
    '/how-does-apisense-sensor-work', '/does-beeyield-ship-honey-outside-nairobi',
];

const moduleCache = new Map();

function resolveTsPath(basePath) {
    const candidates = [
        basePath,
        `${basePath}.ts`,
        `${basePath}.tsx`,
        `${basePath}.js`,
        `${basePath}.jsx`,
        path.join(basePath, 'index.ts'),
        path.join(basePath, 'index.tsx'),
    ];
    return candidates.find((p) => existsSync(p) && statSync(p).isFile());
}

async function bundleTsModule(relPath) {
    if (moduleCache.has(relPath)) return moduleCache.get(relPath);
    const entry = path.join(ROOT, relPath);
    const result = await build({
        entryPoints: [entry],
        bundle: true,
        write: false,
        format: 'esm',
        platform: 'node',
        target: 'es2022',
        logLevel: 'silent',
        plugins: [
            {
                name: 'beeyield-prerender-loader',
                setup(pluginBuild) {
                    pluginBuild.onResolve(
                        { filter: /\.(png|jpe?g|webp|svg|ico|woff2?|css)(\?.*)?$/i },
                        (args) => ({ path: args.path, namespace: 'asset-stub' }),
                    );
                    pluginBuild.onResolve(
                        { filter: /^(jspdf|html2canvas|qrcode|leaflet|recharts|framer-motion)$/ },
                        (args) => ({ path: args.path, namespace: 'browser-lib-stub' }),
                    );
                    pluginBuild.onResolve({ filter: /^@\// }, (args) => {
                        const sub = args.path.slice(2);
                        const resolved = resolveTsPath(path.join(ROOT, 'src', sub));
                        if (resolved) return { path: resolved };
                        return { path: args.path, namespace: 'missing-stub' };
                    });
                    pluginBuild.onLoad({ filter: /.*/, namespace: 'asset-stub' }, () => ({
                        contents: 'export default "/logo.png";',
                        loader: 'js',
                    }));
                    pluginBuild.onLoad({ filter: /.*/, namespace: 'browser-lib-stub' }, () => ({
                        contents: 'export default {};',
                        loader: 'js',
                    }));
                    pluginBuild.onLoad({ filter: /.*/, namespace: 'missing-stub' }, () => ({
                        contents: 'export default {};',
                        loader: 'js',
                    }));
                },
            },
        ],
    });
    const code = result.outputFiles[0].text;
    const dataUrl = `data:text/javascript;base64,${Buffer.from(code, 'utf8').toString('base64')}`;
    const mod = await import(dataUrl);
    moduleCache.set(relPath, mod);
    return mod;
}

async function resolveAllRoutes() {
    if (process.env.PRERENDER_ROUTES) {
        return process.env.PRERENDER_ROUTES.split(',').map((r) => r.trim()).filter(Boolean);
    }

    const routes = [...STATIC_ROUTES];
    const seen = new Set(routes);
    const pushRoute = (route) => {
        if (!seen.has(route)) {
            seen.add(route);
            routes.push(route);
        }
    };

    try {
        const [blogsMod, cropsMod, diseasesMod, countiesMod, honeyMod] = await Promise.all([
            bundleTsModule('src/data/blogPosts.ts'),
            bundleTsModule('src/data/pseo/cropsPseo.ts'),
            bundleTsModule('src/data/pseo/diseasesPseo.ts'),
            bundleTsModule('src/data/pseo/countiesPseo.ts'),
            bundleTsModule('src/data/pseo/honeyFloralPseo.ts'),
        ]);

        for (const crop of cropsMod.CROP_PSEO_PAGES || []) {
            if (crop?.slug && crop.indexable !== false) pushRoute(`/crops/${crop.slug}`);
        }
        for (const county of countiesMod.COUNTY_PSEO_PAGES || []) {
            if (county?.slug && county.indexable !== false) pushRoute(`/pollination/${county.slug}`);
        }
        for (const floral of honeyMod.FLORAL_HONEY_PSEO_PAGES || []) {
            if (floral?.slug && floral.indexable !== false) pushRoute(`/honey/${floral.slug}`);
        }
        for (const disease of diseasesMod.DISEASE_PSEO_PAGES || []) {
            if (disease?.slug && disease.indexable !== false) pushRoute(`/diseases/${disease.slug}`);
        }
        for (const post of blogsMod.BLOG_POSTS || []) {
            if (post?.slug) pushRoute(`/blogs/${post.slug}`);
        }
    } catch (e) {
        console.warn('[prerender] esbuild route loading fallback:', e.message);
        const fallbacks = [
            { file: 'src/data/pseo/cropsPseo.ts', prefix: '/crops/' },
            { file: 'src/data/pseo/countiesPseo.ts', prefix: '/pollination/' },
            { file: 'src/data/pseo/honeyFloralPseo.ts', prefix: '/honey/' },
            { file: 'src/data/pseo/diseasesPseo.ts', prefix: '/diseases/' },
            { file: 'src/data/blogPosts.ts', prefix: '/blogs/' },
        ];
        for (const fb of fallbacks) {
            try {
                const raw = await fs.readFile(path.join(ROOT, fb.file), 'utf8');
                for (const m of raw.matchAll(/slug:\s*["']([a-z0-9-]+)["']/g)) {
                    pushRoute(`${fb.prefix}${m[1]}`);
                }
            } catch {
                // ignore missing fallback
            }
        }
    }

    return routes;
}

const MIME = {
    '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
    '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.svg': 'image/svg+xml',
    '.webp': 'image/webp', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.woff': 'font/woff',
};
const GLOBAL_DEADLINE_MS = 8 * 60 * 1000;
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
        args: [
            '--no-sandbox',
            '--disable-setuid-sandbox',
            '--disable-dev-shm-usage',
            '--disable-background-timer-throttling',
            '--disable-backgrounding-occluded-windows',
            '--disable-renderer-backgrounding',
        ],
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
    const rawIndex = await fs.readFile(path.join(DIST, 'index.html'));
    const appHtmlPath = path.join(DIST, 'app.html');
    const isAlreadyPrerendered = rawIndex.toString('utf8').includes('data-seo-ready="1"');
    let shell;
    if (isAlreadyPrerendered && existsSync(appHtmlPath)) {
        // Re-running prerender without a fresh `vite build`: reuse the preserved SPA shell
        // so dist/app.html stays clean and routes never boot on top of prerendered `/` HTML.
        shell = await fs.readFile(appHtmlPath);
    } else {
        shell = rawIndex;
        const appShellHtml = shell
            .toString('utf8')
            .replace(/<meta\s+name=["']robots["'][^>]*>/i, '<meta name="robots" content="noindex, nofollow" />')
            .replace(/<link\s+rel=["']canonical["'][^>]*>/i, '');
        await fs.writeFile(appHtmlPath, appShellHtml, 'utf8');
    }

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
    // Cache static assets in memory so parallel tabs don't re-read dist/ from disk 66x.
    const fileCache = new Map();
    const server = http.createServer(async (req, res) => {
        const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
        const file = path.join(DIST, urlPath);
        try {
            if (!file.startsWith(DIST)) throw new Error('outside dist');
            let cached = fileCache.get(file);
            if (!cached) {
                const stat = await fs.stat(file);
                if (!stat.isFile()) throw new Error('not a file');
                cached = {
                    contentType: MIME[path.extname(file)] || 'application/octet-stream',
                    body: await fs.readFile(file),
                };
                fileCache.set(file, cached);
            }
            res.writeHead(200, { 'Content-Type': cached.contentType });
            res.end(cached.body);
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
        const concurrency = Math.max(1, Math.min(6, Number(process.env.PRERENDER_CONCURRENCY) || 3));
        const BLOCKED_RESOURCE_TYPES = new Set(['image', 'media', 'font']);
        let nextIdx = 0;
        let ok = 0;
        const failedRoutes = [];

        async function createWorkerPage() {
            const page = await browser.newPage();
            await page.setRequestInterception(true);
            page.on('request', (req) => {
                try {
                    const url = req.url();
                    const type = req.resourceType();
                    if (
                        (url.startsWith(base) || url.startsWith('data:') || url.startsWith('blob:')) &&
                        !BLOCKED_RESOURCE_TYPES.has(type)
                    ) {
                        req.continue().catch(() => {});
                    } else {
                        req.abort('blockedbyclient').catch(() => {});
                    }
                } catch {
                    // Request already handled
                }
            });
            return page;
        }

        async function prerenderWithPage(page, route) {
            await page.goto(base + route, { waitUntil: 'domcontentloaded', timeout: 20000 });
                // Wait until the splash is gone, SEO tags are updated, and the app has rendered real content.
                // Use interval polling (200ms) instead of default 'raf' so concurrent background tabs do not stall.
                await page.waitForFunction(
                    () =>
                        !document.getElementById('splash') &&
                        document.documentElement.getAttribute('data-seo-ready') === '1' &&
                        document.querySelectorAll('h1').length >= 1 &&
                        Boolean(document.querySelector('link[rel="canonical"]')?.getAttribute('href')) &&
                        document.body.innerText.trim().split(/\s+/).length > 50,
                    { polling: 200, timeout: 25000 },
                );
                // Clean runtime-only bloat before capturing the static SEO snapshot.
                // Safe because React mounts with createRoot() (full replace) rather than hydrateRoot().
                const { rawHtml, seoReady, h1Count, canonicalHref } = await page.evaluate((currentRoute) => {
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
                    // 5. Ensure <link rel="alternate" type="text/markdown"> points to this route's exact .md twin.
                    const canonicalValue = document.querySelector('link[rel="canonical"]')?.getAttribute('href') || '';
                    let mdPath = currentRoute;
                    try {
                        if (canonicalValue.startsWith('https://www.beeyield.com')) {
                            mdPath = new URL(canonicalValue).pathname;
                        }
                    } catch {
                        // keep currentRoute fallback
                    }
                    const trimmedMdPath = mdPath === '/' ? '' : mdPath.replace(/\/+$/, '');
                    const mdHref = `https://www.beeyield.com${trimmedMdPath ? `${trimmedMdPath}.md` : '/index.md'}`;
                    let mdLink = document.head.querySelector('link[rel="alternate"][type="text/markdown"]');
                    if (!mdLink) {
                        mdLink = document.createElement('link');
                        mdLink.setAttribute('rel', 'alternate');
                        mdLink.setAttribute('type', 'text/markdown');
                        document.head.appendChild(mdLink);
                    }
                    mdLink.setAttribute('href', mdHref);

                    return {
                        rawHtml: '<!DOCTYPE html>' + document.documentElement.outerHTML,
                        seoReady: document.documentElement.getAttribute('data-seo-ready'),
                        h1Count: document.querySelectorAll('h1').length,
                        canonicalHref: canonicalValue,
                    };
                }, route);

                if (seoReady !== '1' || h1Count < 1 || !canonicalHref.startsWith('https://www.beeyield.com')) {
                    throw new Error(
                        `SEO assertion failed (data-seo-ready=${seoReady}, h1Count=${h1Count}, canonical=${canonicalHref})`,
                    );
                }

                const html = minifyHtmlString(rawHtml);
                const out = route === '/' ? path.join(DIST, 'index.html') : path.join(DIST, route, 'index.html');
                await fs.mkdir(path.dirname(out), { recursive: true });
                await fs.writeFile(out, html);
                ok++;
                console.log(`[prerender] ${route} (${(html.length / 1024).toFixed(1)}KB)`);
        }

        // Create worker tabs sequentially to avoid concurrent CDP target creation races on Windows.
        const workerCount = Math.min(concurrency, routes.length);
        const workerPages = [];
        for (let i = 0; i < workerCount; i++) {
            workerPages.push(await createWorkerPage());
        }

        async function worker(workerIndex) {
            let page = workerPages[workerIndex];
            while (nextIdx < routes.length) {
                const route = routes[nextIdx++];
                try {
                    await prerenderWithPage(page, route);
                } catch (e) {
                    console.warn(`[prerender] retry queued ${route}: ${e.message}`);
                    failedRoutes.push(route);
                    await page.close().catch(() => {});
                    page = await createWorkerPage();
                    workerPages[workerIndex] = page;
                }
            }
        }

        await Promise.all(workerPages.map((_, idx) => worker(idx)));

        // Single clean sequential retry pass for any transient failure.
        if (failedRoutes.length > 0) {
            const retryPage = workerPages[0] || (await createWorkerPage());
            for (const route of failedRoutes) {
                try {
                    await prerenderWithPage(retryPage, route);
                } catch (e) {
                    console.warn(`[prerender] skipped ${route}: ${e.message}`);
                }
            }
        }

        for (const p of workerPages) {
            await p.close().catch(() => {});
        }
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
