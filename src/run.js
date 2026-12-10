#!/usr/bin/env node
// Pipeline: fetch (free sources) → normalize → store → apply paid featured listings → publish.
//
//   node src/run.js                 fetch everything and rebuild the site
//   node src/run.js --publish-only  rebuild the site from data/jobs.json (no network)
import fs from "node:fs";
import { config } from "./config.js";
import { ATS } from "./sources/ats.js";
import { hackerNews, remoteOk } from "./sources/community.js";
import { loadJobs, loadState, saveState, mergeJobs, applyFeatured } from "./store.js";
import { makeJob, extractEmail, isNicheMatch } from "./normalize.js";
import { buildSite } from "./publish/site.js";
import { pushToAirtable, pushToWebhook } from "./publish/nocode.js";

const args = new Set(process.argv.slice(2));

// Run async tasks with limited concurrency (be polite to free APIs).
async function pool(items, limit, fn) {
  const out = [];
  let i = 0;
  await Promise.all(Array.from({ length: limit }, async () => {
    while (i < items.length) { const idx = i++; out[idx] = await fn(items[idx]); }
  }));
  return out;
}

async function unit(unitKey, label, fn) {
  try {
    const jobs = await fn();
    return { unit: unitKey, ok: true, jobs, label };
  } catch (err) {
    console.warn(`  ✗ ${label}: ${err.message}`);
    return { unit: unitKey, ok: false, jobs: [], label };
  }
}

const isAiRole = (j) => j.category === "ml" || j.category === "research" || isNicheMatch(j.title);

async function fetchAll() {
  const results = [];
  if (config.sources.includes("ats")) {
    const companies = JSON.parse(fs.readFileSync(config.companiesFile, "utf8"));
    const prefix = { greenhouse: "gh", ashby: "ab", lever: "lv" };
    results.push(...(await pool(companies, 6, (c) =>
      unit(`${prefix[c.source]}:${c.slug}`, c.name, async () => {
        const jobs = await ATS[c.source](c);
        // "aiOnly": big non-AI companies (e.g. Paytm) contribute only their AI/ML roles.
        return c.aiOnly ? jobs.filter(isAiRole) : jobs;
      }))));
  }
  if (config.sources.includes("hackernews")) results.push(await unit("hn", "Hacker News", hackerNews));
  if (config.sources.includes("remoteok")) results.push(await unit("rok", "Remote OK", remoteOk));
  if (config.sources.includes("x")) results.push(await unit("x", "X", fetchX));
  // Hand-picked founder posts from X (free, no API key). Always on when the file exists.
  if (fs.existsSync(config.xPostsFile)) results.push(await unit("xm", "Founder posts (X)", curatedXPosts));
  return results;
}

// data/x-posts.json: founder "I'm hiring" tweets added by hand. The file is the source of
// truth (remove an entry to take it down); posts older than MAX_AGE_DAYS are hidden.
function curatedXPosts(posts = JSON.parse(fs.readFileSync(config.xPostsFile, "utf8")), now = Date.now()) {
  const cutoff = now - config.communityMaxAgeDays * 86_400_000;
  return posts
    .filter((p) => p.tweet_id && p.handle && p.title && new Date(p.posted_at).getTime() >= cutoff)
    .map((p) => {
      const url = `https://x.com/${p.handle}/status/${p.tweet_id}`;
      return makeJob({
        id: `xm:${p.tweet_id}`, source: "x", company: p.company || `@${p.handle}`, title: p.title,
        location: p.location, remote: p.remote, salary: p.salary, apply_url: p.apply_url || url,
        source_url: url, contact_email: p.contact_email || null, contact_handle: `@${p.handle}`,
        posted_at: p.posted_at, category: p.category, tags: ["founder-post"], summary: p.summary,
      });
    });
}

// Optional paid source: X API + Claude (or keyword heuristic) extraction.
async function fetchX() {
  const { fetchFromX } = await import("./sources/x.js");
  const { extractJobs } = await import("./extract.js");
  const state = loadState();
  const posts = await fetchFromX({ sinceId: state.sinceId });
  const useAi = Boolean(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN);
  const extracted = await extractJobs(posts, { useAi });
  // Persist sinceId only after extraction succeeds so transient AI failures don't drop posts.
  if (posts.length) {
    const maxId = posts.map((p) => BigInt(p.id)).reduce((a, b) => (b > a ? b : a));
    saveState({ ...state, sinceId: maxId.toString() });
  }
  return extracted
    .filter((j) => j.is_hiring_post && j.confidence >= config.minConfidence)
    .map((j) => makeJob({
      id: `x:${j.id}`, source: "x", company: j.company || j.author?.name, title: j.role || "Open role",
      location: j.location, remote: j.remote, employment_type: j.employment_type, salary: j.salary,
      apply_url: j.apply_url, source_url: j.post_url,
      contact_email: extractEmail(j.text),
      contact_handle: j.author?.username ? `@${j.author.username}` : null,
      posted_at: j.posted_at, tags: j.tags, summary: j.text,
    }));
}

async function main() {
  let all, added = [];
  if (args.has("--publish-only")) {
    all = loadJobs();
  } else {
    console.log("Fetching…");
    const results = await fetchAll();
    const ok = results.filter((r) => r.ok);
    console.log(`  ${ok.length}/${results.length} sources OK, ${ok.reduce((n, r) => n + r.jobs.length, 0)} jobs fetched`);
    ({ all, added } = mergeJobs(loadJobs(), results));
    console.log(`Stored ${all.length} jobs (${added.length} new since last run)`);
  }

  const withFeatured = applyFeatured(all);
  const s = buildSite(withFeatured);
  console.log(`Site: ${s.pages} pages, ${s.jobs} jobs, ${s.companies} companies → ${config.siteDir}/`);

  if (added.length) {
    const a = await pushToAirtable(added);
    if (a) console.log(`Airtable: upserted ${a}`);
    const w = await pushToWebhook(added);
    if (w) console.log(`Webhook: sent ${w}`);
  }

  const missing = ["SITE_URL", "CONTACT_EMAIL", "POST_JOB_FORM_URL", "PAYMENT_URL", "NEWSLETTER_URL"].filter((k) => !process.env[k]);
  if (missing.length) console.log(`Tip: set ${missing.join(", ")} in .env to switch on the money features.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
