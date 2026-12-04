import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { extractEmail, makeJob } from "../src/normalize.js";
import { extractJobs } from "../src/extract.js";
import { formatCsv, formatMarkdown, toOutreachLeads } from "../src/outreach.js";

describe("extractEmail", () => {
  it("extracts direct and obfuscated founder emails", () => {
    assert.equal(extractEmail("Email founders@acme.ai to apply."), "founders@acme.ai");
    assert.equal(extractEmail("Reach us at jobs [at] startup.dev!"), "jobs@startup.dev");
    assert.equal(extractEmail("Apply via careers(at)ml-labs.io"), "careers@ml-labs.io");
    assert.equal(extractEmail("See logo@2x.png or no email here"), null);
  });
});

describe("heuristicExtract", () => {
  it("extracts AI researcher hiring posts and strips trailing URL punctuation", async () => {
    const [res] = await extractJobs(
      [
        {
          id: "p1",
          text: "We're hiring a Founding AI Researcher (remote)! Apply at https://acme.ai/jobs.",
          created_at: "2026-12-04T10:00:00Z",
          author: { username: "founder", name: "Acme AI" },
          url: "https://x.com/founder/status/p1",
        },
      ],
      { useAi: false },
    );

    assert.equal(res.is_hiring_post, true);
    assert.ok(res.confidence >= 0.7);
    assert.equal(res.remote, "remote");
    assert.equal(res.apply_url, "https://acme.ai/jobs");
  });
});

describe("outreach lead generation", () => {
  it("deduplicates by id and company, builds pitches, and formats CSV/Markdown", () => {
    const jobs = [
      makeJob({
        id: "gh:anthropic:1",
        source: "greenhouse",
        company: "Anthropic",
        title: "ML Engineer",
        apply_url: "https://anthropic.com/1",
      }),
      makeJob({
        id: "hn:100",
        source: "hackernews",
        company: "TinyAI",
        title: "Founding ML Engineer",
        contact_email: "ceo@tinyai.dev",
        contact_handle: "hn:tinyceo",
        source_url: "https://news.ycombinator.com/item?id=100",
        apply_url: "https://tinyai.dev/jobs",
      }),
      makeJob({
        id: "hn:101",
        source: "hackernews",
        company: "TinyAI",
        title: "Second Role",
        apply_url: "https://tinyai.dev/jobs2",
      }),
      makeJob({
        id: "x:200",
        source: "x",
        company: "SeenCo",
        title: "AI Engineer",
        apply_url: "https://seenco.ai",
      }),
    ];

    const leads = toOutreachLeads(jobs, {
      seenCompanies: new Set(["seenco"]),
    });

    assert.equal(leads.length, 1);
    assert.equal(leads[0].company, "TinyAI");
    assert.equal(leads[0].contact_email, "ceo@tinyai.dev");
    assert.ok(leads[0].mailto_url.startsWith("mailto:ceo@tinyai.dev?subject="));
    assert.ok(leads[0].pitch_message.includes("Founding ML Engineer"));

    const csv = formatCsv(leads);
    assert.ok(csv.includes('"TinyAI"'));
    assert.ok(csv.includes('"ceo@tinyai.dev"'));

    const md = formatMarkdown(leads);
    assert.ok(md.includes("## 1. TinyAI — Founding ML Engineer (hackernews)"));
    assert.ok(md.includes("mailto:ceo@tinyai.dev"));
  });
});
