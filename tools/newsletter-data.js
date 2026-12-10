#!/usr/bin/env node
// Collect the facts for this week's IntroduceJobs Weekly issue from the live board.
//
//   node tools/newsletter-data.js <state.json> > data.json
//
// Prints exact numbers (India roles, cities, top hirers, functions, changes since the
// last issue), candidate roles and this week's founder posts from X. The newsletter is
// written only from this file, so every number and link in it can be traced back here.
// <state.json> keeps last week's per-company counts for the "what changed" section.
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
const SITE = process.env.SITE_URL || "https://manasmahodaya.github.io/ai-jobs-board";
const statePath = process.argv[2];
const state = statePath && fs.existsSync(statePath) ? JSON.parse(fs.readFileSync(statePath, "utf8")) : {};

const IN = /\b(india|bengaluru|bangalore|mumbai|delhi|new delhi|gurgaon|gurugram|noida|pune|hyderabad|chennai|kolkata|ahmedabad|jaipur)\b/i;
const CITY = { bangalore: "Bengaluru", bengaluru: "Bengaluru", mumbai: "Mumbai", delhi: "Delhi NCR", "new delhi": "Delhi NCR", gurgaon: "Delhi NCR", gurugram: "Delhi NCR", noida: "Delhi NCR", pune: "Pune", hyderabad: "Hyderabad", chennai: "Chennai", kolkata: "Kolkata", ahmedabad: "Ahmedabad", jaipur: "Jaipur", india: "India (no city given)" };
const CAT = { gtm: "Sales, customer & GTM", engineering: "Software engineering", infra: "Infrastructure", ml: "ML & AI engineering", research: "Research", data: "Data", product: "Product", design: "Design", security: "Security", other: "Ops & other" };
const isIndia = (loc) => {
  const segs = String(loc || "").split(/•|;|\|/).map((s) => s.trim()).filter(Boolean);
  return segs.length > 0 && segs.filter((s) => IN.test(s)).length / segs.length >= 0.34;
};
const count = (arr, f) => {
  const o = {};
  for (const x of arr) { const k = f(x); o[k] = (o[k] || 0) + 1; }
  return Object.entries(o).sort((a, b) => b[1] - a[1]);
};
const days = (d) => (Date.now() - new Date(d).getTime()) / 86_400_000;

const res = await fetch(`${SITE}/jobs.json`, { signal: AbortSignal.timeout(60_000) });
if (!res.ok) throw new Error(`Could not load ${SITE}/jobs.json: ${res.status}`);
const jobs = await res.json();
const india = jobs.filter((j) => isIndia(j.location));

const byCompany = Object.fromEntries(count(india, (j) => j.company));
const prev = state.byCompany || null;
const changes = prev
  ? {
      since: state.date,
      total_before: state.total,
      new_companies_hiring_in_india: Object.keys(byCompany).filter((c) => !prev[c]).map((c) => ({ company: c, roles: byCompany[c] })),
      biggest_increases: Object.entries(byCompany).map(([c, n]) => ({ company: c, before: prev[c] || 0, now: n, change: n - (prev[c] || 0) }))
        .filter((x) => x.change >= 2).sort((a, b) => b.change - a.change).slice(0, 6),
    }
  : null;

// Candidate roles: India roles, newest first, at most 2 per company.
const perCo = {};
const roles = india
  .filter((j) => j.apply_url && /^https:\/\//.test(j.apply_url) && j.source !== "x")
  .sort((a, b) => new Date(b.posted_at) - new Date(a.posted_at))
  .filter((j) => (perCo[j.company] = (perCo[j.company] || 0) + 1) <= 2)
  .slice(0, 45)
  .map((j) => ({ company: j.company, title: j.title, function: CAT[j.category] || CAT.other, location: j.location.slice(0, 60), work_mode: j.remote, salary: j.salary, posted_days_ago: Math.round(days(j.posted_at)), apply_url: j.apply_url }));

const founders = JSON.parse(fs.readFileSync(path.join(ROOT, "data", "x-posts.json"), "utf8"))
  .filter((p) => days(p.posted_at) <= 8)
  .map((p) => ({ company: p.company, roles: p.title, location: p.location, salary: p.salary, in_india: IN.test(p.location || ""), how_to_apply: p.summary, post_url: `https://x.com/${p.handle}/status/${p.tweet_id}`, posted: p.posted_at.slice(0, 10) }));

const out = {
  issue_date: new Date().toISOString().slice(0, 10),
  board_url: SITE,
  links: { board: `${SITE}/`, india_board: `${SITE}/india/`, post_a_job: `${SITE}/post-a-job/` },
  numbers: {
    india_roles: india.length,
    companies_hiring_in_india: Object.keys(byCompany).length,
    careers_pages_tracked: JSON.parse(fs.readFileSync(path.join(ROOT, "data", "companies.json"), "utf8")).length,
    india_roles_posted_last_7_days: india.filter((j) => days(j.posted_at) <= 7).length,
    by_city: count(india, (j) => CITY[j.location.match(IN)[0].toLowerCase()] || "Other"),
    top_hirers: count(india, (j) => j.company).slice(0, 6),
    by_function: count(india, (j) => CAT[j.category] || CAT.other),
    work_mode: count(india, (j) => j.remote),
  },
  changes_since_last_issue: changes,
  candidate_roles: roles,
  founders_hiring_on_x: founders,
  _snapshot: { date: new Date().toISOString().slice(0, 10), total: india.length, byCompany },
};
process.stdout.write(JSON.stringify(out, null, 1) + "\n");
