#!/usr/bin/env node
// Free, rule-based checker: finds which companies have a public job board on
// Greenhouse, Ashby or Lever, and counts their AI-related roles. No AI, no cost.
//
//   node tools/check-companies.js candidates.txt            # report only
//   node tools/check-companies.js candidates.txt --add      # also add valid ones to data/companies.json
//
// candidates.txt: one company per line, e.g.
//   Cursor
//   Mistral AI
//   Some Startup | some-slug      (optional explicit board slug)
import fs from "node:fs";

const COMPANIES = "data/companies.json";
const AI = /\b(ai|a\.i\.|ml|machine learning|llm|genai|generative|applied|research|inference|deep learning|nlp)\b/i;
const UA = { "User-Agent": "ai-jobs-board-checker/1.0" };

const slugify = (s) =>
  s.toLowerCase().normalize("NFKD").replace(/&/g, "and").replace(/[^a-z0-9]+/g, "");

async function jsonOrNull(url) {
  try {
    const res = await fetch(url, { headers: UA, signal: AbortSignal.timeout(15000) });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

// Each probe returns { source, slug, titles[] } or null.
async function probe(slug) {
  const gh = await jsonOrNull(`https://boards-api.greenhouse.io/v1/boards/${slug}/jobs`);
  if (gh?.jobs?.length) return { source: "greenhouse", slug, titles: gh.jobs.map((j) => j.title) };

  const ab = await jsonOrNull(`https://api.ashbyhq.com/posting-api/job-board/${slug}`);
  if (ab?.jobs?.length) return { source: "ashby", slug, titles: ab.jobs.map((j) => j.title) };

  const lv = await jsonOrNull(`https://api.lever.co/v0/postings/${slug}?mode=json`);
  if (Array.isArray(lv) && lv.length) return { source: "lever", slug, titles: lv.map((j) => j.text) };

  return null;
}

async function main() {
  const [file, flag] = process.argv.slice(2);
  if (!file) {
    console.error("Usage: node tools/check-companies.js candidates.txt [--add]");
    process.exit(1);
  }
  const lines = fs.readFileSync(file, "utf8").split("\n").map((l) => l.trim()).filter((l) => l && !l.startsWith("#"));
  const existing = JSON.parse(fs.readFileSync(COMPANIES, "utf8"));
  const known = new Set(existing.map((c) => c.slug));

  const rows = [];
  for (const line of lines) {
    const [nameRaw, slugRaw] = line.split("|").map((s) => s.trim());
    const name = nameRaw;
    const candidates = [...new Set([slugRaw, slugify(name)].filter(Boolean))];

    let hit = null;
    for (const s of candidates) {
      hit = await probe(s);
      if (hit) break;
    }

    if (!hit) {
      rows.push({ name, status: "no public board", slug: "", source: "", open: 0, ai: 0 });
      continue;
    }
    const ai = hit.titles.filter((t) => AI.test(t)).length;
    rows.push({
      name,
      status: known.has(hit.slug) ? "already on board" : "valid",
      slug: hit.slug,
      source: hit.source,
      open: hit.titles.length,
      ai,
    });
  }

  console.log("company | status | source | slug | open roles | AI roles");
  for (const r of rows) {
    console.log(`${r.name} | ${r.status} | ${r.source || "-"} | ${r.slug || "-"} | ${r.open} | ${r.ai}`);
  }

  const toAdd = rows.filter((r) => r.status === "valid" && r.open > 0);
  console.log(`\n${toAdd.length} valid new companies, ${rows.filter((r) => r.status === "no public board").length} with no public board.`);

  if (flag === "--add" && toAdd.length) {
    for (const r of toAdd) existing.push({ name: r.name, source: r.source, slug: r.slug });
    existing.sort((a, b) => a.name.localeCompare(b.name));
    fs.writeFileSync(COMPANIES, JSON.stringify(existing, null, 2) + "\n");
    console.log(`Added ${toAdd.length} to ${COMPANIES}. Commit and push to publish them.`);
  }
}

main();
