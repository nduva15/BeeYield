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
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DIST = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist');
const BLOG_POSTS_PATH = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'src', 'data', 'blogPosts.ts');
const STATIC_ROUTES = [
    '/', '/about', '/our-story', '/team', '/careers', '/impact', '/esg', '/technology', '/tools',
    '/pollination-services', '/precision-pollination', '/pollination-solutions', '/partners',
    '/in-land-pollination', '/crops-we-pollinate', '/pollination-request', '/honey', '/shop', '/blogs',
    '/contact', '/traceability', '/verify', '/diseases', '/media', '/panda-miti', '/privacy', '/terms',
    // Programmatic SEO Hubs (PRD_SEO_02)
    '/crops/mangoes', '/crops/avocados', '/crops/citrus', '/crops/sunflower', '/crops/maize',
    '/crops/beans', '/crops/tomatoes', '/crops/onions', '/crops/sisal', '/crops/vegetables',
    '/diseases/varroa-destructor', '/diseases/american-foulbrood', '/diseases/european-foulbrood',
    '/diseases/chalkbrood', '/diseases/stonebrood', '/diseases/nosema-ceranae',
    '/diseases/small-hive-beetle', '/diseases/wax-moth', '/diseases/deformed-wing-virus', '/diseases/sacbrood-virus',
];

async function resolveAllRoutes() {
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
const STRICT = process.env.PRERENDER_STRICT === '1';

// Hard stop: whatever happens, never block the build for more than the deadline.
const deadline = setTimeout(() => {
    console.warn('[prerender] global deadline reached, keeping output written so far.');
    process.exit(STRICT ? 1 : 0);
}, GLOBAL_DEADLINE_MS);
deadline.unref();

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

    return puppeteer.launch({
        headless: true,
        timeout: LAUNCH_TIMEOUT_MS,
        args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
    });
}

async function main() {
    // Always preserve the clean non-prerendered SPA shell as dist/app.html
    // (used by vercel.json for dashboard/auth routes even on preview deploys).
    const shell = await fs.readFile(path.join(DIST, 'index.html'));
    await fs.writeFile(path.join(DIST, 'app.html'), shell);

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
        let ok = 0;
        for (const route of routes) {
            const page = await browser.newPage();
            try {
                await page.goto(base + route, { waitUntil: 'networkidle2', timeout: 20000 });
                // Wait until the splash is gone, SEO tags are updated, and the app has rendered real content.
                await page.waitForFunction(
                    () =>
                        !document.getElementById('splash') &&
                        document.documentElement.getAttribute('data-seo-ready') === '1' &&
                        document.body.innerText.trim().split(/\s+/).length > 50,
                    { timeout: 10000 },
                );
                const html = '<!DOCTYPE html>' + (await page.evaluate(() => document.documentElement.outerHTML));
                const out = route === '/' ? path.join(DIST, 'index.html') : path.join(DIST, route, 'index.html');
                await fs.mkdir(path.dirname(out), { recursive: true });
                await fs.writeFile(out, html);
                ok++;
                console.log(`[prerender] ${route}`);
            } catch (e) {
                console.warn(`[prerender] skipped ${route}: ${e.message}`);
            } finally {
                await page.close().catch(() => { });
            }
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
