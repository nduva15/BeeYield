import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function readUtf8(rel) {
  return fs.readFileSync(path.join(ROOT, rel), "utf8");
}

async function bundleTs(rel) {
  const res = await build({
    entryPoints: [path.join(ROOT, rel)],
    bundle: true,
    write: false,
    format: "esm",
    platform: "node",
    target: "es2022",
    logLevel: "silent",
  });
  const url = `data:text/javascript;base64,${Buffer.from(res.outputFiles[0].text, "utf8").toString("base64")}`;
  return import(url);
}

const REQUIRED_INVITED_BOTS = [
  "GPTBot",
  "OAI-SearchBot",
  "ChatGPT-User",
  "PerplexityBot",
  "ClaudeBot",
  "Claude-SearchBot",
  "Google-Extended",
  "Applebot-Extended",
  "DuckAssistBot",
  "MistralAI-User",
];

describe("Explicit AI Crawler Invitation (Content-Signal) & API Contract", () => {
  it("public/robots.txt declares Content-Signal (search=yes, ai-input=yes), allowlists all 10 AI bots, and blocks only Bytespider + private routes", () => {
    const robots = readUtf8("public/robots.txt");
    assert.match(
      robots,
      /^Content-Signal:\s*search=yes,\s*ai-input=yes(?:,\s*ai-train=yes)?\s*$/m,
      "robots.txt missing Content-Signal directive inviting search and ai-input"
    );

    for (const bot of REQUIRED_INVITED_BOTS) {
      assert.match(
        robots,
        new RegExp(`^User-agent:\\s*${bot.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*$`, "m"),
        `robots.txt missing explicit User-agent allowlist for ${bot}`
      );
    }

    assert.match(
      robots,
      /^User-agent:\s*Bytespider\s*\r?\nDisallow:\s*\/\s*$/m,
      "robots.txt must explicitly block Bytespider with Disallow: /"
    );

    for (const priv of ["/admin", "/ceba", "/api/", "/beeyield-dashboard", "/auth", "/checkout"]) {
      const matches = robots.match(
        new RegExp(`^Disallow:\\s*${priv.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*$`, "gm")
      );
      assert.ok(
        matches && matches.length >= 2,
        `robots.txt must disallow private route ${priv} in both * and named AI crawler groups (RFC 9309)`
      );
    }
  });

  it("vercel.json emits Content-Signal on /, markdown mirrors, /llms.txt, and /llms-full.txt", () => {
    const cfg = JSON.parse(readUtf8("vercel.json"));
    const bySource = new Map((cfg.headers || []).map((h) => [h.source, h.headers || []]));
    for (const src of ["/", "/(.*)\\.md", "/llms.txt", "/llms-full.txt"]) {
      const hdrs = bySource.get(src) || [];
      const cs = hdrs.find((h) => h.key.toLowerCase() === "content-signal");
      assert.ok(cs, `vercel.json missing Content-Signal header for ${src}`);
      assert.match(cs.value, /^search=yes,\s*ai-input=yes(?:,\s*ai-train=yes)?$/);
    }
  });

  it("packages/api-contracts/src/admin-ai-traffic.ts accurately classifies all 10 invited bots, Bytespider, AI referrers, and private routes", async () => {
    const mod = await bundleTs("packages/api-contracts/src/admin-ai-traffic.ts");
    assert.equal(mod.CONTENT_SIGNAL_POLICY, "search=yes, ai-input=yes, ai-train=yes");
    assert.deepEqual([...mod.INVITED_AI_CRAWLER_TOKENS], REQUIRED_INVITED_BOTS);
    assert.deepEqual([...mod.BLOCKED_AI_CRAWLER_TOKENS], ["Bytespider"]);

    // Specific-token priority: Claude-SearchBot must not match ClaudeBot
    const claudeSearch = mod.classifyAiCrawlerUserAgent("Mozilla/5.0 Claude-SearchBot/1.0");
    assert.equal(claudeSearch?.userAgentToken, "Claude-SearchBot");
    assert.equal(claudeSearch?.policy, "allowed");

    const mistral = mod.classifyAiCrawlerUserAgent("MistralAI-User/1.0");
    assert.equal(mistral?.policy, "allowed");

    const byte = mod.classifyAiCrawlerUserAgent("Mozilla/5.0 (compatible; Bytespider; spider-feedback@bytedance.com)");
    assert.equal(byte?.userAgentToken, "Bytespider");
    assert.equal(byte?.policy, "blocked");

    assert.equal(mod.classifyAiCrawlerUserAgent("Mozilla/5.0 Chrome/131.0"), null);

    // AI Referrer classification
    assert.equal(mod.classifyAiReferrer("https://chatgpt.com/c/123")?.engine, "ChatGPT");
    assert.equal(mod.classifyAiReferrer("https://www.perplexity.ai/search/abc")?.engine, "Perplexity");
    assert.equal(mod.classifyAiReferrer("https://claude.ai/chat/xyz")?.engine, "Claude");
    assert.equal(mod.classifyAiReferrer("https://gemini.google.com/app")?.engine, "Gemini");
    assert.equal(mod.classifyAiReferrer("https://chat.mistral.ai/chat")?.engine, "Le Chat");
    assert.equal(mod.classifyAiReferrer("https://www.google.com/search?q=honey"), null);

    // Private route filter
    assert.equal(mod.isPrivateDisallowedPath("/beeyield-dashboard"), true);
    assert.equal(mod.isPrivateDisallowedPath("/admin/ai-traffic"), true);
    assert.equal(mod.isPrivateDisallowedPath("/llms.txt"), false);
    assert.equal(mod.isPrivateDisallowedPath("/precision-pollination"), false);
  });
});
