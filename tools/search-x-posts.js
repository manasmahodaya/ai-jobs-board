#!/usr/bin/env node
// Search X for "I'm hiring" posts with agent-reach (logged-in browser session) and print
// new candidate tweets as JSON: [{ tweet_id, handle, posted_at, text }].
//
//   node tools/search-x-posts.js > tweets.json
//
// Only tweets from the last DAYS days that aren't already in data/x-posts.json are kept.
// Searches run one at a time, 12 s apart (agent-reach asks for >= 10 s per platform).
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

const ROOT = path.resolve(import.meta.dirname, "..");
const DAYS = Number(process.env.X_SEARCH_DAYS || 3);
const QUERIES = [
  `"I'm hiring"`,
  `"we're hiring" founder`,
  `hiring "founding engineer"`,
  `"my startup is hiring"`,
  `"join us" founder hiring`,
];
const STOP = new Set(["NEED_LOGIN", "PLATFORM_BLOCKED", "RATE_LIMITED", "BUSY", "NEED_SETUP"]);

const known = new Set(JSON.parse(fs.readFileSync(path.join(ROOT, "data", "x-posts.json"), "utf8")).map((p) => p.tweet_id));
const cutoff = Date.now() - DAYS * 86_400_000;
const found = new Map();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// agent-reach exits non-zero when a search fails but still prints its JSON result on stdout.
function runSearch(q) {
  let out;
  try {
    out = execFileSync("agent-reach", ["twitter", "search", q, "--limit", "20", "--timeout", "150"], { encoding: "utf8", timeout: 240_000, windowsHide: true });
  } catch (e) {
    out = String(e.stdout || "");
    if (!out.trim()) { console.error(`search failed for ${q}: ${e.message.split("\n")[0]}`); return null; }
  }
  try { return JSON.parse(out); } catch { console.error(`search ${q}: unreadable output`); return null; }
}

for (const [i, q] of QUERIES.entries()) {
  if (i) await sleep(12_000);
  // X sometimes drops a search request ("Failed to fetch"); agent-reach then pauses X for
  // ~100 s (UPSTREAM_BROKEN). Wait out the pause and try again, up to 3 tries per query.
  let res;
  for (let attempt = 1; attempt <= 3; attempt++) {
    res = runSearch(q);
    if (!res || res.ok || res.error?.code !== "UPSTREAM_BROKEN" || attempt === 3) break;
    const wait = (res.meta?.attempts?.find((a) => a.retry_after_seconds)?.retry_after_seconds ?? 100) + 5;
    console.error(`search ${q}: X request failed (try ${attempt}); retrying in ${wait}s`);
    await sleep(wait * 1000);
  }
  if (!res) continue;
  if (!res.ok) {
    console.error(`search ${q}: ${res.error?.code} ${res.error?.message || ""}`);
    if (STOP.has(res.error?.code)) break;
    continue;
  }
  for (const it of res.items || []) {
    const id = String(it.url || "").match(/status\/(\d{15,20})/)?.[1];
    const handle = String(it.author || "").replace(/^@/, "");
    const when = new Date(it.published_at).getTime();
    if (!id || !handle || known.has(id) || found.has(id)) continue;
    if (!Number.isFinite(when) || when < cutoff) continue;
    if (/^RT @/.test(it.text || "")) continue;
    found.set(id, { tweet_id: id, handle, posted_at: new Date(when).toISOString(), text: String(it.text || "").slice(0, 1200) });
  }
  console.error(`search ${q}: ${res.items?.length || 0} results`);
}

process.stdout.write(JSON.stringify([...found.values()], null, 1) + "\n");
console.error(`${found.size} new candidate tweet(s)`);
