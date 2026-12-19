/**
 * IndexNow URL Submission Script for BeeYield
 * Pushes sitemap URLs to Bing Webmaster Tools / IndexNow (feeds Bing, Copilot & ChatGPT Search).
 *
 * Usage:
 *   INDEXNOW_KEY=your-key node scripts/indexnow-ping.mjs
 *   node scripts/indexnow-ping.mjs --dry-run
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SITEMAP_PATH = path.join(ROOT, 'public', 'sitemap.xml');
const HOST = 'www.beeyield.com';
const ENDPOINT = 'https://api.indexnow.org/indexnow';

async function main() {
    const dryRun = process.argv.includes('--dry-run');
    const key = process.env.INDEXNOW_KEY || '';

    const xml = await fs.readFile(SITEMAP_PATH, 'utf8');
    const urlList = [...xml.matchAll(/<loc>(https:\/\/[^<]+)<\/loc>/g)].map((m) => m[1]);

    if (urlList.length === 0) {
        console.error('[indexnow] No URLs found in public/sitemap.xml');
        process.exit(1);
    }

    if (dryRun) {
        console.log(`[indexnow] DRY RUN: Would submit ${urlList.length} URLs to ${ENDPOINT}`);
        console.log(urlList.slice(0, 10).map((u) => `  - ${u}`).join('\n'));
        if (urlList.length > 10) console.log(`  ... and ${urlList.length - 10} more`);
        return;
    }

    if (!key) {
        console.error('[indexnow] Missing INDEXNOW_KEY env var. Also host public/<KEY>.txt containing the same key.');
        process.exit(1);
    }

    const payload = {
        host: HOST,
        key,
        keyLocation: `https://${HOST}/${key}.txt`,
        urlList,
    };

    const res = await fetch(ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
        body: JSON.stringify(payload),
    });

    if (!res.ok) {
        const body = await res.text().catch(() => '');
        console.error(`[indexnow] Failed (${res.status}): ${body}`);
        process.exit(1);
    }

    console.log(`[indexnow] Submitted ${urlList.length} URLs successfully (HTTP ${res.status}).`);
}

main().catch((err) => {
    console.error('[indexnow] Error:', err.message);
    process.exit(1);
});
