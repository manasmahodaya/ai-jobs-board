#!/usr/bin/env node
// Add a paid featured listing after a customer pays.
//
// Feature a job that's already on the board (find its id in public/jobs.json):
//   npm run feature -- --id "ab:cursor:d02cb5cc-..."
//
// Or add a brand-new job sent by an employer:
//   npm run feature -- --company "Acme AI" --title "Senior ML Engineer" \
//     --url "https://acme.ai/careers/ml" --location "Berlin" --remote remote --salary "€90k–€120k"
//
// Then run `npm run publish` (or wait for the next scheduled run).
import { config } from "./config.js";
import { readJson, writeJson } from "./store.js";
import { slugify } from "./normalize.js";

const argv = process.argv.slice(2);
const opt = {};
for (let i = 0; i < argv.length; i++) {
  if (!argv[i].startsWith("--")) continue;
  const eq = argv[i].indexOf("=");
  if (eq !== -1) {
    opt[argv[i].slice(2, eq)] = argv[i].slice(eq + 1);
  } else {
    opt[argv[i].slice(2)] = argv[i + 1]?.startsWith("--") || argv[i + 1] === undefined ? true : argv[++i];
  }
}

const days = opt.days === undefined ? config.featuredDays : Number(opt.days);
if (!Number.isFinite(days) || days <= 0) {
  console.error("--days must be a positive number");
  process.exit(1);
}
const expires_at = new Date(Date.now() + days * 86_400_000).toISOString();
const featured = readJson(config.featuredFile, []);

let entry;
if (opt.id) {
  const exists = readJson(config.jobsFile, []).some((j) => j.id === opt.id);
  if (!exists) console.warn(`Warning: no job with id ${opt.id} in ${config.jobsFile}; it will show once that job is fetched.`);
  entry = { id: opt.id, expires_at };
} else {
  for (const k of ["company", "title", "url"]) {
    if (!opt[k]) { console.error(`Missing --${k}. See the usage notes at the top of src/feature.js.`); process.exit(1); }
  }
  if (!/^https?:\/\//.test(opt.url)) { console.error("--url must start with http(s)://"); process.exit(1); }
  entry = {
    id: `direct:${slugify(opt.company)}:${slugify(opt.title)}:${Date.now().toString(36)}`,
    company: opt.company,
    title: opt.title,
    apply_url: opt.url,
    location: opt.location || "",
    remote: ["remote", "hybrid", "onsite"].includes(opt.remote) ? opt.remote : "unspecified",
    salary: opt.salary || null,
    posted_at: new Date().toISOString(),
    expires_at,
  };
}

writeJson(config.featuredFile, [...featured.filter((f) => f.id !== entry.id), entry]);
console.log(`Featured until ${expires_at.slice(0, 10)}: ${entry.title || entry.id}`);
