import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { config } from "../src/config.js";
import { makeJob } from "../src/normalize.js";
import { applyFeatured, mergeJobs, writeJson } from "../src/store.js";

describe("store", () => {
  let tmpDir;
  let origJobsFile;
  let origFeaturedFile;

  before(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "ai-jobs-store-"));
    origJobsFile = config.jobsFile;
    origFeaturedFile = config.featuredFile;
    config.jobsFile = path.join(tmpDir, "jobs.json");
    config.featuredFile = path.join(tmpDir, "featured.json");
  });

  after(() => {
    config.jobsFile = origJobsFile;
    config.featuredFile = origFeaturedFile;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("replaces snapshots, preserves failed units, drops removed units, and expires community posts", () => {
    const now = new Date().toISOString();
    const old = new Date(Date.now() - (config.communityMaxAgeDays + 5) * 86_400_000).toISOString();

    const prev = [
      makeJob({ id: "gh:acme:1", source: "greenhouse", company: "Acme", title: "Old Role", apply_url: "https://a.com/1", posted_at: now }),
      makeJob({ id: "ab:failco:1", source: "ashby", company: "FailCo", title: "Kept Role", apply_url: "https://b.com/1", posted_at: now }),
      makeJob({ id: "ab:dropped:1", source: "ashby", company: "Dropped", title: "Gone", apply_url: "https://c.com/1", posted_at: now }),
      makeJob({ id: "hn:old", source: "hackernews", company: "OldHN", title: "ML Eng", apply_url: "https://d.com/1", posted_at: old }),
      makeJob({ id: "hn:fresh", source: "hackernews", company: "FreshHN", title: "ML Eng", apply_url: "https://d.com/2", posted_at: now }),
    ];

    const results = [
      {
        unit: "gh:acme",
        ok: true,
        jobs: [makeJob({ id: "gh:acme:2", source: "greenhouse", company: "Acme", title: "New Role", apply_url: "https://a.com/2", posted_at: now })],
      },
      { unit: "ab:failco", ok: false, jobs: [] },
      { unit: "hn", ok: true, jobs: [] },
    ];

    const { all, added } = mergeJobs(prev, results);
    const ids = new Set(all.map((j) => j.id));

    assert.equal(ids.has("gh:acme:1"), false);
    assert.equal(ids.has("gh:acme:2"), true);
    assert.equal(ids.has("ab:failco:1"), true);
    assert.equal(ids.has("ab:dropped:1"), false);
    assert.equal(ids.has("hn:old"), false);
    assert.equal(ids.has("hn:fresh"), true);
    assert.deepEqual(added.map((j) => j.id), ["gh:acme:2"]);
  });

  it("applies featured listings and drops ghost or expired ID-only entries", () => {
    const future = new Date(Date.now() + 86_400_000).toISOString();
    const past = new Date(Date.now() - 86_400_000).toISOString();

    const active = makeJob({
      id: "ab:openai:1",
      source: "ashby",
      company: "OpenAI",
      title: "Research Engineer",
      apply_url: "https://openai.com/jobs/1",
    });

    writeJson(config.featuredFile, [
      { id: "ab:openai:1", expires_at: future },
      { id: "ab:closed:999", expires_at: future }, // ID-only boost whose base job closed
      { id: "direct:expired:1", company: "Exp", title: "Role", apply_url: "https://exp.ai", expires_at: past },
      { id: "direct:bad:1", company: "Bad", title: "Role", apply_url: "https://bad.ai", expires_at: "not-a-date" },
      { id: "direct:valid:1", company: "NewCo", title: "Founding ML Engineer", apply_url: "https://newco.ai/ml", expires_at: future },
    ]);

    const res = applyFeatured([active]);
    assert.equal(res.length, 2);
    assert.ok(res.every((j) => j.featured));
    assert.equal(res.some((j) => j.id === "ab:closed:999"), false);
    assert.equal(res.some((j) => j.id === "direct:valid:1"), true);
  });
});
