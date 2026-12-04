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
import { makeJob, extractEmail } from "./normalize.js";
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

async function fetchAll() {
  const results = [];
  if (config.sources.includes("ats")) {
    const companies = JSON.parse(fs.readFileSync(config.companiesFile, "utf8"));
    const prefix = { greenhouse: "gh", ashby: "ab", lever: "lv" };
    results.push(...(await pool(companies, 6, (c) =>
      unit(`${prefix[c.source]}:${c.slug}`, c.name, () => ATS[c.source](c)))));
  }
  if (config.sources.includes("hackernews")) results.push(await unit("hn", "Hacker News", hackerNews));
  if (config.sources.includes("remoteok")) results.push(await unit("rok", "Remote OK", remoteOk));
  if (config.sources.includes("x")) results.push(await unit("x", "X", fetchX));
  return results;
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
