// Storage. Careers-board sources are snapshots: each run replaces a company's jobs with
// what is listed right now, so closed roles disappear automatically. If one company's
// fetch fails, its previous jobs are kept. Community posts (HN, X) accumulate and expire.
import fs from "node:fs";
import path from "node:path";
import { config } from "./config.js";
import { makeJob } from "./normalize.js";

export const readJson = (file, fallback) =>
  fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : fallback;

export const writeJson = (file, data, pretty = true) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, (pretty ? JSON.stringify(data, null, 1) : JSON.stringify(data)) + "\n");
};

export const loadJobs = () => readJson(config.jobsFile, []);
export const loadState = () => readJson(config.stateFile, {});
export const saveState = (s) => writeJson(config.stateFile, s);

const ACCUMULATING = new Set(["hn", "x"]);

// "gh:anthropic:123" -> "gh:anthropic"; "rok:1" -> "rok"; "hn:1" -> "hn"
export const unitOf = (id) => {
  const [a, b] = id.split(":");
  return a === "gh" || a === "ab" || a === "lv" ? `${a}:${b}` : a;
};

/**
 * @param results Array<{ unit: string, ok: boolean, jobs: Job[] }>
 */
export function mergeJobs(previous, results) {
  const prevByUnit = new Map();
  for (const j of previous) {
    const u = unitOf(j.id);
    if (!prevByUnit.has(u)) prevByUnit.set(u, []);
    prevByUnit.get(u).push(j);
  }

  const out = new Map();
  const fetchedUnits = new Set();
  const attemptedUnits = new Set(results.map((r) => r.unit));
  for (const r of results) {
    if (!r.ok) continue;
    fetchedUnits.add(r.unit);
    for (const j of r.jobs) if (j.apply_url && j.title) out.set(j.id, j);
  }
  // Keep previous jobs only for sources that failed this run (so one bad request
  // doesn't empty a company) and for accumulating sources' history. Sources that
  // were removed from the config are dropped.
  for (const [unit, jobs] of prevByUnit) {
    const failed = attemptedUnits.has(unit) && !fetchedUnits.has(unit);
    if (!failed && !ACCUMULATING.has(unit)) continue;
    for (const j of jobs) if (!out.has(j.id)) out.set(j.id, j);
  }

  const cutoff = Date.now() - config.communityMaxAgeDays * 86_400_000;
  const prevIds = new Set(previous.map((j) => j.id));
  const all = [...out.values()].filter(
    (j) => !ACCUMULATING.has(unitOf(j.id)) || new Date(j.posted_at).getTime() >= cutoff,
  );
  const added = all.filter((j) => !prevIds.has(j.id));

  const sorted = sortJobs(all);
  writeJson(config.jobsFile, sorted, false);
  return { all: sorted, added };
}

// Paid featured listings live in data/featured.json (edited by you or `npm run feature`).
// An entry either boosts an existing job ({ id, expires_at }) or is a full job.
export function applyFeatured(jobs) {
  const now = Date.now();
  const featured = readJson(config.featuredFile, []).filter((f) => {
    if (!f.expires_at) return true;
    const exp = new Date(f.expires_at).getTime();
    return Number.isFinite(exp) && exp > now;
  });
  const byId = new Map(jobs.map((j) => [j.id, j]));
  for (const f of featured) {
    const base = byId.get(f.id);
    const candidate = { ...(base || {}), ...f, source: base?.source || "direct", featured: true };
    // Skip ID-only boosts whose underlying job is no longer active.
    if (!candidate.title || !candidate.apply_url) continue;
    byId.set(f.id, makeJob(candidate));
  }
  return sortJobs([...byId.values()]);
}

export const sortJobs = (jobs) =>
  jobs.sort(
    (a, b) =>
      (Number(b.featured) - Number(a.featured)) ||
      ((new Date(b.posted_at).getTime() || 0) - (new Date(a.posted_at).getTime() || 0)),
  );
