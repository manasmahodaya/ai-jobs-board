#!/usr/bin/env node
// Merge new founder hiring posts into data/x-posts.json.
//
//   node tools/merge-x-posts.js <candidates.json>
//
// Candidates come from the daily X search (tools/daily-founder-posts.ps1). They are
// untrusted text from tweets, so every field is checked and trimmed here; anything
// that doesn't fit the expected shape is skipped. Existing entries are never changed.
// The post date comes from the tweet ID itself, not from the candidate.
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
const POSTS = path.join(ROOT, "data", "x-posts.json");
const REMOTE = new Set(["remote", "hybrid", "onsite", "unspecified"]);
const CATEGORIES = new Set(["security", "gtm", "research", "ml", "data", "infra", "engineering", "design", "product", "other"]);

// X tweet IDs are snowflakes: the top bits are milliseconds since 2010-11-04.
export const tweetDate = (id) => new Date(Number((BigInt(id) >> 22n) + 1288834974657n)).toISOString().replace(/\.\d+Z$/, "Z");

const str = (v, max) => (typeof v === "string" ? v.replace(/[\u0000-\u001f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, max) : "");

export function clean(c) {
  const tweet_id = String(c?.tweet_id ?? "").trim();
  const handle = String(c?.handle ?? "").trim().replace(/^@/, "");
  if (!/^\d{15,20}$/.test(tweet_id) || !/^[A-Za-z0-9_]{1,15}$/.test(handle)) return null;
  const title = str(c.title, 120);
  if (!title) return null;
  const out = {
    tweet_id,
    handle,
    company: str(c.company, 80) || `@${handle}`,
    title,
    location: str(c.location, 80),
    remote: REMOTE.has(c.remote) ? c.remote : "unspecified",
    salary: str(c.salary, 60) || null,
    posted_at: tweetDate(tweet_id),
    summary: str(c.summary, 400),
  };
  if (CATEGORIES.has(c.category)) out.category = c.category;
  const email = str(c.contact_email, 100);
  if (/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(email)) out.contact_email = email.toLowerCase();
  const apply = str(c.apply_url, 300);
  if (/^https:\/\/[^\s"']+$/.test(apply)) out.apply_url = apply;
  return out;
}

export function merge(existing, candidates) {
  const seen = new Set(existing.map((p) => p.tweet_id));
  const added = [];
  for (const c of candidates) {
    const p = clean(c);
    if (!p || seen.has(p.tweet_id)) continue;
    seen.add(p.tweet_id);
    added.push(p);
  }
  const all = [...existing, ...added].sort((a, b) => (b.posted_at > a.posted_at ? 1 : -1));
  return { all, added };
}

if (process.argv[1]?.endsWith("merge-x-posts.js")) {
  const file = process.argv[2];
  if (!file || !fs.existsSync(file)) { console.error("usage: node tools/merge-x-posts.js <candidates.json>"); process.exit(1); }
  let candidates;
  try { candidates = JSON.parse(fs.readFileSync(file, "utf8")); } catch (e) { console.error(`Bad candidates file: ${e.message}`); process.exit(1); }
  if (!Array.isArray(candidates)) { console.error("Candidates must be a JSON array"); process.exit(1); }
  const existing = fs.existsSync(POSTS) ? JSON.parse(fs.readFileSync(POSTS, "utf8")) : [];
  const { all, added } = merge(existing, candidates);
  if (added.length) fs.writeFileSync(POSTS, JSON.stringify(all, null, 1) + "\n");
  console.log(`Added ${added.length} new post(s)${added.length ? ": " + added.map((p) => `@${p.handle} – ${p.title}`).join("; ") : ""}`);
}
