#!/usr/bin/env node
// Search X for "I'm hiring" posts with agent-reach (logged-in browser session) and print
// new candidate tweets as JSON: [{ tweet_id, handle, posted_at, text }].
//
//   node tools/search-x-posts.js > tweets.json
//
// Only tweets from the last DAYS days that aren't already in data/x-posts.json are kept.
//
// X limits how fast one account can search, and a burst of searches gets the session
// blocked ("Failed to fetch"). So this script is gentle on purpose:
// - it runs only PER_RUN queries a day, taking the next ones from QUERIES in turn,
//   so each query comes round every few days (DAYS covers the gap);
// - it waits GAP_S seconds (with jitter) between searches;
// - on the first block it stops at once, with no retries, and backs off for days:
//   1 day, then 2, 4, up to 7 while X keeps blocking. A clean run resets that.
// State (next query, back-off) is kept in %LOCALAPPDATA%\ai-jobs-board\x-search-state.json.
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

const ROOT = path.resolve(import.meta.dirname, "..");
const DAYS = Number(process.env.X_SEARCH_DAYS || 4);
const PER_RUN = Number(process.env.X_SEARCH_PER_RUN || 2);
const GAP_S = Number(process.env.X_SEARCH_GAP_S || 90);
const QUERIES = [
  `"I'm hiring"`,
  `"we're hiring" founder`,
  `hiring "founding engineer"`,
  `"my startup is hiring"`,
  `"join us" founder hiring`,
];
// Errors that mean X (or the session) is refusing us: stop and back off.
const BLOCKED = new Set(["UPSTREAM_BROKEN", "RATE_LIMITED", "PLATFORM_BLOCKED", "NEED_LOGIN", "BUSY", "NEED_SETUP"]);

const STATE_DIR = path.join(process.env.LOCALAPPDATA || path.join(ROOT, ".cache"), "ai-jobs-board");
const STATE_FILE = process.env.X_SEARCH_STATE || path.join(STATE_DIR, "x-search-state.json");
const readState = () => { try { return JSON.parse(fs.readFileSync(STATE_FILE, "utf8")); } catch { return {}; } };
const saveState = (s) => { fs.mkdirSync(path.dirname(STATE_FILE), { recursive: true }); fs.writeFileSync(STATE_FILE, JSON.stringify(s, null, 1)); };

const state = { next: 0, strikes: 0, blockedUntil: null, ...readState() };
const done = (found) => {
  process.stdout.write(JSON.stringify([...found.values()], null, 1) + "\n");
  console.error(`${found.size} new candidate tweet(s)`);
};

if (state.blockedUntil && Date.now() < Date.parse(state.blockedUntil) && !process.env.X_SEARCH_FORCE) {
  console.error(`X search paused until ${state.blockedUntil} after ${state.strikes} block(s) in a row; skipping today`);
  done(new Map());
  process.exit(0);
}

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

let blocked = null;
const start = ((state.next % QUERIES.length) + QUERIES.length) % QUERIES.length;
const todays = Array.from({ length: Math.min(PER_RUN, QUERIES.length) }, (_, i) => QUERIES[(start + i) % QUERIES.length]);
for (const [i, q] of todays.entries()) {
  if (i) await sleep((GAP_S + Math.random() * GAP_S * 0.5) * 1000);
  const res = runSearch(q);
  if (!res) continue;
  if (!res.ok) {
    console.error(`search ${q}: ${res.error?.code} ${res.error?.message || ""}`);
    if (BLOCKED.has(res.error?.code)) { blocked = res.error.code; break; }
    continue;
  }
  state.next = (QUERIES.indexOf(q) + 1) % QUERIES.length;   // this one is done; tomorrow starts after it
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

if (blocked) {
  state.strikes = (state.strikes || 0) + 1;
  const days = Math.min(7, 2 ** (state.strikes - 1));
  // Resume a little before the daily run's hour so the run that day goes ahead.
  state.blockedUntil = new Date(Date.now() + days * 86_400_000 - 3_600_000).toISOString();
  console.error(`X refused the search (${blocked}); backing off ${days} day(s), until ${state.blockedUntil}`);
} else {
  state.strikes = 0;
  state.blockedUntil = null;
}
state.lastRun = new Date().toISOString();
saveState(state);
done(found);
