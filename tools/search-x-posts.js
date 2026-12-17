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

for (const [i, q] of QUERIES.entries()) {
  if (i) await sleep(12_000);
  let res;
  try {
    const out = execFileSync("agent-reach", ["twitter", "search", q, "--limit", "20", "--timeout", "150"], { encoding: "utf8", timeout: 240_000, windowsHide: true });
    res = JSON.parse(out);
  } catch (e) {
    console.error(`search failed for ${q}: ${e.message.split("\n")[0]}`);
    continue;
  }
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
